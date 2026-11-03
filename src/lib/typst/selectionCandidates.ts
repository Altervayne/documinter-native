/*
 * What lies under a point of a Typst page, front to back: what a plain click there could select in the mode, so the
 * first row is what a plain click selects. Each region the point lands on gives the node a click there selects, then
 * that node and its holders as far as a click could select them. A region is hit where its button is drawn, except
 * a shape, which is hit on its own geometry while the page shows the shape as it is now. The page template comes
 * after the nodes in template mode, where a click on the empty page clears the selection, and the shown guides last.
 */

// -- Utils Imports --
import { kindOfNode, nodeOwnName } from './blockKinds'
import { pagePaperMm } from './guideGesture'
import { GUIDE_STRIP_PX, guidePt, isGuideOnPaper } from './guideView'
import { isDrawnFresh } from './menuHitTest'
import { isGuideLocked, isGuideShown } from './model/guideCategories'
import { guideMillimetres, guidesOf } from './model/guideOperations'
import { findMaster, findNode, regionNodeId } from './model/nodeIndex'
import { outermostPlacedOf, placedPaintLayer } from './model/placedLayer'
import { placedLayoutBox } from './placedGeometry'
import { isPointOnShape, LINE_HIT_BAND_PX } from './shapeHitTest'
import { boxOnPage, paddedRegionBox, REGION_PADDING_PX } from './svgMetrics'
import { clickSelection } from './templateMode'

// -- Type Imports --
import type { TypstBlockKind } from './blockKinds'
import type { ClickRegion } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { CanvasMode } from './editPermissions'
import type { GuideAxis } from './guideGesture'
import type { FlowNode, NodeId, PlacedNode, TypstDocument } from './model/types'
import type { PageSize } from './pageContentArea'

// #########
// # TYPES #
// #########

/** The head a row is listed under: in front of the text, the text, behind the text and the page, the guides. */
export type CandidateGroup = 'front' | 'text' | 'back' | 'guides'

/** A muted chip on a row: page template content seen from a document page, a placed item that moves with the text,
 *  and the item's lock. A locked guide carries 'locked'. */
export type CandidateChip = 'template' | 'flow' | 'locked' | 'position'

interface CandidateLook {
   group: CandidateGroup
   chips: readonly CandidateChip[]
   /** A shape's own color, shown as a dot in place of a kind icon; null for anything else. */
   dot:   string | null
}

/** One row: what selecting it selects, and what its icon and words name. A node's `name` is the name it carries of
 *  its own ('' when it has none, and its kind names it); `copy` is the copy of a repeat the point is over. */
export type SelectionCandidate = CandidateLook & (
   | { kind: 'node'; nodeId: NodeId; copy: CopyTrail | null; blockKind: TypstBlockKind; isPageItem: boolean; name: string }
   | { kind: 'guide'; masterId: NodeId; guideId: string; axis: GuideAxis; mm: number }
   | { kind: 'template'; masterId: NodeId; name: string }
)

/** What the canvas knows besides the page: the document being edited, the one the regions were laid out from, the
 *  mode, the selection (a second click inside a placed item selects what was clicked) and the View menu's Guides. */
export interface CandidateContext {
   document:      TypstDocument
   drawnDocument: TypstDocument | null
   mode:          CanvasMode
   selectedId:    NodeId | null
   showGuides:    boolean
}

export interface CandidateInput extends CandidateContext {
   /** The regions as the page stacks them in the mode, the one drawn on top last. */
   regions: readonly ClickRegion[]
   /** Screen pixels per page point. */
   scale:   number
}

/** A page: its index, the page template it is laid out with and its size in points. */
export interface CandidatePage extends PageSize {
   index:    number
   masterId: NodeId
}

/** A region button's box on the page, in screen pixels, and the rotation it is turned by about its center. */
export interface RegionButtonBox {
   left:     number
   top:      number
   width:    number
   height:   number
   rotation: number | null
}

// #############
// # CONSTANTS #
// #############

// The longest own name a row carries.
const NAME_LENGTH = 80

// ###########
// # HELPERS #
// ###########

/** A box at least LINE_HIT_BAND_PX tall, grown about its middle: a line, which has no height, is hit along a band. */
function withHitBand<Box extends { top: number; height: number }>(box: Box): Box {
   if (box.height >= LINE_HIT_BAND_PX) return box
   return { ...box, top: box.top - (LINE_HIT_BAND_PX - box.height) / 2, height: LINE_HIT_BAND_PX }
}

function isInButton(box: RegionButtonBox, point: { x: number; y: number }, scale: number): boolean {
   const centerX = box.left + box.width / 2
   const centerY = box.top + box.height / 2
   const radians = -(box.rotation ?? 0) * Math.PI / 180
   const offsetX = point.x * scale - centerX
   const offsetY = point.y * scale - centerY
   const alongX = offsetX * Math.cos(radians) - offsetY * Math.sin(radians)
   const alongY = offsetX * Math.sin(radians) + offsetY * Math.cos(radians)
   return Math.abs(alongX) <= box.width / 2 && Math.abs(alongY) <= box.height / 2
}

/** The shape node a region stands for while the page draws it as it is in the document, else null. */
function freshShapeOf(input: CandidateInput, nodeId: NodeId): PlacedNode | null {
   const node = findNode(input.document, nodeId)?.node
   if (node?.kind !== 'placed' || node.shape === undefined) return null
   return isDrawnFresh(input.document, input.drawnDocument, nodeId) ? node : null
}

function isRegionHit(input: CandidateInput, region: ClickRegion, page: CandidatePage, point: { x: number; y: number }): boolean {
   const shape = freshShapeOf(input, regionNodeId(input.document, region.id))
   if (shape !== null) return isPointOnShape(shape, placedLayoutBox(shape, region), point, input.scale)
   return isInButton(regionButtonBox(region, input.scale, page), point, input.scale)
}

/** The nodes a click on `leafId` could select, front first: what the click selects, then the leaf and its holders
 *  innermost first, each as far as a click could select it as itself. */
function selectableChain(input: CandidateInput, leafId: NodeId): NodeId[] {
   const { document, mode, selectedId } = input
   const first = clickSelection(document, leafId, mode, selectedId)
   const location = findNode(document, leafId)
   if (first === null || location === null) return []
   const chain = [leafId, ...[...location.ancestors].reverse()]
      .filter(id => findNode(document, id) !== null && clickSelection(document, id, mode, selectedId) === id)
   return [first, ...chain.filter(id => id !== first)]
}

function groupOf(document: TypstDocument, nodeId: NodeId): CandidateGroup {
   const location = findNode(document, nodeId)
   if (location === null || location.region === 'header' || location.region === 'footer') return 'text'
   if (outermostPlacedOf(document, nodeId) === null) return 'text'
   return placedPaintLayer(document, nodeId) === 'background' ? 'back' : 'front'
}

/** A shape's color for its dot: its fill (a gradient's first stop, a tiling's color), else its border's. */
function dotOf(node: FlowNode): string | null {
   if (node.kind !== 'placed' || node.shape === undefined) return null
   const fill = node.frame?.fill
   if (typeof fill === 'string') return fill
   if (fill?.kind === 'gradient') return fill.stops[0]?.color ?? null
   if (fill?.kind === 'tiling') return fill.color
   return node.frame?.stroke?.color ?? null
}

function nodeRow(input: CandidateInput, nodeId: NodeId, copy: CopyTrail | null): SelectionCandidate | null {
   const location = findNode(input.document, nodeId)
   if (location === null) return null
   const { node, parent } = location
   const isPageItem = node.kind === 'placed' && parent.kind === 'masterRegion' && parent.region === 'items'
   const chips: CandidateChip[] = []
   if (input.mode === 'content' && location.region !== 'flow') chips.push('template')
   if (node.kind === 'placed' && !isPageItem) chips.push('flow')
   if (node.kind === 'placed' && node.lock !== undefined) chips.push(node.lock)
   return {
      kind:       'node',
      nodeId,
      copy,
      blockKind:  kindOfNode(node),
      isPageItem,
      name:       nodeOwnName(node, NAME_LENGTH),
      group:      groupOf(input.document, nodeId),
      chips,
      dot:        dotOf(node),
   }
}

/** The shown guides of the page's template whose strip the point is on, the one drawn on top first. */
function guideRows(input: CandidateInput, page: CandidatePage, point: { x: number; y: number }): SelectionCandidate[] {
   const master = findMaster(input.document, page.masterId)
   if (!input.showGuides || master === null || input.scale <= 0) return []
   const reach = GUIDE_STRIP_PX / 2 / input.scale
   return [...guidesOf(master)].reverse().flatMap(guide => {
      if (!isGuideShown(input.document, guide) || !isGuideOnPaper(guide, page)) return []
      const across = guide.axis === 'vertical' ? point.x : point.y
      if (Math.abs(guidePt(guide, page) - across) > reach) return []
      return [{
         kind:     'guide' as const,
         masterId: master.id,
         guideId:  guide.id,
         axis:     guide.axis,
         mm:       guideMillimetres(guide, pagePaperMm(page)),
         group:    'guides' as const,
         chips:    isGuideLocked(input.document, guide) ? ['locked' as const] : [],
         dot:      null,
      }]
   })
}

// ##############
// # PUBLIC API #
// ##############

/** A region button's box at `scale`: padded like its ring and cut to the page, or turned about its center with a
 *  turned placed item, so the button is hit where the item is drawn; at least LINE_HIT_BAND_PX tall. */
export function regionButtonBox(region: ClickRegion, scale: number, page: PageSize): RegionButtonBox {
   const { frame } = region
   if (frame === undefined) return { ...boxOnPage(withHitBand(paddedRegionBox(region, scale)), page.widthPt * scale, page.heightPt * scale), rotation: null }
   return {
      ...withHitBand({
         left:   (frame.centerX - frame.width / 2) * scale - REGION_PADDING_PX,
         top:    (frame.centerY - frame.height / 2) * scale - REGION_PADDING_PX,
         width:  frame.width * scale + REGION_PADDING_PX * 2,
         height: frame.height * scale + REGION_PADDING_PX * 2,
      }),
      rotation: frame.rotation,
   }
}

/** Whether a region stands for a shape item, whose clicks are read through candidatesAt. */
export function isShapeRegion(document: TypstDocument, regionId: string): boolean {
   const node = findNode(document, regionNodeId(document, regionId))?.node
   return node?.kind === 'placed' && node.shape !== undefined
}

/** What lies under `point` of `page`, in page points, front to back. */
export function candidatesAt(input: CandidateInput, page: CandidatePage, point: { x: number; y: number }): SelectionCandidate[] {
   const rows: SelectionCandidate[] = []
   const listed = new Set<NodeId>()
   const pageRegions = input.regions.filter(region => region.page === page.index)
   for (const region of [...pageRegions].reverse()) {
      if (!isRegionHit(input, region, page, point)) continue
      for (const nodeId of selectableChain(input, regionNodeId(input.document, region.id))) {
         if (listed.has(nodeId)) continue
         listed.add(nodeId)
         const row = nodeRow(input, nodeId, region.copy ?? null)
         if (row !== null) rows.push(row)
      }
   }
   const master = input.mode === 'template' ? findMaster(input.document, page.masterId) : null
   if (master !== null) rows.push({ kind: 'template', masterId: master.id, name: master.name, group: 'back', chips: [], dot: null })
   return [...rows, ...guideRows(input, page, point)]
}
