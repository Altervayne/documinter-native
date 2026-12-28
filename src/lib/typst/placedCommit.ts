/*
 * What a placed item gesture writes on release, and where a Placed item card dropped at a point lands. A move
 * keeps the item's reference when it stays with the same anchor (or is a page item), so the committed offsets are
 * the exact ones the page was drawn from. A Move with text item dropped over another block takes that block as its
 * anchor: the block under its top edge, which must start on the drop page (a flow item is written before its
 * anchor, so an anchor that started on an earlier page would carry it there). A page no block starts on takes no
 * item, unless the item is already anchored on that page. An item of a repeat's template is one item drawn in every
 * copy: a move keeps its anchor and writes its offsets, the same in every copy, and never re-anchors it to a block
 * of the page (another copy's, or one outside the repeat). A new shape anchors
 * as a Placed item card does; with a template open, or on a page no block starts on, it is a page item.
 */

// -- Type Imports --
import type { ClickRegion, OrientedFrame } from './compilePreview'
import type { Length, MasterPages, NodeId, PlacedLock, PlacedNode, TypstDocument } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { PlacedGeometry, PlacedPosition, PlacedTarget } from './model/placedOperations'
import type { PlacedReference } from './placedGeometry'
import type { FrameHandle } from './placedTransform'

// -- Utils Imports --
import { findNode } from './model/nodeIndex'
import { anchorOf } from './model/placedAnchors'
import { isInTemplate } from './model/repeatPlacement'
import { anchorReference, offsetsForRect, orientedFrameOf, reanchorTarget, unrotatedRect } from './placedGeometry'
import { planStayOnPage } from './placedPosition'
import { regionOf } from './copyRegions'
import { lengthToPt, ptToMm, PT_PER_MM } from './pageContentArea'
import { PLACED_DEFAULT_WIDTH } from './catalogInsertion'

// #############
// # CONSTANTS #
// #############

// A new placed item's frame as a card held over the page shows it: its width, and one line of body text tall.
const PLACED_DROP_WIDTH_PT = lengthToPt(PLACED_DEFAULT_WIDTH)
const PLACED_DROP_HEIGHT_PT = 5.5 * PT_PER_MM

// #########
// # TYPES #
// #########

/** A released move: new offsets from the same reference, the item re-anchored with offsets from its new anchor,
 *  or refused (nothing is written and the item goes back). */
export type PlacedMovePlan =
   | { kind: 'geometry'; geometry: PlacedGeometry }
   | { kind: 'reposition'; target: PlacedTarget; position: PlacedPosition }
   | { kind: 'refused' }

export interface PlacedMoveInput {
   /** The item's unrotated frame where it was released, on `dropPage`. */
   droppedRect:      PageRect
   dropPage:         number
   /** The page the item was drawn on, and the reference its offsets count from there. */
   currentPage:      number
   currentReference: PlacedReference
   regions:          readonly ClickRegion[]
}

/** Where a new placed item dropped on the page goes: right before `anchorId`, at offsets from it. `anchorBox` is the
 *  anchor's box on the page. */
export interface PlacedDrop {
   anchorId:  NodeId
   dx:        Length
   dy:        Length
   reference: PlacedReference
   anchorBox: PageRect
}

/** Where a new shape item dropped on a page goes: anchored to a block of the flow, or on a page list of a master
 *  (every page when `pages` is null), at offsets from the page's top-left corner, with the lock it starts with. */
export type ShapeDrop =
   | { kind: 'anchored' } & PlacedDrop
   | { kind: 'page'; masterId: NodeId; pages: MasterPages | null; dx: Length; dy: Length; lock: PlacedLock | null }

export interface ShapeDropInput {
   page:       number
   /** The shape's frame as it was held, on `page`. */
   frameRect:  PageRect
   pageSize:   PageSize
   /** The page template `page` is laid out with, and whether it is open. */
   masterId:   NodeId
   inTemplate: boolean
   regions:    readonly ClickRegion[]
}

// ###########
// # HELPERS #
// ###########

/** The reference a flow item anchored to `anchorId` (a node of the main flow, a Repeat by its box as a whole) would
 *  count from on `page`, or null when the anchor draws nothing there. */
function referenceOn(document: TypstDocument, anchorId: NodeId, page: number, regions: readonly ClickRegion[]): PlacedReference | null {
   const box = regionOf(regions, anchorId, page, null)
   return box === undefined ? null : anchorReference(document, anchorId, box)
}

// ##############
// # PUBLIC API #
// ##############

/** Whether a move keeps a placed item with its anchor whatever it is dropped over: an item of a repeat's template. */
export function keepsItsAnchor(document: TypstDocument, placedId: NodeId): boolean {
   const location = findNode(document, placedId)
   return location !== null && isInTemplate(document, location.ancestors)
}

/** What a move released at `droppedRect` writes for the placed item `placedId`. */
export function planPlacedMove(document: TypstDocument, placedId: NodeId, input: PlacedMoveInput): PlacedMovePlan {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return { kind: 'refused' }
   const keepReference = (): PlacedMovePlan => {
      const { dx, dy } = offsetsForRect(input.currentReference, input.droppedRect)
      return { kind: 'geometry', geometry: { dx, dy } }
   }
   const isPageItem = location.parent.kind === 'masterRegion' && location.parent.region === 'items'
   if (isPageItem) return keepReference()
   if (keepsItsAnchor(document, placedId)) return input.dropPage === input.currentPage ? keepReference() : { kind: 'refused' }

   const current = anchorOf(document, placedId)
   const next = reanchorTarget(document, input.dropPage, input.droppedRect.y, input.regions)
   if (next === null || next === current) return input.dropPage === input.currentPage ? keepReference() : { kind: 'refused' }
   const reference = referenceOn(document, next, input.dropPage, input.regions)
   if (reference === null) return { kind: 'refused' }
   return { kind: 'reposition', target: { kind: 'anchor', anchorId: next }, position: offsetsForRect(reference, input.droppedRect) }
}

/** Where a Placed item card dropped with its frame at `frameRect` on `page` lands, or null when no block starts on
 *  that page to anchor it. */
export function planPlacedDrop(document: TypstDocument, page: number, frameRect: PageRect, regions: readonly ClickRegion[]): PlacedDrop | null {
   const anchorId = reanchorTarget(document, page, frameRect.y, regions)
   if (anchorId === null) return null
   const reference = referenceOn(document, anchorId, page, regions)
   const anchorBox = regionOf(regions, anchorId, page, null)
   if (reference === null || anchorBox === undefined) return null
   return { anchorId, ...offsetsForRect(reference, frameRect), reference, anchorBox }
}

/** The frame a card shows at a page point, centered on the point: by default a new placed item's width, one line
 *  tall; a shape card's is its drop size. */
export function placedDropFrame(
   point: { x: number; y: number },
   size:  { widthPt: number; heightPt: number } = { widthPt: PLACED_DROP_WIDTH_PT, heightPt: PLACED_DROP_HEIGHT_PT },
): PageRect {
   return {
      x:      point.x - size.widthPt / 2,
      y:      point.y - size.heightPt / 2,
      width:  size.widthPt,
      height: size.heightPt,
   }
}

/** Where a new shape lands. With the template open it joins the template's every-page list, position locked as every
 *  item made there. On a document page it anchors to the block under its top edge, or, on a page no block starts on,
 *  joins the template's list for that page, first or following, and starts free. */
export function planShapeDrop(document: TypstDocument, { page, frameRect, pageSize, masterId, inTemplate, regions }: ShapeDropInput): ShapeDrop {
   const anchored = inTemplate ? null : planPlacedDrop(document, page, frameRect, regions)
   if (anchored !== null) return { kind: 'anchored', ...anchored }
   const plan = planStayOnPage({ page, box: orientedFrameOf(frameRect, 0) }, pageSize, masterId)
   const pages = inTemplate || plan.target.kind !== 'page' ? null : plan.target.pages
   return { kind: 'page', masterId, pages, dx: plan.position.dx, dy: plan.position.dy, lock: inTemplate ? 'position' : null }
}

/** What a resize to `frame` writes: the frame's size in millimetres, and the offsets that keep the resized frame
 *  where it was drawn. A text frame whose height fits its content keeps doing so unless the drag set it. An image
 *  frame with a file takes the shape it was dragged to, or, when it ends up with its picture's shape
 *  (`followsPicture`), no height: it follows the picture. */
export function planPlacedResize(
   item:           { reference: PlacedReference; isImage: boolean; holdsEmptyImage: boolean; drawn: PlacedNode },
   handle:         FrameHandle,
   frame:          OrientedFrame,
   followsPicture: boolean,
): PlacedGeometry {
   const offsets = offsetsForRect(item.reference, unrotatedRect(frame))
   const width: Length = { unit: 'mm', value: ptToMm(frame.width) }
   const height: Length = { unit: 'mm', value: ptToMm(frame.height) }
   if (item.isImage) return { ...offsets, width, height: followsPicture ? null : height }
   // A frame whose image has no file keeps the height it is drawn at: left out, it would take the fallback shape.
   const setsHeight = handle.includes('n') || handle.includes('s') || item.drawn.height !== undefined || item.holdsEmptyImage
   return { ...offsets, width, ...(setsHeight ? { height } : {}) }
}
