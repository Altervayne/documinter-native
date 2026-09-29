/*
 * The content area of a page: the rectangle between the margins of the page template the page is laid out with,
 * its top moved on document page one to where that template starts the text there. Every reader of a page's
 * content area goes through here, so page one and a page of another template read right.
 */

// -- Type Imports --
import type { TypstPageDescriptor } from './compilePreview'
import type { Length, PageMaster } from './model/types'

// -- Utils Imports --
import { BODY_TEXT_SIZE_PT } from './documintStyle'
import { pageSizeMm } from './paperCatalog'

// #############
// # CONSTANTS #
// #############

export const PT_PER_MM = 72 / 25.4

// #########
// # TYPES #
// #########

/** A rectangle on a page, in page points from its top-left corner. */
export interface PageRect {
   x:      number
   y:      number
   width:  number
   height: number
}

/** A page's size in points. */
export type PageSize = Pick<TypstPageDescriptor, 'widthPt' | 'heightPt'>

// ##############
// # PUBLIC API #
// ##############

/** A model length in points; an em is the body text size. */
export function lengthToPt(length: Length): number {
   switch (length.unit) {
      case 'mm': return length.value * PT_PER_MM
      case 'pt': return length.value
      case 'em': return length.value * BODY_TEXT_SIZE_PT
   }
}

/** Points in millimetres, to the tenth: the precision the model stores offsets and sizes at. */
export function ptToMm(points: number): number {
   return Math.round(points / PT_PER_MM * 10) / 10
}

/** The size of a page laid out with `master`: its paper, turned to the master's shape. */
export function paperSizeOf(master: Pick<PageMaster, 'paper' | 'landscape'>): PageSize {
   const { width, height } = pageSizeMm({ paper: master.paper, landscape: master.landscape === true })
   return { widthPt: width * PT_PER_MM, heightPt: height * PT_PER_MM }
}

/** The content area of page `pageIndex` laid out with `master`. */
export function contentAreaOfPage(master: PageMaster, pageIndex: number, page: PageSize): PageRect {
   const { top, right, bottom, left } = master.margins
   const firstTop = pageIndex === 0 && master.firstContentTop !== undefined ? lengthToPt(master.firstContentTop) : null
   const y = firstTop ?? top * PT_PER_MM
   return {
      x:      left * PT_PER_MM,
      y,
      width:  page.widthPt - (left + right) * PT_PER_MM,
      height: Math.max(0, page.heightPt - bottom * PT_PER_MM - y),
   }
}
