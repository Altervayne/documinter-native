/*
 * Where the Typst page's pages sit on screen, read live from the DOM: each page is drawn in an element marked with
 * its index and its width in points, so a screen point maps to a page point on whatever page it falls on, after any
 * scroll or zoom.
 */

// -- Type Imports --
import type { GuidePageBox } from './guideGesture'

// #########
// # TYPES #
// #########

/** Where a page sits on screen and how many pixels one of its points takes. */
export interface PageFrame {
   element: Element
   left:    number
   top:     number
   pxPerPt: number
}

// ##############
// # PUBLIC API #
// ##############

/** The page `page` inside `canvas` on screen, or null when it is not drawn or has no width yet. */
export function pageFrameOf(canvas: Element, page: number): PageFrame | null {
   const element = canvas.querySelector(`[data-page-index="${page}"]`)
   if (element === null) return null
   const widthPt = Number(element.getAttribute('data-page-width-pt') ?? 0)
   const rect = element.getBoundingClientRect()
   if (widthPt <= 0 || rect.width <= 0) return null
   return { element, left: rect.left, top: rect.top, pxPerPt: rect.width / widthPt }
}

/** The index of the page drawn at viewport height `y`, or of the nearest page to it; null with no page. */
export function pageAtY(canvas: Element | null, y: number): number | null {
   let nearest: { page: number; distance: number } | null = null
   for (const element of Array.from(canvas?.querySelectorAll('[data-page-index]') ?? [])) {
      const rect = element.getBoundingClientRect()
      const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0
      if (nearest === null || distance < nearest.distance) nearest = { page: Number(element.getAttribute('data-page-index')), distance }
   }
   return nearest?.page ?? null
}

/** A screen point in the points of a page. */
export function pagePointOf(frame: PageFrame, clientX: number, clientY: number): { x: number; y: number } {
   return { x: (clientX - frame.left) / frame.pxPerPt, y: (clientY - frame.top) / frame.pxPerPt }
}

/** The page nearest a screen point and the point in its points, held on its paper: where a label by the pointer
 *  sits when the pointer is over a ruler or between pages. Null with no page drawn. */
export function pagePointNear(canvas: Element, clientX: number, clientY: number): { page: number; point: { x: number; y: number } } | null {
   const page = pageAtY(canvas, clientY)
   const frame = page === null ? null : pageFrameOf(canvas, page)
   if (page === null || frame === null) return null
   const widthPt = Number(frame.element.getAttribute('data-page-width-pt') ?? 0)
   const heightPt = Number(frame.element.getAttribute('data-page-height-pt') ?? 0)
   const point = pagePointOf(frame, clientX, clientY)
   return { page, point: { x: Math.min(widthPt, Math.max(0, point.x)), y: Math.min(heightPt, Math.max(0, point.y)) } }
}

/** The pages drawn in `canvas`, as a guide drag and a ruler menu read them: each one's template, its box on screen
 *  and its paper in points. */
export function guidePageBoxesOf(canvas: Element): GuidePageBox[] {
   return Array.from(canvas.querySelectorAll<HTMLElement>('[data-page-index]'), element => {
      const box = element.getBoundingClientRect()
      const widthPt = Number(element.dataset.pageWidthPt ?? 0)
      const heightPt = Number(element.dataset.pageHeightPt ?? 0)
      return {
         index:    Number(element.dataset.pageIndex),
         masterId: element.dataset.pageMaster ?? '',
         left:     box.left,
         top:      box.top,
         width:    box.width,
         height:   widthPt > 0 ? heightPt * box.width / widthPt : 0,
         widthPt,
         heightPt,
      }
   }).filter(page => page.widthPt > 0 && page.width > 0)
}
