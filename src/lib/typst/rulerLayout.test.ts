import { describe, expect, it } from 'vitest'

import type { ClickRegion } from './compilePreview'
import type { PageMaster } from './model/types'
import { CSS_PX_PER_PT } from './canvasZoom'
import { ptToMm } from './pageContentArea'
import {
   pageAtContentY, pageColumnBoxes, pagesNearView, ruledGridStyle, ruledScrollCellStyle, rulerBodiesOf, rulerPagesOf, rulerPosition, rulerSelectionOf,
   rulerTransforms, samePages, sameTopRuler, type MeasuredPage, type RulerPage,
} from './rulerLayout'

const A4 = { widthPt: 595.28, heightPt: 841.89 }

// The scene's invoice template: margins top 42, right 20, bottom 24, left 20 mm.
const LETTERHEAD: PageMaster = {
   id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 42, right: 20, bottom: 24, left: 20 }, items: [],
}

// The canvas lays pages in a column, 32 px of padding above the first and a 32 px gap between them.
const PADDING_PX = 32
const GAP_PX = 32

/** `count` A4 pages at `percent`, as the DOM reports them with the scroll area at `origin` scrolled by `scroll`. */
function measuredPages(count: number, percent: number, origin: { left: number; top: number }, scroll: { left: number; top: number }, leftInContent: number): MeasuredPage[] {
   const width = A4.widthPt * CSS_PX_PER_PT * percent / 100
   const height = A4.heightPt * CSS_PX_PER_PT * percent / 100
   return Array.from({ length: count }, (_unused, index) => ({
      index,
      box:      { left: origin.left + leftInContent - scroll.left, top: origin.top + PADDING_PX + index * (height + GAP_PX) - scroll.top, width, height },
      widthPt:  A4.widthPt,
      heightPt: A4.heightPt,
   }))
}

describe('the pages as the rulers draw them', () => {
   it('are placed in the scroll content, whatever the scroll, so a scroll moves only the transform', () => {
      const origin = { left: 300, top: 120 }
      for (const scroll of [{ left: 0, top: 0 }, { left: 140, top: 2600 }]) {
         const pages = rulerPagesOf(measuredPages(3, 200, origin, scroll, 24), origin, scroll)
         expect(pages.map(page => Math.round(page.top))).toEqual([32, 32 + 2245 + 32, 32 + 2 * (2245 + 32)])
         expect(pages[0].left).toBeCloseTo(24, 6)
         expect(pages[0].pxPerPt).toBeCloseTo(2 * CSS_PX_PER_PT, 9)
         expect(pages[0].widthMm).toBeCloseTo(210, 1)
         expect(pages[0].heightMm).toBeCloseTo(297, 1)
      }
   })

   it('map a length on the paper to the ruler at several zooms and scrolls', () => {
      const origin = { left: 0, top: 0 }
      for (const percent of [50, 100, 200, 300]) {
         for (const scroll of [{ left: 0, top: 0 }, { left: 90, top: 1500 }]) {
            const [page] = rulerPagesOf(measuredPages(1, percent, origin, scroll, 24), origin, scroll)
            const pxPerMm = percent / 100 * CSS_PX_PER_PT * 72 / 25.4
            // 115 mm from the paper's left edge, on the top ruler.
            expect(rulerPosition(page.left, 115, page.pxPerPt, scroll.left)).toBeCloseTo(24 + 115 * pxPerMm - scroll.left, 6)
            // 130 mm from the paper's top edge, on the left ruler.
            expect(rulerPosition(page.top, 130, page.pxPerPt, scroll.top)).toBeCloseTo(32 + 130 * pxPerMm - scroll.top, 6)
         }
      }
   })

   it('scroll by one transform each: the top ruler sideways, the left one up and down', () => {
      expect(rulerTransforms({ left: 140, top: 2600 })).toEqual({ top: 'translate(-140 0)', left: 'translate(0 -2600)' })
   })

   it('leave out a page with no width yet, and come in page order', () => {
      const origin = { left: 0, top: 0 }
      const measured = measuredPages(2, 100, origin, { left: 0, top: 0 }, 0).reverse()
      measured.push({ index: 2, box: { left: 0, top: 0, width: 0, height: 0 }, widthPt: A4.widthPt, heightPt: A4.heightPt })
      expect(rulerPagesOf(measured, origin, { left: 0, top: 0 }).map(page => page.index)).toEqual([0, 1])
   })

   it('are the same measurement within a hundredth of a pixel', () => {
      const origin = { left: 0, top: 0 }
      const pages = rulerPagesOf(measuredPages(2, 100, origin, { left: 0, top: 0 }, 0), origin, { left: 0, top: 0 })
      expect(samePages(pages, pages.map(page => ({ ...page, top: page.top + 0.001 })))).toBe(true)
      expect(samePages(pages, pages.map(page => ({ ...page, top: page.top + 1 })))).toBe(false)
      expect(samePages(pages, pages.slice(1))).toBe(false)
   })
})

describe('the page column placed from the page sizes', () => {
   const A5 = { widthPt: 419.53, heightPt: 595.28 }

   it('stacks every page one measured gap apart, as the DOM would report them', () => {
      const measured = measuredPages(4, 100, { left: 0, top: 0 }, { left: 0, top: 0 }, 40)
      const placed = pageColumnBoxes([A4, A4, A4, A4], measured[0].box, measured[1].box, null)
      placed.forEach((page, index) => {
         expect(page.box.top).toBeCloseTo(measured[index].box.top, 6)
         expect(page.box.left).toBeCloseTo(measured[index].box.left, 6)
         expect(page.box.height).toBeCloseTo(measured[index].box.height, 6)
      })
   })

   it('keeps every page as wide as the first at fit width, and each page at the first\'s scale at a zoom', () => {
      const first = { left: 100, top: 32, width: 760, height: 760 * A4.heightPt / A4.widthPt }
      const second = { left: 100, top: first.top + first.height + GAP_PX, width: 760, height: 0 }
      const fit = pageColumnBoxes([A4, A4, A5], first, second, { left: 100, top: 0, width: 760, height: 0 })
      expect(fit[2].box.width).toBe(760)
      expect(fit[2].box.height).toBeCloseTo(760 * A5.heightPt / A5.widthPt, 6)
      const zoomed = pageColumnBoxes([A4, A4, A5], first, second, { left: 0, top: 0, width: 760 * A5.widthPt / A4.widthPt, height: 0 })
      expect(zoomed[2].box.width).toBeCloseTo(760 * A5.widthPt / A4.widthPt, 6)
      // Centered on the first page's middle.
      expect(zoomed[2].box.left + zoomed[2].box.width / 2).toBeCloseTo(first.left + first.width / 2, 6)
      expect(zoomed[2].box.top).toBeCloseTo(first.top + 2 * (first.height + GAP_PX), 6)
   })
})

describe('the left ruler', () => {
   const origin = { left: 0, top: 0 }
   const pages = rulerPagesOf(measuredPages(10, 50, origin, { left: 0, top: 0 }, 0), origin, { left: 0, top: 0 })
   const pageHeight = pages[0].height

   it('draws the pages near the view only: in view, and within one view above and below', () => {
      // A page 561 px tall and 32 px apart: the view holds pages 6 and 7, one view above reaches page 4, one below page 8.
      expect(pagesNearView(pages, 0, 800)).toEqual([0, 1, 2])
      expect(pagesNearView(pages, pages[6].top, 800)).toEqual([4, 5, 6, 7, 8])
      expect(Math.round(pageHeight)).toBe(561)
   })

   it('finds the page at a height, or the nearest across a gap', () => {
      expect(pageAtContentY(pages, pages[1].top + 10)).toBe(1)
      expect(pageAtContentY(pages, pages[1].top + pageHeight + 4)).toBe(1)
      expect(pageAtContentY(pages, pages[2].top - 4)).toBe(2)
      expect(pageAtContentY(pages, -50)).toBe(0)
      expect(pageAtContentY([], 0)).toBeNull()
   })
})

describe('the top ruler', () => {
   const page: RulerPage = { index: 0, left: 24, top: 32, width: 760, height: 1075, pxPerPt: 760 / A4.widthPt, widthMm: 210, heightMm: 297 }
   const body = rulerBodiesOf([A4], [LETTERHEAD])[0]

   it('stays on its page while the next one is drawn alike', () => {
      expect(sameTopRuler(page, { ...page, index: 1, top: 1200 }, body, body)).toBe(true)
   })

   it('follows a page drawn differently across: another paper, or other side margins', () => {
      expect(sameTopRuler(page, { ...page, index: 1, width: 900, left: -46 }, body, body)).toBe(false)
      expect(sameTopRuler(page, page, body, { ...body, x: body.x + 10 })).toBe(false)
   })
})

describe('the margins on the rulers', () => {
   it('shade around the text area of each page template', () => {
      const [first, second] = rulerBodiesOf([A4, A4], [LETTERHEAD, LETTERHEAD])
      expect([ptToMm(first.x), ptToMm(first.y), ptToMm(first.x + first.width), ptToMm(first.y + first.height)]).toEqual([20, 42, 190, 273])
      expect(ptToMm(second.y)).toBe(42)
   })

   it('start page one where its template starts the text, and follow its edge while it is dragged', () => {
      const master = { ...LETTERHEAD, firstContentTop: { unit: 'mm' as const, value: 80 } }
      const [first, second] = rulerBodiesOf([A4, A4], [master, master])
      expect(ptToMm(first.y)).toBe(80)
      expect(ptToMm(second.y)).toBe(42)
      const dragged = rulerBodiesOf([A4, A4], [master, master], 95)
      expect(ptToMm(dragged[0].y)).toBe(95)
      expect(ptToMm(dragged[0].y + dragged[0].height)).toBe(273)
      expect(ptToMm(dragged[1].y)).toBe(42)
   })

   it('read each page from its own template, and the first template past the last one known', () => {
      const wide = { ...LETTERHEAD, id: 'wide', margins: { top: 10, right: 10, bottom: 10, left: 10 } }
      const bodies = rulerBodiesOf([A4, A4, A4], [LETTERHEAD, wide])
      expect(bodies.map(rect => ptToMm(rect.x))).toEqual([20, 10, 20])
   })
})

describe('the selection on the rulers', () => {
   function region(id: string, page: number, x: number, y: number): ClickRegion {
      return { id, page, x, y, width: 100, height: 40 }
   }
   const regions = [region('total', 0, 300, 400), region('header', 0, 50, 20), region('header', 1, 50, 20)]

   it('is the box of the selected node on each page that draws it', () => {
      const selection = rulerSelectionOf({ selectedId: 'header', selectedPage: null, regions, movingFrames: new Map() })
      expect(selection.boxes).toEqual([
         { page: 0, rect: { x: 50, y: 20, width: 100, height: 40 } },
         { page: 1, rect: { x: 50, y: 20, width: 100, height: 40 } },
      ])
      expect(selection.topPage).toBe(0)
   })

   it('shows on the top ruler the box of the page it was clicked on', () => {
      expect(rulerSelectionOf({ selectedId: 'header', selectedPage: 1, regions, movingFrames: new Map() }).topPage).toBe(1)
      expect(rulerSelectionOf({ selectedId: 'total', selectedPage: 1, regions, movingFrames: new Map() }).topPage).toBe(0)
   })

   it('follows a placed item while it moves, turned frames by their bounds', () => {
      const moving = new Map([[1, { centerX: 200, centerY: 300, width: 100, height: 40, rotation: 90 }]])
      const selection = rulerSelectionOf({ selectedId: 'total', selectedPage: 0, regions, movingFrames: moving })
      expect(selection.topPage).toBe(1)
      expect(selection.boxes).toHaveLength(1)
      expect(selection.boxes[0].rect.x).toBeCloseTo(180, 9)
      expect(selection.boxes[0].rect.y).toBeCloseTo(250, 9)
      expect(selection.boxes[0].rect.width).toBeCloseTo(40, 9)
      expect(selection.boxes[0].rect.height).toBeCloseTo(100, 9)
   })

   it('is nothing with nothing selected, or a node the page does not draw', () => {
      expect(rulerSelectionOf({ selectedId: null, selectedPage: null, regions, movingFrames: new Map() })).toEqual({ boxes: [], topPage: null })
      expect(rulerSelectionOf({ selectedId: 'gone', selectedPage: 0, regions, movingFrames: new Map() })).toEqual({ boxes: [], topPage: null })
   })
})

describe('the canvas grid', () => {
   it('puts the scroll area alone in one cell with the rulers off, as the canvas was', () => {
      expect(ruledGridStyle(false)).toEqual({ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' })
      expect(ruledScrollCellStyle(false)).toEqual({ gridRow: 1, gridColumn: 1 })
   })

   it('gives the rulers a 20 px row and column with them on', () => {
      expect(ruledGridStyle(true)).toEqual({ display: 'grid', gridTemplateColumns: '20px minmax(0, 1fr)', gridTemplateRows: '20px minmax(0, 1fr)' })
      expect(ruledScrollCellStyle(true)).toEqual({ gridRow: 2, gridColumn: 2 })
   })
})
