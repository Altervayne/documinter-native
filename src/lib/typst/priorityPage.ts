/*
 * The page the live compile renders in its own call: the one the caret is on, at the density that page shows at.
 * The typing path sets it; every live preview compile of a Typst document, the one started ahead of the render
 * included, carries it, so the native side returns that page's image with the result. With none set, the compile
 * renders no image and every page loads through the page image scheme.
 */

// -- Lib Imports --
import { pagePixelsPerPt } from './pageImage'

// #########
// # TYPES #
// #########

/** A page by its index, and the density it shows at in thousandths of a pixel per pt (a page image URL's step). */
export interface PriorityPage {
   page:  number
   milli: number
}

// #########
// # STATE #
// #########

let priority: PriorityPage | null = null

// ###########
// # HELPERS #
// ###########

export function setPriorityPage(next: PriorityPage | null): void {
   priority = next
}

export function priorityPage(): PriorityPage | null {
   return priority
}

/**
 * The priority page of a canvas page element (its `data-page-index`, `data-page-width-pt` and `data-page-height-pt`),
 * at the density its image is asked at for a new hash: one image pixel per device pixel of the width its image
 * density follows (`data-page-density-width`, the width once a zoom has settled), else of its displayed width. Null
 * without an element or before it has a width.
 */
export function priorityPageOf(element: HTMLElement | null): PriorityPage | null {
   if (element === null) return null
   const page = Number(element.dataset.pageIndex)
   const widthPt = Number(element.dataset.pageWidthPt)
   const heightPt = Number(element.dataset.pageHeightPt)
   if (!Number.isInteger(page) || page < 0 || !(widthPt > 0) || !(heightPt > 0)) return null
   const densityWidth = Number(element.dataset.pageDensityWidth)
   const width = densityWidth > 0 ? densityWidth : element.getBoundingClientRect().width
   const density = pagePixelsPerPt({ hash: '', widthPt, heightPt }, width, window.devicePixelRatio || 1)
   return density === null ? null : { page, milli: Math.round(density * 1000) }
}
