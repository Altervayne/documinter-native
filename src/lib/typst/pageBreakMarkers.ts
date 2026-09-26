/*
 * Where the page canvas draws each page break. A break prints nothing, so its place is read off the boxes the
 * compiler measured around it: it ends the page the flow is on when the flow reaches it, and its marker sits
 * just under the lowest box of that page, or at the top of the content area when the page holds nothing yet.
 * Positions are in page points; the content column is that of the page template the page is laid out with.
 * Editor chrome only: nothing here reaches the Typst source.
 */

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { NodeId, PageMaster, TypstDocument } from './model/types'

// -- Utils Imports --
import { findNode } from './model/nodeIndex'
import { contentAreaOfPage, type PageRect } from './pageContentArea'
import { REGION_PADDING_PX } from './svgMetrics'

// #############
// # CONSTANTS #
// #############

/** Pixels between the lowest box of a page and the marker under it. */
export const BREAK_MARKER_GAP_PX = 6

/** The marker's on-screen height: the dashed line and its label. */
export const BREAK_MARKER_HEIGHT_PX = 20

// #########
// # TYPES #
// #########

export interface PageBreakMarker {
   nodeId: NodeId
   /** The page the break ends. */
   page:   number
   /** The content column's left edge and width. */
   x:      number
   width:  number
   /** The bottom of the lowest box above the break on its page, or the content area's top on an empty page. */
   y:      number
   /** False when `y` is the content area's top: the page holds nothing before the break. */
   followsContent: boolean
}

/** The page runs of the flow: every break's marker, and the page each master switch takes effect on. */
interface BreakWalk {
   markers: PageBreakMarker[]
   runs:    { fromPage: number; master: PageMaster }[]
}

/** One measured box of a top-level flow node. */
interface FlowBox {
   page:   number
   bottom: number
   /** A placed node sits where its offsets put it, not in the flow, so it never lifts a marker. */
   isPlaced: boolean
}

// ###########
// # HELPERS #
// ###########

/** The boxes each top-level flow node drew, its nested nodes' boxes included, in page order. Master content and
 *  boxes naming no node are left out. */
function boxesByFlowNode(document: TypstDocument, clickMap: readonly ClickRegion[]): Map<NodeId, FlowBox[]> {
   const boxes = new Map<NodeId, FlowBox[]>()
   for (const region of clickMap) {
      const location = findNode(document, region.id)
      if (location === null || location.region !== 'flow') continue
      const topId = location.ancestors[0] ?? location.node.id
      const isPlaced = location.node.kind === 'placed' || location.ancestors.some(id => findNode(document, id)?.node.kind === 'placed')
      const list = boxes.get(topId) ?? []
      list.push({ page: region.page, bottom: region.y + region.height, isPlaced })
      boxes.set(topId, list)
   }
   for (const list of boxes.values()) list.sort((first, second) => first.page - second.page)
   return boxes
}

// ##############
// # PUBLIC API #
// ##############

function walkBreaks(document: TypstDocument, clickMap: readonly ClickRegion[], pages: readonly TypstPageDescriptor[]): BreakWalk {
   const boxes = boxesByFlowNode(document, clickMap)
   const markers: PageBreakMarker[] = []
   const runs = [{ fromPage: 0, master: document.masters[0] }]
   let page = 0
   let lowest: number | null = null
   let pageHasBoxes = false
   let master: PageMaster = document.masters[0]

   for (const node of document.flow) {
      if (node.kind !== 'break') {
         for (const box of boxes.get(node.id) ?? []) {
            if (box.page < page) continue
            if (box.page > page) {
               page = box.page
               lowest = null
            }
            pageHasBoxes = true
            if (!box.isPlaced) lowest = Math.max(lowest ?? box.bottom, box.bottom)
         }
         continue
      }

      // A switch to another template is a page setup rule, which starts no page on an empty one: that page is
      // laid out with the new template instead.
      const nextMaster = node.master === undefined ? undefined : document.masters.find(candidate => candidate.id === node.master)
      const startsPage = nextMaster === undefined || pageHasBoxes
      const column = startsPage ? master : nextMaster
      const descriptor = pages[page]
      if (descriptor !== undefined) {
         const area = contentAreaOfPage(column, page, descriptor)
         markers.push({ nodeId: node.id, page, x: area.x, width: area.width, y: lowest ?? area.y, followsContent: lowest !== null })
      }
      if (nextMaster !== undefined) runs.push({ fromPage: startsPage ? page + 1 : page, master: nextMaster })
      if (startsPage) page += 1
      master = nextMaster ?? master
      lowest = null
      pageHasBoxes = false
   }
   return { markers, runs }
}

/** Every page break of the main flow with its marker's place, in flow order. A break whose page the compile did
 *  not produce gets none. Only the top level of the flow holds breaks: Typst refuses one inside a container. */
export function pageBreakMarkers(document: TypstDocument, clickMap: readonly ClickRegion[], pages: readonly TypstPageDescriptor[]): PageBreakMarker[] {
   return walkBreaks(document, clickMap, pages).markers
}

/** The master each compiled page is laid out with, by page index: the first master until a page break switches
 *  to another, from the page after the break (or the break's own page when nothing is on it yet). */
export function mastersOfPages(document: TypstDocument, clickMap: readonly ClickRegion[], pages: readonly TypstPageDescriptor[]): PageMaster[] {
   const { runs } = walkBreaks(document, clickMap, pages)
   return pages.map((_page, index) => runs.filter(run => run.fromPage <= index).at(-1)?.master ?? document.masters[0])
}

/** The content area of every compiled page, by page index, from the master each is laid out with. */
export function contentAreasOfPages(document: TypstDocument, clickMap: readonly ClickRegion[], pages: readonly TypstPageDescriptor[]): PageRect[] {
   const masters = mastersOfPages(document, clickMap, pages)
   return pages.map((page, index) => contentAreaOfPage(masters[index], index, page))
}

/** A marker's on-screen box at the page's pt->px scale: across the content column, padded like a node's
 *  selection box, a small gap under the content it follows. */
export function breakMarkerBox(marker: PageBreakMarker, scale: number): { left: number; top: number; width: number; height: number } {
   return {
      left:   marker.x * scale - REGION_PADDING_PX,
      top:    marker.y * scale + (marker.followsContent ? BREAK_MARKER_GAP_PX : 0),
      width:  marker.width * scale + REGION_PADDING_PX * 2,
      height: BREAK_MARKER_HEIGHT_PX,
   }
}
