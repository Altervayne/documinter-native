/*
 * What the position footer under a Typst workspace reads: the paper and the page in view, the zoom, and the
 * selection's box in page points. The page writes it into a small store of its tab and only the footer subscribes,
 * so a drag frame renders the footer and nothing above it. `set` keeps the old object when nothing differs, which
 * is what lets a subscriber skip a render.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { ClickRegion, OrientedFrame } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { CanvasMode } from './editPermissions'
import type { Length, NodeId, PageMaster, TypstDocument } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { PaperDimensions } from './paperCatalog'

// -- Utils Imports --
import { canMove, canResize } from './editPermissions'
import { findNode } from './model/nodeIndex'
import { regionOf } from './copyRegions'
import { placedFrameOfRing, placedLayoutBox, unrotatedRect } from './placedGeometry'
import { containerWidthOf } from './regionGeometry'
import { PT_PER_MM } from './pageContentArea'
import { pageSizeMm, paperChoiceIdOf, paperChoiceName } from './paperCatalog'

// #########
// # TYPES #
// #########

export interface FooterSelection {
   nodeId:    NodeId
   kind:      'placed' | 'flow'
   page:      number
   /** The paper of that page in millimetres, which X and Y reach across. */
   paperMm:   PaperDimensions
   /** Page points of the unrotated frame (placed) or the drawn box (flow). */
   box:       PageRect
   /** The offsets a placed item's frame was drawn with, which a typed position moves from; null in the flow. */
   drawnOffsets: { dx: Length; dy: Length } | null
   canMove:   boolean
   canResize: boolean
   /** Flow leaf with a set width: its percent and the column width it is a percent of, in points. */
   flowWidth: { percent: number; columnPt: number } | 'auto' | null
}

export interface CanvasReadout {
   paper:       { name: string; widthMm: number; heightMm: number } | null
   /** The page in view; `masterId` is the page template it is laid out with. */
   page:        { number: number; count: number; masterId: NodeId } | null
   zoomPercent: number | null
   selection:   FooterSelection | null
   /** A compile is pending or a gesture holds the item: edits wait. */
   isSettling:  boolean
}

export interface CanvasReadoutStore {
   get:       () => CanvasReadout
   set:       (next: CanvasReadout) => void
   subscribe: (listener: () => void) => () => void
}

export interface CanvasReadoutInput {
   document:      TypstDocument
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   pages:         readonly PageSize[]
   regions:       readonly ClickRegion[]
   /** The page template of each shown page. */
   pageMasters:   readonly PageMaster[]
   mode:          CanvasMode
   selectedId:    NodeId | null
   selectedPage:  number | null
   selectedCopy:  CopyTrail | null
   /** The ring of a placed item carried, resized or turned, on each page that draws it, while that runs. */
   movingFrames:  ReadonlyMap<number, OrientedFrame>
   pageInView:    number | null
   zoomPercent:   number | null
   isSettling:    boolean
}

// #############
// # CONSTANTS #
// #############

export const EMPTY_CANVAS_READOUT: CanvasReadout = { paper: null, page: null, zoomPercent: null, selection: null, isSettling: false }

// ###########
// # HELPERS #
// ###########

function sameRect(first: PageRect, second: PageRect): boolean {
   return first.x === second.x && first.y === second.y && first.width === second.width && first.height === second.height
}

function sameLength(first: Length, second: Length): boolean {
   return first.unit === second.unit && first.value === second.value
}

function sameFlowWidth(first: FooterSelection['flowWidth'], second: FooterSelection['flowWidth']): boolean {
   if (first === null || second === null || first === 'auto' || second === 'auto') return first === second
   return first.percent === second.percent && first.columnPt === second.columnPt
}

function sameSelection(first: FooterSelection | null, second: FooterSelection | null): boolean {
   if (first === null || second === null) return first === second
   return first.nodeId === second.nodeId && first.kind === second.kind && first.page === second.page
      && first.paperMm.width === second.paperMm.width && first.paperMm.height === second.paperMm.height
      && sameRect(first.box, second.box)
      && (first.drawnOffsets === null || second.drawnOffsets === null
         ? first.drawnOffsets === second.drawnOffsets
         : sameLength(first.drawnOffsets.dx, second.drawnOffsets.dx) && sameLength(first.drawnOffsets.dy, second.drawnOffsets.dy))
      && first.canMove === second.canMove && first.canResize === second.canResize
      && sameFlowWidth(first.flowWidth, second.flowWidth)
}

export function sameReadout(first: CanvasReadout, second: CanvasReadout): boolean {
   return first.zoomPercent === second.zoomPercent && first.isSettling === second.isSettling
      && (first.paper === null || second.paper === null
         ? first.paper === second.paper
         : first.paper.name === second.paper.name && first.paper.widthMm === second.paper.widthMm && first.paper.heightMm === second.paper.heightMm)
      && (first.page === null || second.page === null
         ? first.page === second.page
         : first.page.number === second.page.number && first.page.count === second.page.count && first.page.masterId === second.page.masterId)
      && sameSelection(first.selection, second.selection)
}

// #########
// # STORE #
// #########

export function createCanvasReadoutStore(): CanvasReadoutStore {
   let current = EMPTY_CANVAS_READOUT
   const listeners = new Set<() => void>()
   return {
      get: () => current,
      set: next => {
         if (sameReadout(current, next)) return
         current = next
         listeners.forEach(listener => listener())
      },
      subscribe: listener => {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
   }
}

// ############
// # BUILDERS #
// ############

/** The selection as the footer shows it, from the compile the page shows; null with nothing selected or nothing
 *  drawn for it. A placed item reads as its unrotated layout frame, the one its offsets and size place, and while
 *  a gesture carries it, as the frame it is carried to. Anything else reads as its drawn box. */
export function footerSelectionOf(input: CanvasReadoutInput): FooterSelection | null {
   const { document, drawnDocument, selectedId, selectedCopy, regions, mode } = input
   if (selectedId === null || drawnDocument === null) return null
   const node = findNode(document, selectedId)?.node
   const drawn = findNode(drawnDocument, selectedId)?.node
   const region = regionOf(regions, selectedId, input.selectedPage, selectedCopy) ?? regionOf(regions, selectedId, null, selectedCopy)
   const size = region === undefined ? undefined : input.pages[region.page]
   if (node === undefined || drawn === undefined || region === undefined || size === undefined) return null
   const common = {
      nodeId:    selectedId,
      page:      region.page,
      paperMm:   { width: size.widthPt / PT_PER_MM, height: size.heightPt / PT_PER_MM },
      canResize: canResize(document, selectedId, mode),
   }
   if (node.kind === 'placed' && drawn.kind === 'placed') {
      const moving = input.movingFrames.get(region.page)
      const frame = moving === undefined ? placedLayoutBox(drawn, region) : placedFrameOfRing(drawn, moving)
      return {
         ...common,
         kind:         'placed',
         box:          unrotatedRect(frame),
         drawnOffsets: { dx: drawn.dx, dy: drawn.dy },
         canMove:      canMove(document, selectedId, mode),
         flowWidth:    null,
      }
   }
   const drawnPercent = drawn.kind === 'block' ? drawn.blockWidth ?? 100 : 100
   const flowWidth = node.kind === 'block' && node.blockWidth !== undefined
      ? { percent: node.blockWidth, columnPt: containerWidthOf(region, drawnPercent) }
      : 'auto'
   return {
      ...common,
      kind:         'flow',
      box:          { x: region.x, y: region.y, width: region.width, height: region.height },
      drawnOffsets: null,
      canMove:      false,
      flowWidth,
   }
}

/** The whole readout: the paper of the page template of the page in view (the first page before one is known),
 *  the page in view, the zoom and the selection. */
export function canvasReadoutOf(input: CanvasReadoutInput, t: T): CanvasReadout {
   const count = input.pages.length
   const pageIndex = input.pageInView !== null && input.pageInView < count ? input.pageInView : null
   const master = input.pageMasters[pageIndex ?? 0] ?? input.document.masters[0]
   const paperMm = master === undefined ? null : pageSizeMm({ paper: master.paper, landscape: master.landscape === true })
   return {
      paper:       master === undefined || paperMm === null
         ? null
         : { name: paperChoiceName(paperChoiceIdOf(master.paper), t), widthMm: paperMm.width, heightMm: paperMm.height },
      page:        pageIndex === null || master === undefined ? null : { number: pageIndex + 1, count, masterId: master.id },
      zoomPercent: input.zoomPercent,
      selection:   footerSelectionOf(input),
      isSettling:  input.isSettling,
   }
}
