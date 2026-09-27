/*
 * The veil template mode lays over the flow of each page: the page's content area across the whole paper width,
 * from where the text starts on that page to the bottom margin. On document page one its top edge is the first-page
 * content start, which drags, to the half millimetre, between the top margin and the last room left for text.
 */

// -- Type Imports --
import type { PageMaster } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'

// -- Utils Imports --
import { contentAreaOfPage, PT_PER_MM } from './pageContentArea'

// #############
// # CONSTANTS #
// #############

// The text keeps at least this much page below it.
const MIN_TEXT_HEIGHT_MM = 20

// A margin zone stops this short of the text area, so the flow's first and last lines stay clickable.
const MARGIN_ZONE_GAP_PT = 3 * PT_PER_MM

// ##############
// # PUBLIC API #
// ##############

/** The veil over the flow of page `pageIndex` laid out with `master`, in page points. `firstTopMm` stands in for
 *  the first-page content start while its edge is dragged. */
export function veilRect(master: PageMaster, pageIndex: number, page: PageSize, firstTopMm: number | null = null): PageRect {
   const area = contentAreaOfPage(master, pageIndex, page)
   const top = pageIndex === 0 && firstTopMm !== null ? firstTopMm * PT_PER_MM : area.y
   return { x: 0, y: top, width: page.widthPt, height: Math.max(0, area.y + area.height - top) }
}

/** Where the text starts on page one, in millimetres from the paper's top edge. */
export function firstTopMm(master: PageMaster, page: PageSize): number {
   return Math.round(contentAreaOfPage(master, 0, page).y / PT_PER_MM * 10) / 10
}

/** A dragged content start, to the half millimetre, between the top margin and the last text room on the page. */
export function clampedFirstTopMm(valueMm: number, master: PageMaster, pageHeightMm: number): number {
   const rounded = Math.round(valueMm * 2) / 2
   return Math.max(master.margins.top, Math.min(pageHeightMm - master.margins.bottom - MIN_TEXT_HEIGHT_MM, rounded))
}

/** The top and bottom margins of a page laid out with `master`, across the whole paper width, where a
 *  double-click opens an empty page template. */
export function emptyMarginZones(master: PageMaster, page: PageSize): { top: PageRect; bottom: PageRect } {
   const topPt = master.margins.top * PT_PER_MM
   const bottomPt = master.margins.bottom * PT_PER_MM
   return {
      top:    { x: 0, y: 0, width: page.widthPt, height: Math.max(0, topPt - MARGIN_ZONE_GAP_PT) },
      bottom: { x: 0, y: page.heightPt - bottomPt + MARGIN_ZONE_GAP_PT, width: page.widthPt, height: Math.max(0, bottomPt - MARGIN_ZONE_GAP_PT) },
   }
}
