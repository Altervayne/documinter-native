/*
 * Where a catalog card lands while a page template is open. Over the header or footer band (the page's top or
 * bottom margin, inset a little from the paper edge and the text area) the block joins that band's flow. Anywhere
 * else it becomes a page item of the template where the card is held: a frame the width of a new placed item and
 * one line tall, centered on the pointer, snapped to the margins and the page's center lines and held on the paper,
 * its offsets counted from the page's top-left corner. A card clicked instead of dragged makes the same item at the center of
 * the part of the page in view. Page points throughout; pure.
 */

// -- Type Imports --
import type { Length, PageMaster } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { SnapGuide } from './placedTransform'

// -- Utils Imports --
import { PT_PER_MM, lengthToPt } from './pageContentArea'
import { offsetsForRect, pageItemReference } from './placedGeometry'
import { keptOnPaper, snapMove } from './placedTransform'
import { PLACED_DEFAULT_WIDTH } from './catalogInsertion'

// #########
// # TYPES #
// #########

export type TemplateBand = 'header' | 'footer'

/** What a card held over a page of the open template lands in: a band's flow, or the page as a page item. */
export type TemplateZone = TemplateBand | 'page'

/** A page item a card makes: its frame on the page, the guides it snapped to, and its offsets from the page's
 *  top-left corner. */
export interface PageItemDrop {
   frame:  PageRect
   guides: readonly SnapGuide[]
   dx:     Length
   dy:     Length
}

// #############
// # CONSTANTS #
// #############

// A band starts this far into its margin from the paper edge, as a fraction of the margin, and ends this far
// short of the text area.
const BAND_OUTER_FRACTION = 0.24
const BAND_INNER_GAP_PT = 1 * PT_PER_MM

// A new page item is one line of body text tall until it is filled.
const ITEM_HEIGHT_PT = 5.5 * PT_PER_MM

// ##############
// # PUBLIC API #
// ##############

/** The header and footer bands of a page laid out with `master`: its top and bottom margins across the text
 *  width. */
export function templateBandRects(master: PageMaster, page: PageSize): Record<TemplateBand, PageRect> {
   const { top, right, bottom, left } = master.margins
   const x = left * PT_PER_MM
   const width = Math.max(0, page.widthPt - (left + right) * PT_PER_MM)
   const topPt = top * PT_PER_MM
   const bottomPt = bottom * PT_PER_MM
   const headerTop = topPt * BAND_OUTER_FRACTION
   const footerTop = page.heightPt - bottomPt + BAND_INNER_GAP_PT
   return {
      header: { x, y: headerTop, width, height: Math.max(0, topPt - BAND_INNER_GAP_PT - headerTop) },
      footer: { x, y: footerTop, width, height: Math.max(0, page.heightPt - bottomPt * BAND_OUTER_FRACTION - footerTop) },
   }
}

/** Which zone a page point falls in: a band once it reaches within `tolerancePt` of it, else the page. */
export function templateZoneAt(bands: Record<TemplateBand, PageRect>, pointY: number, tolerancePt: number): TemplateZone {
   if (pointY <= bands.header.y + bands.header.height + tolerancePt) return 'header'
   if (pointY >= bands.footer.y - tolerancePt) return 'footer'
   return 'page'
}

/** The frame a new page item takes centered on `point`, one line tall. */
export function pageItemFrameAt(point: { x: number; y: number }): PageRect {
   const width = lengthToPt(PLACED_DEFAULT_WIDTH)
   return { x: point.x - width / 2, y: point.y - ITEM_HEIGHT_PT / 2, width, height: ITEM_HEIGHT_PT }
}

/** A page item held at `point`: its frame snapped to the content area and the page's center lines (not with
 *  `free`), held on the paper, and its offsets from the page's top-left corner. */
export function pageItemDrop(point: { x: number; y: number }, page: PageSize, contentArea: PageRect, thresholdPt: number, free: boolean): PageItemDrop {
   const targets = [contentArea, { x: 0, y: 0, width: page.widthPt, height: page.heightPt }]
   const snapped = keptOnPaper(snapMove(pageItemFrameAt(point), targets, thresholdPt, free), 0, page)
   const offsets = offsetsForRect(pageItemReference('top-left', page), snapped.rect)
   return { frame: snapped.rect, guides: snapped.guides, dx: offsets.dx, dy: offsets.dy }
}

/** A page item made by a click on a card: at the center of the part of the page in view, snapped like a drop. */
export function pageItemAtViewCenter(visible: PageRect, page: PageSize, contentArea: PageRect, thresholdPt: number): PageItemDrop {
   const center = { x: visible.x + visible.width / 2, y: visible.y + visible.height / 2 }
   return pageItemDrop(center, page, contentArea, thresholdPt, false)
}
