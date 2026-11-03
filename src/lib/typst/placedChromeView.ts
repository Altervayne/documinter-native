/*
 * What the page draws for the selected placed item, page by page, before, during and after a gesture: its handles,
 * the pin to its anchor, the hatch over the text it covers, and during a gesture the lifted pixels when there are
 * any, the frame, the guides, the gap or offsets readout, the size or angle readout. A move is drawn
 * on two pages when the pointer leaves the item's page: the lifted pixels stay with the page they were lifted off,
 * the frame's ring, the guides, the pin to the would-be anchor and the readout go to the page under the pointer.
 * A move or a turn always draws the frame's ring where the item goes: the lifted base hides the page's own ring
 * and marks, and an item with little or no ink of its own (an empty one) would show nothing else. A resize that
 * changes an image frame's shape draws the picture itself in the new frame by its fit, over the page without the
 * item, since the lifted pixels only scale. An item of a repeat's template is one item drawn in every copy: the lift
 * carries every copy on its page, and a move echoes on each other copy there, its frame where it goes and the
 * offsets every copy takes, lighter than the grabbed copy's readout (copies on other pages follow with the compile).
 * A line has a handle on each end instead of the frame's handles and the rotation handle; dragging an end draws the
 * line's new frame dashed, with the dragged end's position. Pure: the view follows from the gesture's state and the last compile's boxes.
 */

// -- Type Imports --
import type { ClickRegion, OrientedFrame, TypstPageDescriptor } from './compilePreview'
import type { CanvasMode } from './editPermissions'
import type { BlockNode, ImageFit, NodeId, TypstDocument } from './model/types'
import type { PageRect } from './pageContentArea'
import type { LiftedPixels } from './pageLift'
import type { PlacedCanvasTarget } from './placedCanvasTarget'
import type { CopyTrail } from './copyRegions'
import type { PlacedReference } from './placedGeometry'
import type { FrameHandle, SnapGuide } from './placedTransform'
import type { HorizontalSide } from './model/placedAnchors'
import type { LineEnd, LineEnds } from './lineEnds'
import type { LengthFormat } from '../lengthUnits'

// -- Utils Imports --
import { findNode } from './model/nodeIndex'
import { regionOf, sameCopy } from './copyRegions'
import { isVectorImage } from './imageFrameWords'
import { sideOfNode } from './model/placedAnchors'
import { formatLengthPt } from '../lengthUnits'
import { placedPaintLayer } from './model/placedLayer'
import { lengthToPt } from './pageContentArea'
import {
   anchorReference, orientedFrameOf, overlappedTextRegions, placedLayoutBox, placedRingFrame, rotatedBounds, snapTargets, unrotatedRect,
} from './placedGeometry'
import { FRAME_HANDLES, moveMeasure, offsetsReadout, sizeReadout } from './placedTransform'
import { lineEndsOf, lineFrameOf } from './lineEnds'

// #########
// # TYPES #
// #########

interface Point {
   x: number
   y: number
}

/** The lifted pixels as they are drawn now: the page without the item, and the item's layer; or, with `fit`, an
 *  image frame's picture filling `layer` (the frame inside its padding) by that fit. */
export interface LiftedView {
   baseUrl:  string
   layerUrl: string
   layer:    PageRect
   rotation: number
   pivot:    Point
   fit?:     ImageFit
}

/** The handles on the frame; `dashed` draws the frame's line too, for a selection inside the item. An image frame's
 *  handles say what its corners and its sides do. A line's are its two ends, in page points. */
export interface HandlesView {
   frame:     OrientedFrame
   handles:   readonly FrameHandle[]
   canRotate: boolean
   dashed:    boolean
   titles:    { corner: string; side: string } | null
   lineEnds:  LineEnds | null
   /** The item is an SVG image, which the chrome names with the Vector badge. Absent = not. */
   isVector?: boolean
}

/** A readout pill at a page point, on one side of it. `across` is the frame's height between the point and the
 *  frame's other edge, in page points, where an above or below readout goes when its side runs out of view. */
export interface ReadoutView {
   text:      string
   at:        Point
   placement: 'above' | 'below' | 'right'
   across:    number
}

/** The gap to the nearest box: a measure line along `axis` from `start` to `end` at `across`, and its text. */
export interface MeasureView {
   axis:   'x' | 'y'
   start:  number
   end:    number
   across: number
   text:   string
}

export interface PinView {
   itemCenter:  Point
   anchorPoint: Point
   anchorBox:   PageRect
   label:       string
   side:        HorizontalSide
}

/** The item's frame clipped to one text block it covers. */
export interface OverlapView {
   clip:     PageRect
   frame:    OrientedFrame
   radiusPt: number
}

/** Another copy of an item of a repeat's template while a move carries the grabbed one: its frame where it goes,
 *  and the readout of the offsets every copy takes. */
export interface EchoView {
   ring:    OrientedFrame
   readout: ReadoutView
}

/** Everything drawn for the placed item on one page, in page points. */
export interface PlacedChromeView {
   lifted:   LiftedView | null
   handles:  HandlesView | null
   /** The frame carried or turned, drawn as the selection ring, over the lifted pixels or, without them, while the
    *  item stays drawn in place. Like the outline, the box the compile will give the item (see placedRingFrame), so
    *  it is drawn where the page's own ring lands. */
   ring:     OrientedFrame | null
   /** The dashed frame of a resize. */
   outline:  OrientedFrame | null
   guides:   readonly SnapGuide[]
   measure:  MeasureView | null
   readout:  ReadoutView | null
   pin:      PinView | null
   overlaps: readonly OverlapView[]
   /** The item's other copies on its page while a move carries one; absent for none. */
   echoes?:  readonly EchoView[]
}

/** A gesture on the selected item, as far as it has gone: a move (its shift on the item's own page, and its
 *  unrotated frame on the page under the pointer), a resize (the new frame, and whether an image frame ends up
 *  following its picture's shape), a turn (the new angle) or a line's end dragged (the line's ends now). */
export type PlacedGestureState =
   | { kind: 'move'; shift: { x: number; y: number }; dropPage: number; dropRect: PageRect; guides: readonly SnapGuide[]; wouldAnchor: NodeId | null }
   | { kind: 'resize'; handle: FrameHandle; frame: OrientedFrame; guides: readonly SnapGuide[]; followsPicture: boolean }
   | { kind: 'rotate'; rotation: number }
   | { kind: 'lineEnd'; end: LineEnd; ends: LineEnds; guides: readonly SnapGuide[] }

/** The words the chrome prints, in the interface language. */
export interface PlacedChromeWords {
   anchorChip:        string
   offsetsReadout:    string
   gapReadout:        string
   sizeReadout:       string
   /** The size readout of an image frame taking its picture's shape. */
   pictureReadout:    string
   angleReadout:      string
   imageCornerHandle: string
   imageSideHandle:   string
   lengthFormat:      LengthFormat
}

export interface PlacedChromeInput {
   /** The document the page was drawn from. */
   drawnDocument: TypstDocument
   target:        PlacedCanvasTarget
   gesture:       PlacedGestureState | null
   pixels:        LiftedPixels | null
   regions:       readonly ClickRegion[]
   pages:         readonly TypstPageDescriptor[]
   contentAreas:  readonly PageRect[]
   /** Whether the frame may be resized and turned here. */
   canResize:     boolean
   canRotate:     boolean
   /** The canvas mode, which decides what the item measures its gaps to. */
   mode:          CanvasMode
   /** The selection is a node inside the item, not the item itself. */
   isInner:       boolean
   words:         PlacedChromeWords
   nameOf:        (nodeId: NodeId) => string
}

// #############
// # CONSTANTS #
// #############

// Two scales closer than this keep a frame's shape.
const SAME_SCALE = 0.001

// ###########
// # HELPERS #
// ###########

function emptyView(): PlacedChromeView {
   return { lifted: null, handles: null, ring: null, outline: null, guides: [], measure: null, readout: null, pin: null, overlaps: [] }
}

function centerOf(frame: OrientedFrame): { x: number; y: number } {
   return { x: frame.centerX, y: frame.centerY }
}

function boundsOf(frame: OrientedFrame): PageRect {
   return rotatedBounds(unrotatedRect(frame), frame.rotation)
}

function translatedRect(rect: PageRect, shift: { x: number; y: number }): PageRect {
   return { ...rect, x: rect.x + shift.x, y: rect.y + shift.y }
}

/** The pin from a frame to its anchor on one page (in `copy` for an anchor in a repeat's template), or null when the
 *  anchor draws nothing there. */
function pinTo(input: PlacedChromeInput, anchorId: NodeId | null, page: number, frame: OrientedFrame, reference: PlacedReference | null, copy: CopyTrail | null): PinView | null {
   if (anchorId === null) return null
   const anchorBox = regionOf(input.regions, anchorId, page, copy)
   const anchor = findNode(input.drawnDocument, anchorId)?.node
   if (anchorBox === undefined || anchor === undefined) return null
   const point = reference ?? anchorReference(input.drawnDocument, anchorId, anchorBox)
   if (point === null) return null
   return {
      itemCenter:  centerOf(frame),
      anchorPoint: { x: point.x, y: point.y },
      anchorBox:   { x: anchorBox.x, y: anchorBox.y, width: anchorBox.width, height: anchorBox.height },
      label:       input.words.anchorChip.replace('{name}', () => input.nameOf(anchorId)),
      side:        sideOfNode(anchor),
   }
}

/** The hatch over each text block a frame covers on one page. An item behind the text is meant to lie under it,
 *  so it covers nothing. */
function overlapsOf(input: PlacedChromeInput, frame: OrientedFrame, page: number): OverlapView[] {
   if (placedPaintLayer(input.drawnDocument, input.target.id) === 'background') return []
   const radius = input.target.drawn.frame?.radius
   const radiusPt = radius === undefined ? 0 : lengthToPt(radius)
   return overlappedTextRegions(input.drawnDocument, input.target.id, boundsOf(frame), page, input.regions).map(region => ({
      clip: { x: region.x, y: region.y, width: region.width, height: region.height },
      frame,
      radiusPt,
   }))
}

function handlesOn(input: PlacedChromeInput, frame: OrientedFrame): HandlesView {
   const { words } = input
   const isLine = input.target.drawn.shape?.kind === 'line'
   return {
      frame,
      handles:   input.canResize && !isLine ? FRAME_HANDLES : [],
      canRotate: input.canRotate && !isLine,
      dashed:    input.isInner,
      titles:    input.target.isImage ? { corner: words.imageCornerHandle, side: words.imageSideHandle } : null,
      lineEnds:  isLine && input.canResize ? lineEndsOf(frame) : null,
      isVector:  isVectorImage(input.drawnDocument, input.target.drawn) || undefined,
   }
}

/** An image frame's picture drawn in `frame` by its fit, inside the frame's padding, turned with it; null without
 *  the lifted page to draw it over, or without a file. */
function pictureIn(input: PlacedChromeInput, frame: OrientedFrame): LiftedView | null {
   const { target, pixels } = input
   const asset = target.isImage ? (target.drawn.body[0] as BlockNode).asset : undefined
   const src = asset === undefined ? undefined : input.drawnDocument.assets[asset]?.src
   if (pixels === null || src === undefined) return null
   const inset = target.drawn.frame?.inset
   const insetPt = Math.min(inset === undefined ? 0 : lengthToPt(inset), frame.width / 2, frame.height / 2)
   const rect = unrotatedRect(frame)
   return {
      baseUrl:  pixels.baseUrl,
      layerUrl: src,
      layer:    { x: rect.x + insetPt, y: rect.y + insetPt, width: rect.width - 2 * insetPt, height: rect.height - 2 * insetPt },
      rotation: frame.rotation,
      pivot:    centerOf(frame),
      fit:      target.imageFit,
   }
}

function liftedAt(pixels: LiftedPixels, layer: PageRect, rotation: number, pivot: { x: number; y: number }): LiftedView {
   return { baseUrl: pixels.baseUrl, layerUrl: pixels.layerUrl, layer, rotation, pivot }
}


/** The readout a move shows: the gap to the nearest box beside, above or below the frame, else its offsets from
 *  the reference it would count from. */
function moveReadouts(input: PlacedChromeInput, page: number, rect: PageRect, reference: PlacedReference | null): { measure: MeasureView | null; readout: ReadoutView | null } {
   const size = input.pages[page]
   const area = input.contentAreas[page]
   const neighbors = size === undefined || area === undefined ? [] : snapTargets(input.drawnDocument, input.target.id, page, size, area, input.regions, input.mode).slice(2)
   const measured = moveMeasure(rect, neighbors, reference)
   const { words } = input
   if (measured.kind === 'gap') {
      const text = words.gapReadout.replace('{length}', () => formatLengthPt(measured.end - measured.start, words.lengthFormat))
      return { measure: { axis: measured.axis, start: measured.start, end: measured.end, across: measured.across, text }, readout: null }
   }
   const text = offsetsReadout(words.offsetsReadout, measured.dxPt, measured.dyPt, words.lengthFormat)
   return { measure: null, readout: { text, at: { x: rect.x + rect.width / 2, y: rect.y }, placement: 'above', across: rect.height } }
}

/** The other copies on the item's page of an item of a repeat's template, moved by `shift` as the grabbed one is, each
 *  with the offsets the move gives the item: the same in every copy. */
function echoesOf(input: PlacedChromeInput, shift: { x: number; y: number }): EchoView[] {
   const { target, words } = input
   const moved = translatedRect(unrotatedRect(target.box), shift)
   const dxPt = moved.x + target.reference.fractionX * moved.width - target.reference.x
   const dyPt = moved.y + target.reference.fractionY * moved.height - target.reference.y
   const text = offsetsReadout(words.offsetsReadout, dxPt, dyPt, words.lengthFormat)
   return input.regions
      .filter(region => region.id === target.id && region.page === target.page && region.copy !== undefined && !sameCopy(region.copy, target.region.copy))
      .map(region => {
         const box = placedLayoutBox(target.drawn, region)
         const rect = translatedRect(unrotatedRect(box), shift)
         return {
            ring:    placedRingFrame(target.drawn, orientedFrameOf(rect, box.rotation)),
            readout: { text, at: { x: rect.x + rect.width / 2, y: rect.y }, placement: 'above', across: rect.height },
         }
      })
}

// ##############
// # PUBLIC API #
// ##############

/** An image frame's lifted layer resized from `start` to `frame`, scaled about their centers; null when its pixels
 *  cannot show the result: a text frame rewraps, and an image frame of a new shape crops, letterboxes or stretches
 *  its picture anew. */
export function resizedLayer(layer: PageRect, start: OrientedFrame, frame: OrientedFrame, isImage: boolean): PageRect | null {
   if (!isImage || start.width <= 0 || start.height <= 0) return null
   const scale = frame.width / start.width
   if (Math.abs(scale - frame.height / start.height) > SAME_SCALE) return null
   return {
      x:      frame.centerX + (layer.x - start.centerX) * scale,
      y:      frame.centerY + (layer.y - start.centerY) * scale,
      width:  layer.width * scale,
      height: layer.height * scale,
   }
}

/** The chrome of the selected placed item on each page it shows on, by page index. */
export function placedChromeViews(input: PlacedChromeInput): Map<number, PlacedChromeView> {
   const { target, gesture, pixels, words } = input
   const views = new Map<number, PlacedChromeView>()
   const viewOn = (page: number): PlacedChromeView => {
      const existing = views.get(page)
      if (existing !== undefined) return existing
      const created = emptyView()
      views.set(page, created)
      return created
   }
   const source = viewOn(target.page)
   const box = target.box
   const center = centerOf(box)
   // An item in a repeat's template counts from its anchor in its own copy.
   const copy = target.region.copy ?? null

   if (gesture === null) {
      source.handles = handlesOn(input, box)
      source.pin = pinTo(input, target.anchorId, target.page, box, target.reference, copy)
      source.overlaps = overlapsOf(input, box, target.page)
      return views
   }

   if (gesture.kind === 'rotate') {
      const frame = { ...box, rotation: gesture.rotation }
      source.handles = handlesOn(input, frame)
      source.ring = placedRingFrame(target.drawn, frame)
      if (pixels !== null) source.lifted = liftedAt(pixels, pixels.layer, gesture.rotation - box.rotation, center)
      const bounds = boundsOf(frame)
      source.readout = { text: words.angleReadout.replace('{angle}', String(gesture.rotation)), at: { x: bounds.x + bounds.width, y: bounds.y }, placement: 'right', across: 0 }
      source.pin = pinTo(input, target.anchorId, target.page, frame, target.reference, copy)
      source.overlaps = overlapsOf(input, frame, target.page)
      return views
   }

   if (gesture.kind === 'lineEnd') {
      const frame = lineFrameOf(gesture.ends)
      const point = gesture.ends[gesture.end]
      source.handles = handlesOn(input, frame)
      source.outline = placedRingFrame(target.drawn, frame)
      source.guides = gesture.guides
      source.readout = { text: offsetsReadout(words.offsetsReadout, point.x, point.y, words.lengthFormat), at: point, placement: 'above', across: 0 }
      return views
   }

   if (gesture.kind === 'resize') {
      const { frame } = gesture
      const layer = pixels === null ? null : resizedLayer(pixels.layer, box, frame, target.isImage)
      if (pixels !== null && layer !== null) source.lifted = liftedAt(pixels, layer, 0, center)
      else if (target.isImage) source.lifted = pictureIn(input, frame)
      source.outline = placedRingFrame(target.drawn, frame)
      source.guides = gesture.guides
      const bounds = boundsOf(frame)
      source.readout = {
         text:      sizeReadout(gesture.followsPicture ? words.pictureReadout : words.sizeReadout, frame.width, frame.height, words.lengthFormat),
         at:        { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height },
         placement: 'below',
         across:    bounds.height,
      }
      source.pin = pinTo(input, target.anchorId, target.page, frame, target.reference, copy)
      source.overlaps = overlapsOf(input, frame, target.page)
      return views
   }

   if (pixels !== null) source.lifted = liftedAt(pixels, translatedRect(pixels.layer, gesture.shift), 0, center)
   if (copy !== null) source.echoes = echoesOf(input, gesture.shift)
   const drop = viewOn(gesture.dropPage)
   const dropFrame = orientedFrameOf(gesture.dropRect, box.rotation)
   drop.ring = placedRingFrame(target.drawn, dropFrame)
   const keepsReference = gesture.dropPage === target.page && gesture.wouldAnchor === target.anchorId
   const anchorBox = gesture.wouldAnchor === null ? undefined : regionOf(input.regions, gesture.wouldAnchor, gesture.dropPage, copy)
   const reference = keepsReference
      ? target.reference
      : anchorBox === undefined || gesture.wouldAnchor === null ? null : anchorReference(input.drawnDocument, gesture.wouldAnchor, anchorBox)
   drop.guides = gesture.guides
   drop.pin = pinTo(input, gesture.wouldAnchor, gesture.dropPage, dropFrame, reference, copy)
   drop.overlaps = overlapsOf(input, dropFrame, gesture.dropPage)
   const { measure, readout } = moveReadouts(input, gesture.dropPage, gesture.dropRect, reference)
   drop.measure = measure
   drop.readout = readout
   return views
}
