/*
 * The two ends of a line item and the frame they make. A line is a placed item as wide as it is long, with no
 * height, turned about its center by its rotation: its start is the left end of the unrotated frame, its end the
 * right one. Dragging one end keeps the other where it is. Shift steps the angle by 45 degrees about the end that
 * stays; otherwise the dragged end snaps to the lines of the boxes and guides around it, unless freed (Alt). Page
 * points throughout; pure.
 */

// -- Type Imports --
import type { OrientedFrame } from './compilePreview'
import type { PlacedGeometry } from './model/placedOperations'
import type { PlacedReference } from './placedGeometry'
import type { PageRect } from './pageContentArea'
import type { SnapGuide } from './placedTransform'

// -- Utils Imports --
import { normalizedRotation } from './model/placedOperations'
import { PT_PER_MM, ptToMm } from './pageContentArea'
import { offsetsForRect, unrotatedRect } from './placedGeometry'
import { snapMove } from './placedTransform'

// #########
// # TYPES #
// #########

export interface LinePoint {
   x: number
   y: number
}

export type LineEnd = 'start' | 'end'

export interface LineEnds {
   start: LinePoint
   end:   LinePoint
}

/** How a dragged end is held: Shift steps the angle, `free` (Alt, or snapping off) catches nothing, and the end
 *  snaps to the lines of `targets` within `thresholdPt`. */
export interface LineEndDragOptions {
   shiftKey:    boolean
   free:        boolean
   targets:     readonly PageRect[]
   thresholdPt: number
}

// #############
// # CONSTANTS #
// #############

/** The shortest a line is dragged to. */
export const MIN_LINE_LENGTH_PT = PT_PER_MM

const SHIFT_STEP_DEGREES = 45

// Rotations are stored to the hundredth of a degree.
const ROTATION_STEPS_PER_DEGREE = 100

// ###########
// # HELPERS #
// ###########

function distance(first: LinePoint, second: LinePoint): number {
   return Math.hypot(second.x - first.x, second.y - first.y)
}

function angleDegrees(from: LinePoint, to: LinePoint): number {
   return Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI
}

function pointAt(from: LinePoint, length: number, degrees: number): LinePoint {
   const radians = degrees * Math.PI / 180
   return { x: from.x + length * Math.cos(radians), y: from.y + length * Math.sin(radians) }
}

// ##############
// # PUBLIC API #
// ##############

/** The ends of a line laid out in `frame`. */
export function lineEndsOf(frame: OrientedFrame): LineEnds {
   const center = { x: frame.centerX, y: frame.centerY }
   return {
      start: pointAt(center, -frame.width / 2, frame.rotation),
      end:   pointAt(center, frame.width / 2, frame.rotation),
   }
}

/** The frame a line from `start` to `end` is laid out in: as wide as it is long, no height, turned toward `end`. */
export function lineFrameOf(ends: LineEnds): OrientedFrame {
   const rotation = Math.round(normalizedRotation(angleDegrees(ends.start, ends.end)) * ROTATION_STEPS_PER_DEGREE) / ROTATION_STEPS_PER_DEGREE
   return {
      centerX:  (ends.start.x + ends.end.x) / 2,
      centerY:  (ends.start.y + ends.end.y) / 2,
      width:    distance(ends.start, ends.end),
      height:   0,
      rotation: rotation === -180 ? 180 : rotation,
   }
}

/** The ends after `moved` is dragged to `pointer`, the other end staying, and the guides the dragged end caught.
 *  The line never gets shorter than MIN_LINE_LENGTH_PT. */
export function draggedLineEnds(start: LineEnds, moved: LineEnd, pointer: LinePoint, options: LineEndDragOptions): { ends: LineEnds; guides: SnapGuide[] } {
   const fixed = moved === 'start' ? start.end : start.start
   let point = pointer
   let guides: SnapGuide[] = []
   if (options.shiftKey) {
      const stepped = Math.round(angleDegrees(fixed, pointer) / SHIFT_STEP_DEGREES) * SHIFT_STEP_DEGREES
      point = pointAt(fixed, distance(fixed, pointer), stepped)
   } else {
      const snapped = snapMove({ x: pointer.x, y: pointer.y, width: 0, height: 0 }, options.targets, options.thresholdPt, options.free)
      point = { x: snapped.rect.x, y: snapped.rect.y }
      guides = snapped.guides
   }
   if (distance(fixed, point) < MIN_LINE_LENGTH_PT) {
      const away = distance(fixed, point) === 0 ? angleDegrees(fixed, start[moved]) : angleDegrees(fixed, point)
      point = pointAt(fixed, MIN_LINE_LENGTH_PT, away)
      guides = []
   }
   return { ends: moved === 'start' ? { start: point, end: fixed } : { start: fixed, end: point }, guides }
}

/** What a released end drag writes for a line counted from `reference`: its offsets, its length and its angle, the
 *  lengths in millimetres. A level line clears its rotation. */
export function lineGeometry(reference: PlacedReference, frame: OrientedFrame): PlacedGeometry {
   return {
      ...offsetsForRect(reference, unrotatedRect(frame)),
      width:    { unit: 'mm', value: ptToMm(frame.width) },
      rotation: frame.rotation === 0 ? null : frame.rotation,
   }
}
