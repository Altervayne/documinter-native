/*
 * The arithmetic of moving, resizing, rotating and nudging a placed item on the page, in page points. A move
 * snaps the item's unrotated frame (the box Typst lays out with a rotation that keeps its center) to the lines of
 * the boxes around it, as the diagram editor snaps its nodes. A resize works in the frame's own turned axes: the
 * edges opposite the handle stay where they are. No gesture takes a frame off the paper: a move or a drop is held
 * on the page, and a resize or a nudge stops at its edge (a frame already past it may stay where it hangs). Pure,
 * so every gesture is tested without a pointer.
 */

// -- Type Imports --
import type { OrientedFrame } from './compilePreview'
import type { Length, PlacedNode } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { PlacedReference } from './placedGeometry'
import type { LengthFormat } from '../lengthUnits'

// -- Utils Imports --
import { computeAlignmentSnaps } from '../diagram/edit'
import { formatSize, lengthNumber, unitSymbol } from '../lengthUnits'
import { normalizedRotation } from './model/placedOperations'
import { lengthToPt, ptToMm, PT_PER_MM } from './pageContentArea'
import { rotatedBounds, unrotatedRect } from './placedGeometry'

// #########
// # TYPES #
// #########

/** A snapping guide: a line across the page at `position` (an x for a vertical line, a y for a horizontal one). */
export interface SnapGuide {
   orientation: 'vertical' | 'horizontal'
   position:    number
}

/** A frame's first baseline, `offset` below its top, and the baselines on the page it snaps to. */
export interface BaselineSnap {
   offset: number
   lines:  readonly number[]
}

export interface SnappedRect {
   rect:   PageRect
   guides: SnapGuide[]
}

/** The eight resize handles of a frame: sides and corners, in the frame's own axes. */
export type FrameHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'

export interface SnappedFrame {
   frame:  OrientedFrame
   guides: SnapGuide[]
}

/** The keys that change a rotation while turning: Shift steps by 15 degrees, Alt turns freely. */
export interface RotationModifiers {
   shiftKey: boolean
   altKey:   boolean
}

/** What the move readout measures: the gap to the nearest box sharing the item's row or column (a measure line
 *  from `start` to `end` along `axis` at `across`), or, with none, the item's offsets from its reference. */
export type MoveMeasure =
   | { kind: 'gap'; axis: 'x' | 'y'; start: number; end: number; across: number }
   | { kind: 'offsets'; dxPt: number; dyPt: number }

// #############
// # CONSTANTS #
// #############

/** The smallest side a frame resizes to. */
export const MIN_FRAME_SIDE_PT = 5 * PT_PER_MM

/** The handles every frame shows: its corners and the middles of its sides. */
export const FRAME_HANDLES: readonly FrameHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

// Angles a free turn settles on when it comes this close, in degrees.
const SQUARE_ANGLES: readonly number[] = [0, 90, 180, -90, -180]
const SQUARE_SNAP_DEGREES = 3
const SHIFT_STEP_DEGREES = 15

/** An arrow nudge in millimetres, and with Shift. */
export const NUDGE_MM = 1
export const NUDGE_SHIFT_MM = 5

// Two lines closer than this are the same line.
const SAME_LINE_PT = 0.01

// Halvings a held resize takes to find how far the pointer's travel can go, well under a hundredth of a point.
const HOLD_STEPS = 24

// The resize cursors, clockwise from north, for a handle turned with its frame.
const RESIZE_CURSORS: readonly string[] = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize']
const HANDLE_DEGREES: Record<FrameHandle, number> = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 }

// ###########
// # HELPERS #
// ###########

function verticalLines(box: PageRect): number[] {
   return [box.x, box.x + box.width / 2, box.x + box.width]
}

function horizontalLines(box: PageRect): number[] {
   return [box.y, box.y + box.height / 2, box.y + box.height]
}

/** The nearest line to `value` within `threshold`, or null. */
function nearestLine(value: number, lines: readonly number[], threshold: number): number | null {
   let best: number | null = null
   for (const line of lines) {
      if (Math.abs(line - value) <= threshold && (best === null || Math.abs(line - value) < Math.abs(best - value))) best = line
   }
   return best
}

function overlaps(startA: number, endA: number, startB: number, endB: number): boolean {
   return startA < endB && startB < endA
}

/** How far a span from `start`, `length` long, moves to sit inside the span from `limitStart`, `limitLength` long;
 *  one longer than the limit keeps its start on the limit's. */
function shiftIntoSpan(start: number, length: number, limitStart: number, limitLength: number): number {
   if (length >= limitLength || start < limitStart) return limitStart - start
   return Math.min(0, limitStart + limitLength - (start + length))
}

/** How far `bounds` moves to sit inside `limit`, each axis on its own. */
function shiftInside(bounds: PageRect, limit: PageRect): { x: number; y: number } {
   return { x: shiftIntoSpan(bounds.x, bounds.width, limit.x, limit.width), y: shiftIntoSpan(bounds.y, bounds.height, limit.y, limit.height) }
}

function isInside(bounds: PageRect, limit: PageRect): boolean {
   return bounds.x >= limit.x - SAME_LINE_PT && bounds.y >= limit.y - SAME_LINE_PT
      && bounds.x + bounds.width <= limit.x + limit.width + SAME_LINE_PT
      && bounds.y + bounds.height <= limit.y + limit.height + SAME_LINE_PT
}

function union(first: PageRect, second: PageRect): PageRect {
   const x = Math.min(first.x, second.x)
   const y = Math.min(first.y, second.y)
   return {
      x,
      y,
      width:  Math.max(first.x + first.width, second.x + second.width) - x,
      height: Math.max(first.y + first.height, second.y + second.height) - y,
   }
}

function boundsOfFrame(frame: OrientedFrame): PageRect {
   return rotatedBounds(unrotatedRect(frame), frame.rotation)
}

// ########
// # MOVE #
// ########

/** A frame moved to `rect`, snapped to the lines of `targets` (their edges and middles) within `thresholdPt`,
 *  each axis on its own. With `baselines`, the frame's first baseline also snaps to theirs, the nearer catch
 *  winning the vertical axis. `free` (Alt, or snapping off) keeps the rect as it is. */
export function snapMove(rect: PageRect, targets: readonly PageRect[], thresholdPt: number, free: boolean, baselines: BaselineSnap | null = null): SnappedRect {
   if (free || targets.length === 0) return { rect, guides: [] }
   const snap = computeAlignmentSnaps(rect, [...targets], thresholdPt)
   let snapY = snap.snapY
   let baselineGuide: number | null = null
   if (baselines !== null) {
      const ownBaseline = rect.y + baselines.offset
      const baseline = nearestLine(ownBaseline, baselines.lines, thresholdPt)
      if (baseline !== null) {
         // The vertical catch nearer the pointer wins; a tie keeps the boxes'.
         const baselineShift = baseline - ownBaseline
         const boxShift = snapY === undefined ? Infinity : snapY - rect.y
         const isNearer = Math.abs(baselineShift) < Math.abs(boxShift)
         if (isNearer) snapY = rect.y + baselineShift
         if (isNearer || Math.abs(baselineShift - boxShift) <= SAME_LINE_PT) baselineGuide = baseline
      }
   }
   const snapped = { ...rect, x: snap.snapX ?? rect.x, y: snapY ?? rect.y }
   const guides: SnapGuide[] = []
   const seen = new Set<string>()
   const addGuide = (guide: SnapGuide): void => {
      const key = `${guide.orientation}:${guide.position.toFixed(2)}`
      if (seen.has(key)) return
      seen.add(key)
      guides.push({ orientation: guide.orientation, position: guide.position })
   }
   // A baseline catch that beat the boxes leaves their horizontal guides behind: they belong to a y not taken.
   const tookBoxY = snapY === snap.snapY
   for (const guide of snap.guides) {
      if (guide.orientation === 'vertical' || tookBoxY) addGuide(guide)
   }
   if (baselineGuide !== null) addGuide({ orientation: 'horizontal', position: baselineGuide })
   return { rect: snapped, guides }
}

/** What the move readout shows for a frame at `rect`: the nearest gap to a box beside it or above or below it
 *  (sharing its rows or its columns), else its offsets from `reference`. */
export function moveMeasure(rect: PageRect, neighbors: readonly PageRect[], reference: PlacedReference | null): MoveMeasure {
   let best: Extract<MoveMeasure, { kind: 'gap' }> | null = null
   const consider = (candidate: Extract<MoveMeasure, { kind: 'gap' }>): void => {
      if (candidate.end - candidate.start <= SAME_LINE_PT) return
      if (best === null || candidate.end - candidate.start < best.end - best.start) best = candidate
   }
   for (const box of neighbors) {
      if (overlaps(rect.y, rect.y + rect.height, box.y, box.y + box.height)) {
         const across = (Math.max(rect.y, box.y) + Math.min(rect.y + rect.height, box.y + box.height)) / 2
         if (box.x >= rect.x + rect.width) consider({ kind: 'gap', axis: 'x', start: rect.x + rect.width, end: box.x, across })
         if (box.x + box.width <= rect.x) consider({ kind: 'gap', axis: 'x', start: box.x + box.width, end: rect.x, across })
      }
      if (overlaps(rect.x, rect.x + rect.width, box.x, box.x + box.width)) {
         const across = (Math.max(rect.x, box.x) + Math.min(rect.x + rect.width, box.x + box.width)) / 2
         if (box.y >= rect.y + rect.height) consider({ kind: 'gap', axis: 'y', start: rect.y + rect.height, end: box.y, across })
         if (box.y + box.height <= rect.y) consider({ kind: 'gap', axis: 'y', start: box.y + box.height, end: rect.y, across })
      }
   }
   if (best !== null) return best
   if (reference === null) return { kind: 'offsets', dxPt: rect.x, dyPt: rect.y }
   return {
      kind: 'offsets',
      dxPt: rect.x + reference.fractionX * rect.width - reference.x,
      dyPt: rect.y + reference.fractionY * rect.height - reference.y,
   }
}

// ##########
// # RESIZE #
// ##########

/** Whether a corner drag keeps the frame's aspect: an image frame's does, a text frame's does not, and Shift
 *  turns either the other way. A side handle always changes the frame's shape. */
export function keepsAspect(isImage: boolean, shiftKey: boolean): boolean {
   return isImage !== shiftKey
}

/**
 * The frame after `handle` moved by (`localDx`, `localDy`) in the frame's own turned axes. The edges the handle
 * does not touch stay where they are on the page. `keepAspect` scales a corner drag evenly (see keepsAspect). No
 * side goes under `minimumPt`, and a frame with no height (a line) keeps none.
 */
export function resizedFrame(start: OrientedFrame, handle: FrameHandle, localDx: number, localDy: number, keepAspect: boolean, minimumPt = MIN_FRAME_SIDE_PT): OrientedFrame {
   let width = start.width
   let height = start.height
   if (handle.includes('e')) width = start.width + localDx
   if (handle.includes('w')) width = start.width - localDx
   if (handle.includes('s')) height = start.height + localDy
   if (handle.includes('n')) height = start.height - localDy
   width = Math.max(minimumPt, width)
   height = start.height === 0 ? 0 : Math.max(minimumPt, height)
   if (keepAspect && handle.length === 2 && start.width > 0 && start.height > 0) {
      const scale = Math.max(width / start.width, height / start.height)
      width = start.width * scale
      height = start.height * scale
   }
   // Where the new frame's center sits in the old frame's axes, from its top-left corner.
   const left = handle.includes('w') ? start.width - width : 0
   const top = handle.includes('n') ? start.height - height : 0
   const shiftX = left + width / 2 - start.width / 2
   const shiftY = top + height / 2 - start.height / 2
   const radians = start.rotation * Math.PI / 180
   return {
      centerX:  start.centerX + shiftX * Math.cos(radians) - shiftY * Math.sin(radians),
      centerY:  start.centerY + shiftX * Math.sin(radians) + shiftY * Math.cos(radians),
      width,
      height,
      rotation: start.rotation,
   }
}

/** A pointer move on the page expressed in a frame's turned axes. */
export function localDelta(rotation: number, deltaX: number, deltaY: number): { x: number; y: number } {
   const radians = rotation * Math.PI / 180
   return {
      x: deltaX * Math.cos(radians) + deltaY * Math.sin(radians),
      y: -deltaX * Math.sin(radians) + deltaY * Math.cos(radians),
   }
}

/**
 * A resize snapped to the lines of `targets`: the page bounds of the turned frame are caught on the edges the
 * handle drags (its right bound for an east handle, and so on), each axis solved on its own. With `keepAspect`
 * only the horizontal edge snaps, since the two axes move together.
 */
export function snapResize(
   start:       OrientedFrame,
   handle:      FrameHandle,
   localDx:     number,
   localDy:     number,
   keepAspect:  boolean,
   targets:     readonly PageRect[],
   thresholdPt: number,
   free:        boolean,
): SnappedFrame {
   const frameAt = (deltaX: number, deltaY: number): OrientedFrame => resizedFrame(start, handle, deltaX, deltaY, keepAspect)
   let frame = frameAt(localDx, localDy)
   if (free || targets.length === 0) return { frame, guides: [] }
   const xLines = targets.flatMap(verticalLines)
   const yLines = targets.flatMap(horizontalLines)
   const boundsOf = (candidate: OrientedFrame): PageRect => rotatedBounds(unrotatedRect(candidate), candidate.rotation)
   const edgeX = (bounds: PageRect): number => handle.includes('w') ? bounds.x : bounds.x + bounds.width
   const edgeY = (bounds: PageRect): number => handle.includes('n') ? bounds.y : bounds.y + bounds.height

   let deltaX = localDx
   let deltaY = localDy
   const guides: SnapGuide[] = []
   if (handle.includes('e') || handle.includes('w')) {
      const edge = edgeX(boundsOf(frame))
      const line = nearestLine(edge, xLines, thresholdPt)
      const slope = edgeX(boundsOf(frameAt(deltaX + 1, deltaY))) - edge
      if (line !== null && Math.abs(slope) > 1e-6) {
         deltaX += (line - edge) / slope
         frame = frameAt(deltaX, deltaY)
      }
   }
   if ((handle.includes('n') || handle.includes('s')) && !(keepAspect && handle.length === 2)) {
      const edge = edgeY(boundsOf(frame))
      const line = nearestLine(edge, yLines, thresholdPt)
      const slope = edgeY(boundsOf(frameAt(deltaX, deltaY + 1))) - edge
      if (line !== null && Math.abs(slope) > 1e-6) {
         deltaY += (line - edge) / slope
         frame = frameAt(deltaX, deltaY)
      }
   }
   const bounds = boundsOf(frame)
   if (handle.includes('e') || handle.includes('w')) {
      const edge = edgeX(bounds)
      if (xLines.some(line => Math.abs(line - edge) <= SAME_LINE_PT * 10)) guides.push({ orientation: 'vertical', position: edge })
   }
   if (handle.includes('n') || handle.includes('s')) {
      const edge = edgeY(bounds)
      if (yLines.some(line => Math.abs(line - edge) <= SAME_LINE_PT * 10)) guides.push({ orientation: 'horizontal', position: edge })
   }
   return { frame, guides }
}

/** A side drag of an image frame caught on the shape its picture gives it, when the dragged side comes within
 *  `thresholdPt` of it: the frame then follows its picture. The shape counts the frame's padding, `insetPt` on each
 *  side. Null for a corner, or past the threshold. */
export function snapToPictureShape(
   start:       OrientedFrame,
   handle:      FrameHandle,
   frame:       OrientedFrame,
   aspect:      number,
   insetPt:     number,
   thresholdPt: number,
): OrientedFrame | null {
   if (handle.length === 2) return null
   if (handle === 'e' || handle === 'w') {
      const width = Math.max(0, frame.height - 2 * insetPt) * aspect + 2 * insetPt
      if (Math.abs(frame.width - width) > thresholdPt) return null
      return resizedFrame(start, handle, handle === 'e' ? width - start.width : start.width - width, 0, false)
   }
   const height = Math.max(0, frame.width - 2 * insetPt) / aspect + 2 * insetPt
   if (Math.abs(frame.height - height) > thresholdPt) return null
   return resizedFrame(start, handle, 0, handle === 's' ? height - start.height : start.height - height, false)
}

/** What a resize needs to know of an image frame: its picture's width over height (null when unknown), its padding
 *  on each side, and whether it follows its picture's shape now. */
export interface ResizedPicture {
   aspect:  number | null
   insetPt: number
   follows: boolean
}

/**
 * One step of a resize: the frame `handle` drags to, snapped to `targets`. An image frame (`picture`) keeps its shape
 * on a corner unless Shift is held, and a following one keeps following; a side changes its shape and is caught on
 * the picture's own shape within `thresholdPt`, following it again. `free` (Alt, or snapping off) catches nothing.
 * The frame stops at the edge of `limit` (paperLimitOf), when there is one; a catch that would take it past there
 * is let go.
 */
export function resizeStep(
   start:       OrientedFrame,
   handle:      FrameHandle,
   localDx:     number,
   localDy:     number,
   shiftKey:    boolean,
   picture:     ResizedPicture | null,
   targets:     readonly PageRect[],
   thresholdPt: number,
   free:        boolean,
   limit:       PageRect | null,
): SnappedFrame & { followsPicture: boolean } {
   const keepAspect = keepsAspect(picture !== null, shiftKey)
   if (limit === null) return caughtResize(start, handle, localDx, localDy, keepAspect, picture, targets, thresholdPt, free)
   const held = heldResizeDelta(start, handle, localDx, localDy, keepAspect, limit)
   const stepped = caughtResize(start, handle, held.x, held.y, keepAspect, picture, targets, thresholdPt, free)
   if (isInside(boundsOfFrame(stepped.frame), limit)) return stepped
   return { frame: resizedFrame(start, handle, held.x, held.y, keepAspect), guides: [], followsPicture: false }
}

/** A resize step caught on the lines of `targets` and, for an image frame, on its picture's shape. */
function caughtResize(
   start:       OrientedFrame,
   handle:      FrameHandle,
   localDx:     number,
   localDy:     number,
   keepAspect:  boolean,
   picture:     ResizedPicture | null,
   targets:     readonly PageRect[],
   thresholdPt: number,
   free:        boolean,
): SnappedFrame & { followsPicture: boolean } {
   const snapped = snapResize(start, handle, localDx, localDy, keepAspect, targets, thresholdPt, free)
   if (picture === null) return { ...snapped, followsPicture: false }
   if (handle.length === 2) return { ...snapped, followsPicture: keepAspect && picture.follows }
   const shaped = free || picture.aspect === null
      ? null
      : snapToPictureShape(start, handle, snapped.frame, picture.aspect, picture.insetPt, thresholdPt)
   return shaped === null ? { ...snapped, followsPicture: false } : { frame: shaped, guides: [], followsPicture: true }
}

/** The CSS cursor of a handle on a frame turned by `rotation` degrees: the nearest of the four resize cursors. */
export function handleCursor(handle: FrameHandle, rotation: number): string {
   const degrees = ((HANDLE_DEGREES[handle] + rotation) % 360 + 360) % 360
   return RESIZE_CURSORS[Math.round(degrees / 45) % 4]
}

// ##########
// # ROTATE #
// ##########

/** The rotation that points a frame's top at the pointer, about `center`, in whole degrees in (-180, 180]. It
 *  settles on 0, 90, 180 and -90 within a few degrees, steps by 15 with Shift, and turns freely with Alt. */
export function rotationToward(center: { x: number; y: number }, pointer: { x: number; y: number }, modifiers: RotationModifiers): number {
   const pointing = Math.atan2(pointer.y - center.y, pointer.x - center.x) * 180 / Math.PI + 90
   let angle = Math.round(normalizedRotation(pointing))
   if (modifiers.shiftKey) return normalizedRotation(Math.round(angle / SHIFT_STEP_DEGREES) * SHIFT_STEP_DEGREES)
   if (!modifiers.altKey) {
      const square = SQUARE_ANGLES.find(candidate => Math.abs(angle - candidate) <= SQUARE_SNAP_DEGREES)
      if (square !== undefined) angle = normalizedRotation(square)
   }
   return angle
}

// #########
// # NUDGE #
// #########

/** The offsets after an arrow key: one millimetre, five with Shift, in the arrow's direction on the page. The
 *  result is in millimetres to the tenth, whatever unit the offsets were stored in. */
export function nudgedOffsets(node: Pick<PlacedNode, 'dx' | 'dy'>, key: string, shiftKey: boolean): { dx: Length; dy: Length } | null {
   const step = shiftKey ? NUDGE_SHIFT_MM : NUDGE_MM
   const moveX = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
   const moveY = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
   if (moveX === 0 && moveY === 0) return null
   const tenth = (value: number): number => Math.round(value * 10) / 10
   return {
      dx: { unit: 'mm', value: tenth(ptToMm(lengthToPt(node.dx)) + moveX) },
      dy: { unit: 'mm', value: tenth(ptToMm(lengthToPt(node.dy)) + moveY) },
   }
}

/** A frame moved by (`deltaX`, `deltaY`) points. */
export function translatedFrame(frame: OrientedFrame, deltaX: number, deltaY: number): OrientedFrame {
   return { ...frame, centerX: frame.centerX + deltaX, centerY: frame.centerY + deltaY }
}


// #########
// # PAPER #
// #########

/** The whole paper of a page, in its own points. */
export function paperRect(page: PageSize): PageRect {
   return { x: 0, y: 0, width: page.widthPt, height: page.heightPt }
}

/** Where a resize or a nudge of a frame may take it: the paper, and wherever the frame already hangs past it. */
export function paperLimitOf(frame: OrientedFrame, page: PageSize): PageRect {
   return union(paperRect(page), boundsOfFrame(frame))
}

/** A moved or dropped frame held on the paper: `snapped.rect`, the unrotated frame of an item turned `rotation`
 *  degrees, slides back until its turned bounds are on `page`. A guide along an axis it slid on no longer holds
 *  and is dropped. */
export function keptOnPaper(snapped: SnappedRect, rotation: number, page: PageSize): SnappedRect {
   const shift = shiftInside(rotatedBounds(snapped.rect, rotation), paperRect(page))
   if (Math.abs(shift.x) <= SAME_LINE_PT && Math.abs(shift.y) <= SAME_LINE_PT) return snapped
   return {
      rect:   { ...snapped.rect, x: snapped.rect.x + shift.x, y: snapped.rect.y + shift.y },
      guides: snapped.guides.filter(guide => Math.abs(guide.orientation === 'vertical' ? shift.x : shift.y) <= SAME_LINE_PT),
   }
}

/**
 * How far a resize's pointer travel (`localDx`, `localDy`, in the frame's turned axes) may go before the frame's
 * turned bounds leave `limit`: each axis held on its own, the first with the second at rest, then the second, so
 * a drag along the paper's edge still resizes along it.
 */
export function heldResizeDelta(
   start:      OrientedFrame,
   handle:     FrameHandle,
   localDx:    number,
   localDy:    number,
   keepAspect: boolean,
   limit:      PageRect,
): { x: number; y: number } {
   const fits = (deltaX: number, deltaY: number): boolean => isInside(boundsOfFrame(resizedFrame(start, handle, deltaX, deltaY, keepAspect)), limit)
   const hold = (full: number, fitsAt: (delta: number) => boolean): number => {
      if (fitsAt(full)) return full
      let inside = 0
      let outside = full
      for (let step = 0; step < HOLD_STEPS; step += 1) {
         const middle = (inside + outside) / 2
         if (fitsAt(middle)) inside = middle
         else outside = middle
      }
      return inside
   }
   const x = hold(localDx, delta => fits(delta, 0))
   return { x, y: hold(localDy, delta => fits(x, delta)) }
}

/** A nudge of a frame by `shift` points, held so its turned bounds stay inside `limit`. */
export function heldNudgeShift(frame: OrientedFrame, shift: { x: number; y: number }, limit: PageRect): { x: number; y: number } {
   const back = shiftInside(boundsOfFrame(translatedFrame(frame, shift.x, shift.y)), limit)
   return { x: shift.x + back.x, y: shift.y + back.y }
}

// ############
// # READOUTS #
// ############

/** The size readout, "44 x 20 mm", from a template holding `{size}`. */
export function sizeReadout(template: string, widthPt: number, heightPt: number, format: LengthFormat): string {
   return template.replace('{size}', () => formatSize(ptToMm(widthPt), ptToMm(heightPt), format))
}

/** The offsets readout, "X -62  Y 0 mm", from a template holding `{x}`, `{y}` and `{unit}`. */
export function offsetsReadout(template: string, dxPt: number, dyPt: number, format: LengthFormat): string {
   return template
      .replace('{x}', () => lengthNumber(ptToMm(dxPt), format, 'readout'))
      .replace('{y}', () => lengthNumber(ptToMm(dyPt), format, 'readout'))
      .replace('{unit}', () => unitSymbol(format.unit, format))
}
