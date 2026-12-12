/*
 * Where the Typst page's rulers draw: the pages as the scroll area lays them out, in CSS pixels from the top-left
 * corner of the scroll area's content, so a scroll only shifts the rulers' drawing (one transform) and never changes
 * what they draw. The rulers never lay out pages of their own: these come from the drawn page frames, of which only
 * the first two (and, among pages of other widths, one more) are measured, the rest following from the compiled page
 * sizes the way the page column stacks them. Also the pages the left ruler draws (those near the view), the page the
 * top ruler follows, and the selection's boxes.
 */

// -- Type Imports --
import type { CSSProperties } from 'react'
import type { ClickRegion, OrientedFrame } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { PageMaster } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'

// -- Utils Imports --
import { contentAreaOfPage, PT_PER_MM } from './pageContentArea'
import { rotatedBounds, unrotatedRect } from './placedGeometry'
import { regionsOfCopy } from './copyRegions'
import { RULER_SIZE_PX } from './rulerScale'

// #############
// # CONSTANTS #
// #############

// Two measurements this close, in CSS pixels, are the same.
const SAME_PX = 0.01

// #########
// # TYPES #
// #########

/** A box on screen, in CSS pixels. */
export interface ScreenBox {
   left:   number
   top:    number
   width:  number
   height: number
}

/** A drawn page as read from the DOM: its index, its box on screen and its paper in points. */
export interface MeasuredPage {
   index:    number
   box:      ScreenBox
   widthPt:  number
   heightPt: number
}

/** A page as the rulers draw it: its box in the scroll area's content (CSS pixels from the content's top-left
 *  corner) and its paper in millimetres. */
export interface RulerPage {
   index:    number
   left:     number
   top:      number
   width:    number
   height:   number
   pxPerPt:  number
   widthMm:  number
   heightMm: number
}

/** The scroll area's offsets. */
export interface ScrollOffsets {
   left: number
   top:  number
}

/** A box of the selection on one page, in page points. */
export interface RulerSelectionBox {
   page: number
   rect: PageRect
}

/** The selection as the rulers show it: its box on each page that draws it, and the page whose box the top ruler
 *  shows (where the selection was clicked, else its first page); null with nothing selected. */
export interface RulerSelection {
   boxes:   readonly RulerSelectionBox[]
   topPage: number | null
}

interface RulerSelectionInput {
   selectedId:   string | null
   /** The page the selection was clicked on, when it was clicked on the page. */
   selectedPage: number | null
   /** The copy of a repeat the selection was clicked in, whose boxes the rulers show. */
   selectedCopy?: CopyTrail | null
   regions:      readonly ClickRegion[]
   /** The frame a placed item is carried, resized or turned to, on each page that draws it, while that runs. */
   movingFrames: ReadonlyMap<number, OrientedFrame>
}

// ##############
// # PUBLIC API #
// ##############

/** The pages in the scroll area's content coordinates, from their boxes on screen, the scroll area's padding box on
 *  screen (`origin`) and how far it is scrolled. */
export function rulerPagesOf(measured: readonly MeasuredPage[], origin: { left: number; top: number }, scroll: ScrollOffsets): RulerPage[] {
   return measured
      .filter(page => page.widthPt > 0 && page.box.width > 0)
      .map(page => {
         const pxPerPt = page.box.width / page.widthPt
         return {
            index:    page.index,
            left:     page.box.left - origin.left + scroll.left,
            top:      page.box.top - origin.top + scroll.top,
            width:    page.box.width,
            height:   page.heightPt * pxPerPt,
            pxPerPt,
            widthMm:  page.widthPt / PT_PER_MM,
            heightMm: page.heightPt / PT_PER_MM,
         }
      })
      .sort((first, second) => first.index - second.index)
}

/** Every drawn page's box on screen, from the page sizes and the measured boxes of the column's first page, its
 *  second, and the first page whose width in points differs from the first's. The column stacks its pages centered,
 *  one gap apart: at fit width every page is as wide as the first, at a zoom every page has the first's pt->px scale,
 *  which the page of another width tells apart. */
export function pageColumnBoxes(
   pages: readonly PageSize[], first: ScreenBox, second: ScreenBox | null, otherWidth: ScreenBox | null,
): MeasuredPage[] {
   const firstPage = pages[0]
   if (firstPage === undefined || firstPage.widthPt <= 0) return []
   const pxPerPt = first.width / firstPage.widthPt
   const isFitWidth = otherWidth !== null && near(otherWidth.width, first.width)
   const widthOf = (page: PageSize): number => (isFitWidth ? first.width : page.widthPt * pxPerPt)
   const heightOf = (page: PageSize): number => (page.widthPt > 0 ? widthOf(page) * page.heightPt / page.widthPt : 0)
   const gap = second === null ? 0 : second.top - first.top - heightOf(firstPage)
   const centerX = first.left + first.width / 2
   let top = first.top
   return pages.map((page, index) => {
      const width = widthOf(page)
      const height = heightOf(page)
      const measured = { index, box: { left: centerX - width / 2, top, width, height }, widthPt: page.widthPt, heightPt: page.heightPt }
      top += height + gap
      return measured
   })
}

/** The drawn pages in the scroll area's content coordinates, from the page sizes and at most three page frames
 *  measured on screen (pageColumnBoxes). */
export function drawnPagesOf(scroller: HTMLElement, pages: readonly PageSize[]): RulerPage[] {
   const boxOf = (index: number): ScreenBox | null => scroller.querySelector<HTMLElement>(`[data-page-index="${index}"]`)?.getBoundingClientRect() ?? null
   const first = pages.length === 0 ? null : boxOf(0)
   if (first === null) return []
   const otherIndex = pages.findIndex(page => page.widthPt !== pages[0].widthPt)
   const otherBox = otherIndex < 0 ? null : boxOf(otherIndex)
   const box = scroller.getBoundingClientRect()
   const origin = { left: box.left + scroller.clientLeft, top: box.top + scroller.clientTop }
   const measured = pageColumnBoxes(pages, first, pages.length > 1 ? boxOf(1) : null, otherBox)
   return rulerPagesOf(measured, origin, { left: scroller.scrollLeft, top: scroller.scrollTop })
}

/** Where a length along a page edge shows on its ruler: the page's edge in content pixels, plus the length at the
 *  page's scale, less the scroll. */
export function rulerPosition(pageEdgePx: number, offsetMm: number, pxPerPt: number, scrollPx: number): number {
   return pageEdgePx + offsetMm * PT_PER_MM * pxPerPt - scrollPx
}

/** The transforms that scroll the rulers' drawings with the content: the top one sideways, the left one up and down. */
export function rulerTransforms(scroll: ScrollOffsets): { top: string; left: string } {
   return { top: `translate(${-scroll.left} 0)`, left: `translate(0 ${-scroll.top})` }
}

/** The pages the left ruler draws: those in view, and those within one view's height above and below, so a scroll
 *  rarely brings in a page the ruler has not drawn. */
export function pagesNearView(pages: readonly RulerPage[], scrollTop: number, viewportHeight: number): number[] {
   const from = scrollTop - viewportHeight
   const to = scrollTop + 2 * viewportHeight
   return pages.filter(page => page.top < to && page.top + page.height > from).map(page => page.index)
}

/** The page whose height holds `contentY`, or the nearest one; null with no page. */
export function pageAtContentY(pages: readonly RulerPage[], contentY: number): number | null {
   let nearest: { index: number; distance: number } | null = null
   for (const page of pages) {
      const distance = contentY < page.top ? page.top - contentY : contentY > page.top + page.height ? contentY - page.top - page.height : 0
      if (nearest === null || distance < nearest.distance) nearest = { index: page.index, distance }
   }
   return nearest?.index ?? null
}

/** Whether two pages draw the same top ruler: the same paper across, at the same place, with the same side margins. */
export function sameTopRuler(first: RulerPage, second: RulerPage, firstBody: PageRect | undefined, secondBody: PageRect | undefined): boolean {
   return near(first.left, second.left) && near(first.width, second.width) && near(first.pxPerPt, second.pxPerPt)
      && near(firstBody?.x ?? 0, secondBody?.x ?? 0) && near(firstBody?.width ?? 0, secondBody?.width ?? 0)
}

export function samePages(first: readonly RulerPage[], second: readonly RulerPage[]): boolean {
   return first.length === second.length && first.every((page, position) => {
      const other = second[position]
      return page.index === other.index && near(page.left, other.left) && near(page.top, other.top)
         && near(page.width, other.width) && near(page.height, other.height)
   })
}

/** Each page's text area, which the rulers shade the margins around: from the page template the page is laid out
 *  with in the current document, so a margin edit shows before its compile lands. `draggedFirstTopMm` stands in for
 *  page one's text start while its edge is dragged in template mode. */
export function rulerBodiesOf(pages: readonly PageSize[], masters: readonly PageMaster[], draggedFirstTopMm: number | null = null): PageRect[] {
   return pages.map((page, index) => {
      const area = contentAreaOfPage(masters[index] ?? masters[0], index, page)
      if (index !== 0 || draggedFirstTopMm === null) return area
      const top = draggedFirstTopMm * PT_PER_MM
      return { ...area, y: top, height: Math.max(0, area.y + area.height - top) }
   })
}

/** The selection's boxes for the rulers: the frame a placed item is moving to while it moves, else the regions the
 *  selected node draws, as its rings show them. */
export function rulerSelectionOf({ selectedId, selectedPage, selectedCopy = null, regions, movingFrames }: RulerSelectionInput): RulerSelection {
   const boxes: RulerSelectionBox[] = movingFrames.size > 0
      ? Array.from(movingFrames, ([page, frame]) => ({ page, rect: rotatedBounds(unrotatedRect(frame), frame.rotation) }))
      : selectedId === null ? [] : regionsOfCopy(regions, selectedId, selectedCopy)
         .map(region => ({ page: region.page, rect: { x: region.x, y: region.y, width: region.width, height: region.height } }))
   if (boxes.length === 0) return { boxes, topPage: null }
   const clicked = boxes.find(box => box.page === selectedPage)
   return { boxes, topPage: (clicked ?? boxes[0]).page }
}

/** The canvas pane's grid: a ruler row and column around the scroll area, or the scroll area alone. */
export function ruledGridStyle(showsRulers: boolean): CSSProperties {
   const tracks = showsRulers ? `${RULER_SIZE_PX}px minmax(0, 1fr)` : 'minmax(0, 1fr)'
   return { display: 'grid', gridTemplateColumns: tracks, gridTemplateRows: tracks }
}

/** The scroll area's cell in that grid. */
export function ruledScrollCellStyle(showsRulers: boolean): CSSProperties {
   const track = showsRulers ? 2 : 1
   return { gridRow: track, gridColumn: track }
}

// ###########
// # HELPERS #
// ###########

function near(first: number, second: number): boolean {
   return Math.abs(first - second) < SAME_PX
}
