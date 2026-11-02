/*
 * Page geometry of placed items, in page points. A placed item's offsets count from a reference point: a page
 * corner, edge middle or center for a page item (from its alignment), and for a flow item the top of its anchor
 * on the anchor's aligned side. The same corner of the item's unrotated frame sits on that point when both
 * offsets are zero. Everything a drag, a snap, the overlap cue and a re-anchoring drop need is computed here
 * from the model and the node boxes of the last compile, with no UI.
 */

// -- Type Imports --
import type { ClickRegion, OrientedFrame } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { CanvasMode } from './editPermissions'
import type { HorizontalSide } from './model/placedAnchors'
import type { FlowNode, Length, NodeId, PlaceAlign, PlacedNode, TypstDocument } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'

// -- Utils Imports --
import { FIGURE_TYPES } from './emitBlock'
import { BODY_TEXT_SIZE_PT } from './documintStyle'
import { findNode, regionNodeId } from './model/nodeIndex'
import { anchorOf, canAnchor, flowItemSide, sideOfNode } from './model/placedAnchors'
import { outermostPlacedOf, placedPaintLayer } from './model/placedLayer'
import { lengthToPt, ptToMm } from './pageContentArea'
import { regionOf } from './copyRegions'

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

// How far a line of text starts below the top of its glyph box, in em: the body face's ascender less its cap
// height (Inter: 0.969 - 0.727). The flow places a block at its first line's top; the glyph box starts higher.
const LINE_TOP_BELOW_GLYPHS_EM = 0.242

// The leaves whose box opens with a line of text rather than a fill, a rule or a picture.
const TEXT_FIRST_TYPES: ReadonlySet<string> = new Set(['p', 'list', 'checklist'])

// The bands a page's regions stack in, bottom first: what is drawn later wins a click. Flow items behind the text
// are drawn at the end of the page background, and those in front after the page items in front.
const STACK_BANDS = ['background', 'behind', 'flow', 'bands', 'foreground', 'placed'] as const
type StackBand = typeof STACK_BANDS[number]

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

/** The reference a placed item's offsets count from on one page (in `copy` for an item in a repeat's template), or
 *  null when it has none there: a flow item anchored to nothing, or whose anchor drew no box on that page. */
export function placedReference(
   document:  TypstDocument,
   placedId:  NodeId,
   pageIndex: number,
   page:      PageSize,
   regions:   readonly ClickRegion[],
   copy:      CopyTrail | null = null,
): PlacedReference | null {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return null
   if (location.node.align !== undefined && location.parent.kind === 'masterRegion' && location.parent.region === 'items') {
      return pageItemReference(location.node.align, page)
   }
   const anchorId = anchorOf(document, placedId)
   const side = flowItemSide(document, placedId)
   const anchor = anchorId === null ? undefined : regionOf(regions, anchorId, pageIndex, copy)
   return anchor === undefined || side === null ? null : flowItemReference(side, rectOf(anchor))
}

/** The fractions of a placed item's frame that sit on its reference: a page item's alignment, or a flow item's
 *  anchor side at the top. Null for an id that names no placed node. */
export function placedFractions(document: TypstDocument, placedId: NodeId): [number, number] | null {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return null
   if (location.node.align !== undefined && location.parent.kind === 'masterRegion' && location.parent.region === 'items') {
      return ALIGN_FRACTIONS[location.node.align]
   }
   return [SIDE_FRACTIONS[flowItemSide(document, placedId) ?? 'left'], 0]
}

/** The reference a drawn item's offsets count from, read back off the item: its frame on the page less its
 *  offsets. Exact, since the compile put the frame there from that very reference. */
export function drawnReference(document: TypstDocument, placedId: NodeId, box: OrientedFrame): PlacedReference | null {
   const location = findNode(document, placedId)
   const fractions = placedFractions(document, placedId)
   if (location === null || location.node.kind !== 'placed' || fractions === null) return null
   const [fractionX, fractionY] = fractions
   const rect = unrotatedRect(box)
   return {
      x: rect.x + fractionX * rect.width - lengthToPt(location.node.dx),
      y: rect.y + fractionY * rect.height - lengthToPt(location.node.dy),
      fractionX,
      fractionY,
   }
}

/** Where the flow starts a node, from its box: the box's top, or, for a node that opens with a line of text, that
 *  line's top, a little below the glyphs. */
function flowTopOf(document: TypstDocument, node: FlowNode, box: PageRect): number {
   const opensWithText = node.kind === 'title' || (node.kind === 'block' && TEXT_FIRST_TYPES.has(node.type))
   if (!opensWithText) return box.y
   return box.y + LINE_TOP_BELOW_GLYPHS_EM * (document.styles.text?.sizePt ?? BODY_TEXT_SIZE_PT)
}

/** The reference a flow item anchored to `anchorId` counts from, given the anchor's box on the page: the anchor's
 *  flow top on its aligned side, where the pin ends. Null for an unknown id. */
export function anchorReference(document: TypstDocument, anchorId: NodeId, anchorBox: PageRect): PlacedReference | null {
   const anchor = findNode(document, anchorId)?.node
   if (anchor === undefined) return null
   return flowItemReference(sideOfNode(anchor), { ...anchorBox, y: flowTopOf(document, anchor, anchorBox) })
}

/** The unrotated rect of an oriented frame. */
export function unrotatedRect(box: OrientedFrame): PageRect {
   return { x: box.centerX - box.width / 2, y: box.centerY - box.height / 2, width: box.width, height: box.height }
}

/** An unrotated rect turned by `rotation` degrees about its center. */
export function orientedFrameOf(rect: PageRect, rotation: number): OrientedFrame {
   return { centerX: rect.x + rect.width / 2, centerY: rect.y + rect.height / 2, width: rect.width, height: rect.height, rotation }
}

/** A placed item's layout frame from its box of the last compile. A turned item carries its frame. An upright
 *  one's box is its frame with the outer half of its border, so a size the item sets is taken from the item. */
export function placedLayoutBox(node: PlacedNode, region: ClickRegion): OrientedFrame {
   if (region.frame !== undefined) return region.frame
   const inset = Math.min((node.frame?.stroke?.widthPt ?? 0) / 2, region.width / 2, region.height / 2)
   const rect = {
      x:      region.x + inset,
      y:      region.y + inset,
      width:  node.width === undefined ? region.width - inset * 2 : lengthToPt(node.width),
      height: node.height === undefined ? region.height - inset * 2 : lengthToPt(node.height),
   }
   return orientedFrameOf(rect, node.rotation ?? 0)
}

/** The box the compile gives a placed item laid out in `frame`, which its selection ring is drawn around: an upright
 *  frame with the outer half of its border (the inverse of placedLayoutBox), a turned one as it is. */
export function placedRingFrame(node: PlacedNode, frame: OrientedFrame): OrientedFrame {
   const halfStroke = (node.frame?.stroke?.widthPt ?? 0) / 2
   if (frame.rotation !== 0 || halfStroke === 0) return frame
   return { ...frame, width: frame.width + halfStroke * 2, height: frame.height + halfStroke * 2 }
}

/** The layout frame inside a ring drawn by placedRingFrame: its inverse. */
export function placedFrameOfRing(node: PlacedNode, ring: OrientedFrame): OrientedFrame {
   const halfStroke = (node.frame?.stroke?.widthPt ?? 0) / 2
   if (ring.rotation !== 0 || halfStroke === 0) return ring
   return { ...ring, width: ring.width - halfStroke * 2, height: ring.height - halfStroke * 2 }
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

/** What a placed item snaps to on one page, apart from the content area and the page: boxes and baselines. */
interface NodeSnapLines {
   boxes:     PageRect[]
   baselines: number[]
   /** The full target lists built on these boxes, per content area and page size. */
   framed:    Map<string, readonly PageRect[]>
}

// Snap lines per drawn document, per compile's regions, per item, page and mode: a gesture and the chrome drawn
// for it on every pointer move share one walk of the regions.
const snapLinesCache = new WeakMap<TypstDocument, WeakMap<readonly ClickRegion[], Map<string, NodeSnapLines>>>()

/** Whether a node's box is a line of text, which it snaps by: a text leaf, a title or a page number. */
function isTextLine(node: FlowNode): boolean {
   if (node.kind === 'title' || node.kind === 'pageNumber') return true
   return node.kind === 'block' && !FIGURE_TYPES.has(node.type) && node.type !== 'hr'
}

function rectKey(rect: PageRect): string {
   return `${rect.x.toFixed(2)},${rect.y.toFixed(2)},${rect.width.toFixed(2)},${rect.height.toFixed(2)}`
}

/** The boxes and baselines on one page a placed item snaps to, each once: every node drawn there at any depth
 *  (band content, grid cells, other placed items and what they hold), a line of text by its glyphs as well as by
 *  the box it is laid out in, and the first baseline of every line of text. The item and what it holds are left
 *  out, and so is the flow in template mode: a page template item is drawn on pages whose flow differs. */
function nodeSnapLines(document: TypstDocument, placedId: NodeId, pageIndex: number, regions: readonly ClickRegion[], mode: CanvasMode): NodeSnapLines {
   const boxes: PageRect[] = []
   const baselines: number[] = []
   const seenBoxes = new Set<string>()
   const seenBaselines = new Set<string>()
   const addBox = (rect: PageRect): void => {
      const key = rectKey(rect)
      if (seenBoxes.has(key)) return
      seenBoxes.add(key)
      boxes.push(rect)
   }
   for (const region of regions) {
      if (region.page !== pageIndex) continue
      const nodeId = regionNodeId(document, region.id)
      const location = findNode(document, nodeId)
      if (location === null || isWithin(document, nodeId, placedId)) continue
      if (mode === 'template' && location.region === 'flow') continue
      addBox(rectOf(region))
      if (nodeId !== region.id || !isTextLine(location.node)) continue
      if (region.drawnSpan !== undefined) addBox({ ...rectOf(region), x: region.drawnSpan.x, width: region.drawnSpan.width })
      if (region.baseline !== undefined && !seenBaselines.has(region.baseline.toFixed(2))) {
         seenBaselines.add(region.baseline.toFixed(2))
         baselines.push(region.baseline)
      }
   }
   return { boxes, baselines, framed: new Map() }
}

function cachedSnapLines(document: TypstDocument, placedId: NodeId, pageIndex: number, regions: readonly ClickRegion[], mode: CanvasMode): NodeSnapLines {
   let byRegions = snapLinesCache.get(document)
   if (byRegions === undefined) {
      byRegions = new WeakMap()
      snapLinesCache.set(document, byRegions)
   }
   let byKey = byRegions.get(regions)
   if (byKey === undefined) {
      byKey = new Map()
      byRegions.set(regions, byKey)
   }
   const key = `${placedId}:${pageIndex}:${mode}`
   let lines = byKey.get(key)
   if (lines === undefined) {
      lines = nodeSnapLines(document, placedId, pageIndex, regions, mode)
      byKey.set(key, lines)
   }
   return lines
}

/**
 * The boxes a placed item snaps to on one page: the content area, the page itself (for its center lines), then
 * every node drawn on the page (see nodeSnapLines), each box once. The boxes are page points, the shape the
 * diagram editor's snap math takes.
 */
export function snapTargets(
   document:    TypstDocument,
   placedId:    NodeId,
   pageIndex:   number,
   page:        PageSize,
   contentArea: PageRect,
   regions:     readonly ClickRegion[],
   mode:        CanvasMode = 'content',
): readonly PageRect[] {
   const pageRect = { x: 0, y: 0, width: page.widthPt, height: page.heightPt }
   const lines = cachedSnapLines(document, placedId, pageIndex, regions, mode)
   const key = `${rectKey(contentArea)}:${rectKey(pageRect)}`
   const known = lines.framed.get(key)
   if (known !== undefined) return known
   const framing = new Set([rectKey(contentArea), rectKey(pageRect)])
   const targets = [contentArea, pageRect, ...lines.boxes.filter(box => !framing.has(rectKey(box)))]
   lines.framed.set(key, targets)
   return targets
}

/** The first baselines of the lines of text on one page a placed item's own first baseline snaps to. */
export function snapBaselines(document: TypstDocument, placedId: NodeId, pageIndex: number, regions: readonly ClickRegion[], mode: CanvasMode = 'content'): readonly number[] {
   return cachedSnapLines(document, placedId, pageIndex, regions, mode).baselines
}

/** How far below the top of its frame a placed item's first line of text sits on its baseline, or null for an
 *  item printing no upright text or turned. */
export function firstBaselineOffset(region: ClickRegion, box: OrientedFrame): number | null {
   if (region.baseline === undefined || region.frame !== undefined || box.rotation !== 0) return null
   return region.baseline - unrotatedRect(box).y
}

// ###########
// # OVERLAP #
// ###########

/** Whether a node prints text: a text leaf or a title. An image, a figure, a divider and a container do not. */
function printsText(document: TypstDocument, nodeId: NodeId): boolean {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return false
   if (node.kind === 'title') return true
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

// ############
// # STACKING #
// ############

/** The band a node's region stacks in: a page item behind the text, a flow item behind it and what it holds, the
 *  flow, a header or footer, a page item in front, a flow item in front and what it holds. A flow item behind
 *  the text stacks in front while it or a node inside it is selected, so its handles take the pointer. */
function stackBandOf(document: TypstDocument, nodeId: NodeId, selectedId: NodeId | null): StackBand {
   const location = findNode(document, nodeId)
   if (location === null) return 'flow'
   if (location.region === 'header' || location.region === 'footer') return 'bands'
   const behind = placedPaintLayer(document, nodeId) === 'background'
   if (location.region === 'items') return behind ? 'background' : 'foreground'
   if (!isInsidePlaced(document, nodeId)) return 'flow'
   if (!behind) return 'placed'
   const itemId = outermostPlacedOf(document, nodeId)?.id
   const isSelected = selectedId !== null && itemId !== undefined && isWithin(document, selectedId, itemId)
   return isSelected ? 'placed' : 'behind'
}

/** The regions in the order they stack on the page, so the one drawn on top takes the click: page items behind
 *  the text, flow items behind it, the flow, headers and footers, page items in front, flow items in front, each
 *  item with its content. So a click on text picks the text over an item behind it, until that item is selected.
 *  Within a band the compile's order holds, which puts a node above the node holding it. */
export function stackRegions(document: TypstDocument, regions: readonly ClickRegion[], selectedId: NodeId | null = null): ClickRegion[] {
   const rank = new Map<string, number>()
   const bandRank = (nodeId: string): number => {
      const known = rank.get(nodeId)
      if (known !== undefined) return known
      const computed = STACK_BANDS.indexOf(stackBandOf(document, regionNodeId(document, nodeId), selectedId))
      rank.set(nodeId, computed)
      return computed
   }
   return regions
      .map((region, index) => ({ region, index, band: bandRank(region.id) }))
      .sort((first, second) => first.band - second.band || first.index - second.index)
      .map(entry => entry.region)
}
