/*
 * Page geometry of placed items, in page points. A placed item's offsets count from a reference point: a page
 * corner, edge middle or center for a page item (from its alignment), and for a flow item the top of its anchor
 * on the anchor's aligned side. The same corner of the item's unrotated frame sits on that point when both
 * offsets are zero. Everything a drag, a snap, the overlap cue and a re-anchoring drop need is computed here
 * from the model and the node boxes of the last compile, with no UI.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { HorizontalSide } from './model/placedAnchors'
import type { Length, NodeId, PlaceAlign, TypstDocument } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'

// -- Utils Imports --
import { FIGURE_TYPES } from './emitBlock'
import { findNode } from './model/nodeIndex'
import { anchorOf, canAnchor, flowItemSide } from './model/placedAnchors'
import { ptToMm } from './pageContentArea'

// #########
// # TYPES #
// #########

/** The point a placed item's offsets count from, and which point of its frame sits on it, as fractions of the
 *  frame's size: 0 the left or top edge, 0.5 the middle, 1 the right or bottom edge. */
export interface PlacedReference {
   x:         number
   y:         number
   fractionX: number
   fractionY: number
}

/** The offsets that put a frame where it is drawn, in millimetres. */
export interface PlacedOffsets {
   dx: Length
   dy: Length
}

// #############
// # CONSTANTS #
// #############

const ALIGN_FRACTIONS: Record<PlaceAlign, [number, number]> = {
   'top-left':    [0, 0],   'top':    [0.5, 0],   'top-right':    [1, 0],
   'left':        [0, 0.5], 'center': [0.5, 0.5], 'right':        [1, 0.5],
   'bottom-left': [0, 1],   'bottom': [0.5, 1],   'bottom-right': [1, 1],
}

const SIDE_FRACTIONS: Record<HorizontalSide, number> = { left: 0, center: 0.5, right: 1 }

// ###########
// # HELPERS #
// ###########

function intersects(first: PageRect, second: PageRect): boolean {
   return first.x < second.x + second.width && second.x < first.x + first.width
      && first.y < second.y + second.height && second.y < first.y + first.height
}

function rectOf(region: ClickRegion): PageRect {
   return { x: region.x, y: region.y, width: region.width, height: region.height }
}

/** Whether a node is a placed item or sits inside one, which takes no room in the flow. */
function isInsidePlaced(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   if (location === null) return false
   return location.node.kind === 'placed' || location.ancestors.some(id => findNode(document, id)?.node.kind === 'placed')
}

/** Whether a node is `rootId` or sits inside it. */
function isWithin(document: TypstDocument, nodeId: NodeId, rootId: NodeId): boolean {
   const location = findNode(document, nodeId)
   return location !== null && (nodeId === rootId || location.ancestors.includes(rootId))
}

// ##############
// # REFERENCES #
// ##############

/** The reference of a page item: its alignment's point on the whole page. */
export function pageItemReference(align: PlaceAlign, page: PageSize): PlacedReference {
   const [fractionX, fractionY] = ALIGN_FRACTIONS[align]
   return { x: page.widthPt * fractionX, y: page.heightPt * fractionY, fractionX, fractionY }
}

/** The reference of a flow item: its anchor's top on the anchor's aligned side. `anchor` is the anchor's own box,
 *  whose aligned edge is the edge of its container on that side. */
export function flowItemReference(side: HorizontalSide, anchor: PageRect): PlacedReference {
   const fractionX = SIDE_FRACTIONS[side]
   return { x: anchor.x + anchor.width * fractionX, y: anchor.y, fractionX, fractionY: 0 }
}

/** The reference a placed item's offsets count from on one page, or null when it has none there: a flow item
 *  anchored to nothing, or whose anchor drew no box on that page. */
export function placedReference(
   document:  TypstDocument,
   placedId:  NodeId,
   pageIndex: number,
   page:      PageSize,
   regions:   readonly ClickRegion[],
): PlacedReference | null {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return null
   if (location.node.align !== undefined && location.parent.kind === 'masterRegion' && location.parent.region === 'items') {
      return pageItemReference(location.node.align, page)
   }
   const anchorId = anchorOf(document, placedId)
   const side = flowItemSide(document, placedId)
   const anchor = regions.find(region => region.id === anchorId && region.page === pageIndex)
   return anchor === undefined || side === null ? null : flowItemReference(side, rectOf(anchor))
}

/** The unrotated frame of a placed item `widthPt` x `heightPt` at offsets `dxPt`, `dyPt` from its reference. */
export function placedFrameRect(reference: PlacedReference, dxPt: number, dyPt: number, widthPt: number, heightPt: number): PageRect {
   return {
      x:      reference.x - reference.fractionX * widthPt + dxPt,
      y:      reference.y - reference.fractionY * heightPt + dyPt,
      width:  widthPt,
      height: heightPt,
   }
}

/** The offsets, in millimetres to the tenth, that put a frame at `rect` from `reference`: the inverse of
 *  placedFrameRect, for a drag release and for a change of reference (Stay on page, Move with text). */
export function offsetsForRect(reference: PlacedReference, rect: PageRect): PlacedOffsets {
   return {
      dx: { unit: 'mm', value: ptToMm(rect.x + reference.fractionX * rect.width - reference.x) },
      dy: { unit: 'mm', value: ptToMm(rect.y + reference.fractionY * rect.height - reference.y) },
   }
}

/** The axis-aligned bounds of a frame turned by `degrees` about its center. */
export function rotatedBounds(rect: PageRect, degrees: number): PageRect {
   const radians = degrees * Math.PI / 180
   const cosine = Math.abs(Math.cos(radians))
   const sine = Math.abs(Math.sin(radians))
   const width = rect.width * cosine + rect.height * sine
   const height = rect.width * sine + rect.height * cosine
   return { x: rect.x + (rect.width - width) / 2, y: rect.y + (rect.height - height) / 2, width, height }
}

// ###########
// # SNAPPING #
// ###########

/**
 * The boxes a placed item snaps to on one page: the content area, the page itself (for its center lines), its
 * anchor, the other placed items and the top-level flow blocks. Its own box and anything inside it are left out.
 * The boxes are page points, the shape the diagram editor's snap math takes.
 */
export function snapTargets(
   document:    TypstDocument,
   placedId:    NodeId,
   pageIndex:   number,
   page:        PageSize,
   contentArea: PageRect,
   regions:     readonly ClickRegion[],
): PageRect[] {
   const targets: PageRect[] = [contentArea, { x: 0, y: 0, width: page.widthPt, height: page.heightPt }]
   for (const region of regions) {
      if (region.page !== pageIndex || isWithin(document, region.id, placedId)) continue
      const location = findNode(document, region.id)
      if (location === null) continue
      const isPlaced = location.node.kind === 'placed'
      const isTopOfFlow = location.region === 'flow' && location.ancestors.length === 0
      if (isPlaced || isTopOfFlow) targets.push(rectOf(region))
   }
   return targets
}

// ###########
// # OVERLAP #
// ###########

/** Whether a node prints text: a text leaf, a title or a slot. An image, a figure, a divider and a container
 *  do not. */
function printsText(document: TypstDocument, nodeId: NodeId): boolean {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return false
   if (node.kind === 'title' || node.kind === 'slot') return true
   return node.kind === 'block' && !FIGURE_TYPES.has(node.type) && node.type !== 'hr'
}

/** The text regions on one page a placed item's box crosses, for the overlap cue. Pass the axis-aligned bounds
 *  of a rotated item. Text inside a placed item, the item's own included, never counts. */
export function overlappedTextRegions(
   document:  TypstDocument,
   placedId:  NodeId,
   box:       PageRect,
   pageIndex: number,
   regions:   readonly ClickRegion[],
): ClickRegion[] {
   return regions.filter(region => region.page === pageIndex
      && !isWithin(document, region.id, placedId)
      && !isInsidePlaced(document, region.id)
      && printsText(document, region.id)
      && intersects(box, rectOf(region)))
}

// #############
// # RE-ANCHOR #
// #############

/** A vertical extent on one page. */
interface Extent {
   top:    number
   bottom: number
}

/** The vertical extent of each top-level flow node on each page, from its boxes and its nested nodes' boxes. */
function flowExtents(document: TypstDocument, regions: readonly ClickRegion[]): Map<NodeId, Map<number, Extent>> {
   const extents = new Map<NodeId, Map<number, Extent>>()
   for (const region of regions) {
      const location = findNode(document, region.id)
      if (location === null || location.region !== 'flow' || isInsidePlaced(document, region.id)) continue
      const topId = location.ancestors[0] ?? location.node.id
      const byPage = extents.get(topId) ?? new Map<number, Extent>()
      const current = byPage.get(region.page)
      const bottom = region.y + region.height
      byPage.set(region.page, current === undefined
         ? { top: region.y, bottom }
         : { top: Math.min(current.top, region.y), bottom: Math.max(current.bottom, bottom) })
      extents.set(topId, byPage)
   }
   return extents
}

/**
 * The node a Move with text item dropped on page `pageIndex` with its top edge at `topY` anchors to: the top-level
 * block under that edge (the nearest above it in a gap), or the node after it when that block is a heading. The
 * item is written before its anchor, so the anchor must start on the drop page; when it does not, the first
 * block starting on that page takes the item. Null when no block starts on the page: the item cannot move with
 * text there.
 */
export function reanchorTarget(document: TypstDocument, pageIndex: number, topY: number, regions: readonly ClickRegion[]): NodeId | null {
   const extents = flowExtents(document, regions)
   const startsOnPage = (nodeId: NodeId): boolean => Math.min(...extents.get(nodeId)?.keys() ?? [Infinity]) === pageIndex
   const flow = document.flow

   let under = -1
   let nearestAbove = -1
   let nearestBottom = -Infinity
   flow.forEach((node, index) => {
      const extent = extents.get(node.id)?.get(pageIndex)
      if (extent === undefined || node.kind === 'placed' || node.kind === 'break') return
      if (under === -1 && extent.top <= topY && topY <= extent.bottom) under = index
      if (extent.bottom <= topY && extent.bottom >= nearestBottom) {
         nearestAbove = index
         nearestBottom = extent.bottom
      }
   })

   const found = under !== -1 ? under : nearestAbove
   if (found !== -1) {
      const anchor = flow.slice(found).find(node => node.kind === 'break' || canAnchor(node))
      if (anchor !== undefined && anchor.kind !== 'break' && startsOnPage(anchor.id)) return anchor.id
   }
   return flow.find(node => canAnchor(node) && startsOnPage(node.id))?.id ?? null
}
