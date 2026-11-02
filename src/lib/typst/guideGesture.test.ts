import { describe, expect, it } from 'vitest'

import { CSS_PX_PER_PT } from './canvasZoom'
import { PT_PER_MM } from './pageContentArea'
import {
   GUIDE_SNAP_PX, guideDropAt, guideNudgeDirection, guideNudgeStepMm, guidePlaceAt, guideSnapLines, nudgedGuideMm, rulerPressGuide, type GuidePageBox,
} from './guideGesture'
import type { ClickRegion } from './compilePreview'
import type { PageGuide } from './model/types'

// Two A4 pages of the template "letterhead" (margins top 42, right 20, bottom 24, left 20 mm) drawn at 100%, the
// second 32 px under the first, and a third page of another template.

const A4 = { widthPt: 595.2756, heightPt: 841.8898 }
const PX_PER_PT = CSS_PX_PER_PT
const WIDTH_PX = A4.widthPt * PX_PER_PT
const HEIGHT_PX = A4.heightPt * PX_PER_PT

function pageBox(index: number, masterId = 'letterhead'): GuidePageBox {
   return { index, masterId, left: 100, top: 50 + index * (HEIGHT_PX + 32), width: WIDTH_PX, height: HEIGHT_PX, ...A4 }
}

const PAGES = [pageBox(0), pageBox(1), pageBox(2, 'cover')]

// The text area between the margins, in points.
const BODY = { x: 20 * PT_PER_MM, y: 42 * PT_PER_MM, width: A4.widthPt - 40 * PT_PER_MM, height: A4.heightPt - 66 * PT_PER_MM }

const GUIDES: PageGuide[] = [
   { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } },
   { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 162 } },
]

const REGIONS: ClickRegion[] = [
   { id: 'table', page: 0, x: 60, y: 300, width: 400, height: 100, columnLines: [180, 300], rowLines: [330] },
]

function mmToClientX(mm: number, page = PAGES[0]): number {
   return page.left + mm * PT_PER_MM * PX_PER_PT
}

function mmToClientY(mm: number, page = PAGES[0]): number {
   return page.top + mm * PT_PER_MM * PX_PER_PT
}

describe('where a dragged guide is', () => {
   it('puts a horizontal guide on the page whose height the pointer is over, measured from its top', () => {
      const place = guidePlaceAt('horizontal', PAGES, 10, mmToClientY(186, PAGES[1]), false, null)
      expect(place.kind).toBe('page')
      if (place.kind !== 'page') return
      expect(place.page.index).toBe(1)
      expect(place.rawPt / PT_PER_MM).toBeCloseTo(186, 6)
   })

   it('puts a vertical guide on the page across whose width the pointer is, from its left edge', () => {
      const place = guidePlaceAt('vertical', PAGES, mmToClientX(108), mmToClientY(40, PAGES[1]), false, null)
      expect(place.kind === 'page' && place.page.index).toBe(1)
      if (place.kind === 'page') expect(place.rawPt / PT_PER_MM).toBeCloseTo(108, 6)
   })

   it('is off the paper over a ruler, beside the paper and in the gap between two pages', () => {
      expect(guidePlaceAt('horizontal', PAGES, 300, mmToClientY(100), true, null).kind).toBe('off')
      expect(guidePlaceAt('vertical', PAGES, PAGES[0].left - 5, mmToClientY(100), false, null).kind).toBe('off')
      expect(guidePlaceAt('horizontal', PAGES, 300, PAGES[0].top + HEIGHT_PX + 16, false, null).kind).toBe('off')
   })

   it('keeps a moved guide to the pages of its own template', () => {
      expect(guidePlaceAt('horizontal', PAGES, 300, mmToClientY(50, PAGES[2]), false, 'letterhead').kind).toBe('elsewhere')
      expect(guidePlaceAt('horizontal', PAGES, 300, mmToClientY(50, PAGES[2]), false, null).kind).toBe('page')
   })
})

describe('the lines a dragged guide snaps to', () => {
   it('are the paper edges and center, the margins, the drawn boxes and their inner lines, and the other guides', () => {
      const vertical = guideSnapLines({ axis: 'vertical', page: A4, contentArea: BODY, regions: REGIONS, guides: GUIDES, exceptId: null })
      expect(vertical).toEqual(expect.arrayContaining([0, A4.widthPt, A4.widthPt / 2, BODY.x, BODY.x + BODY.width, 60, 460, 180, 300]))
      expect(vertical.some(line => Math.abs(line - 115 * PT_PER_MM) < 1e-9)).toBe(true)
      const horizontal = guideSnapLines({ axis: 'horizontal', page: A4, contentArea: BODY, regions: REGIONS, guides: GUIDES, exceptId: null })
      expect(horizontal).toEqual(expect.arrayContaining([0, A4.heightPt, A4.heightPt / 2, BODY.y, BODY.y + BODY.height, 300, 400, 330]))
      expect(horizontal.some(line => Math.abs(line - 115 * PT_PER_MM) < 1e-9)).toBe(false)
   })

   it('leave out the guide being moved', () => {
      const lines = guideSnapLines({ axis: 'vertical', page: A4, contentArea: BODY, regions: [], guides: GUIDES, exceptId: 'totals' })
      expect(lines.some(line => Math.abs(line - 115 * PT_PER_MM) < 1e-9)).toBe(false)
   })
})

describe('where a dragged guide lands', () => {
   const lines = guideSnapLines({ axis: 'vertical', page: A4, contentArea: BODY, regions: [], guides: GUIDES, exceptId: null })
   const drop = (mm: number, options: { percent?: number; free?: boolean; snapping?: boolean; unit?: 'mm' | 'in' } = {}) => guideDropAt({
      axis:     'vertical',
      rawPt:    mm * PT_PER_MM,
      page:     A4,
      lines,
      pxPerPt:  PX_PER_PT * (options.percent ?? 100) / 100,
      unit:     options.unit ?? 'mm',
      free:     options.free ?? false,
      snapping: options.snapping ?? true,
   })

   it('snaps to a guide or a margin within 6 screen pixels', () => {
      expect(drop(116)).toEqual({ mm: expect.closeTo(115, 9), snapped: true })
      expect(drop(21.2)).toEqual({ mm: expect.closeTo(20, 9), snapped: true })
   })

   it('catches within 6 pixels at any zoom: 1.6 mm at 100%, half that at 200%', () => {
      const pixelMm = 1 / (PX_PER_PT * PT_PER_MM)
      expect(drop(115 + (GUIDE_SNAP_PX - 0.5) * pixelMm).snapped).toBe(true)
      expect(drop(115 + (GUIDE_SNAP_PX + 0.5) * pixelMm).snapped).toBe(false)
      expect(drop(115 + (GUIDE_SNAP_PX - 0.5) * pixelMm, { percent: 200 }).snapped).toBe(false)
   })

   it('lands on the ruler smallest visible tick away from every line', () => {
      expect(drop(186.9)).toEqual({ mm: expect.closeTo(186, 9), snapped: false })
      expect(drop(186.4, { percent: 200 })).toEqual({ mm: expect.closeTo(186, 9), snapped: false })
      expect(drop(60.5, { unit: 'in' })).toEqual({ mm: expect.closeTo(38 * 25.4 / 16, 9), snapped: false })
   })

   it('lands on the ticks only with the Snap toggle off', () => {
      expect(drop(116, { snapping: false })).toEqual({ mm: expect.closeTo(116, 9), snapped: false })
   })

   it('goes where Alt puts it, to the tenth of a millimetre', () => {
      expect(drop(115.84, { free: true })).toEqual({ mm: expect.closeTo(115.8, 9), snapped: false })
   })

   it('stays on the paper', () => {
      expect(drop(-12).mm).toBe(0)
      expect(drop(400).mm).toBeCloseTo(A4.widthPt / PT_PER_MM, 6)
   })
})

describe('a nudge', () => {
   it('moves a vertical guide with left and right, a horizontal one with up and down', () => {
      expect(guideNudgeDirection('ArrowLeft', 'vertical')).toBe(-1)
      expect(guideNudgeDirection('ArrowRight', 'vertical')).toBe(1)
      expect(guideNudgeDirection('ArrowUp', 'vertical')).toBeNull()
      expect(guideNudgeDirection('ArrowUp', 'horizontal')).toBe(-1)
      expect(guideNudgeDirection('ArrowDown', 'horizontal')).toBe(1)
      expect(guideNudgeDirection('ArrowLeft', 'horizontal')).toBeNull()
   })

   it('steps one tick of the ruler at the zoom, ten with Shift', () => {
      expect(guideNudgeStepMm('mm', PX_PER_PT, false)).toBeCloseTo(2, 9)
      expect(guideNudgeStepMm('mm', PX_PER_PT * 2, false)).toBeCloseTo(1, 9)
      expect(guideNudgeStepMm('mm', PX_PER_PT, true)).toBeCloseTo(20, 9)
      expect(guideNudgeStepMm('in', PX_PER_PT, false)).toBeCloseTo(25.4 / 16, 9)
   })

   it('stays on the paper and keeps the position to the thousandth', () => {
      expect(nudgedGuideMm(115, 1, 25.4 / 16, 210)).toBe(116.588)
      expect(nudgedGuideMm(1, -1, 2, 210)).toBe(0)
      expect(nudgedGuideMm(209, 1, 2, 210)).toBe(210)
   })
})

describe('the New guide of a ruler menu', () => {
   /** A page of `masterId` drawn at `percent`, its top-left corner at (`left`, `top`) on screen. */
   function zoomedPage(index: number, percent: number, left: number, top: number, masterId = 'letterhead'): GuidePageBox {
      const pxPerPt = PX_PER_PT * percent / 100
      return { index, masterId, left, top, width: A4.widthPt * pxPerPt, height: A4.heightPt * pxPerPt, ...A4 }
   }
   const atMm = (page: GuidePageBox, mm: number, along: 'x' | 'y'): number => (along === 'x' ? page.left : page.top) + mm * PT_PER_MM * page.width / page.widthPt

   it('opens a vertical guide at the x pressed on the top ruler, on the page the top ruler follows', () => {
      const pages = [zoomedPage(0, 300, 100, 50), zoomedPage(1, 300, 100, 50 + 3 * HEIGHT_PX + 32, 'cover')]
      expect(rulerPressGuide('top', pages, atMm(pages[1], 71.5, 'x'), 20, 1, 'mm')).toEqual({ masterId: 'cover', axis: 'vertical', at: { unit: 'mm', value: 71.5 } })
   })

   it('lands on the smallest tick the ruler shows at the zoom', () => {
      // 2 mm ticks at 100%, 1 mm at 200%.
      const normal = [zoomedPage(0, 100, 100, 50)]
      expect(rulerPressGuide('top', normal, atMm(normal[0], 71.5, 'x'), 20, 0, 'mm')?.at).toEqual({ unit: 'mm', value: 72 })
      const doubled = [zoomedPage(0, 200, 100, 50)]
      expect(rulerPressGuide('top', doubled, atMm(doubled[0], 71.3, 'x'), 20, 0, 'mm')?.at).toEqual({ unit: 'mm', value: 71 })
   })

   it('opens a horizontal guide at the y pressed on the left ruler, on the page under it after a scroll', () => {
      // Scrolled so the second page starts above the view.
      const pages = [zoomedPage(0, 300, 100, -4000), zoomedPage(1, 300, 100, -4000 + 3 * HEIGHT_PX + 32, 'cover')]
      expect(rulerPressGuide('left', pages, 10, atMm(pages[1], 138, 'y'), 0, 'mm')).toEqual({ masterId: 'cover', axis: 'horizontal', at: { unit: 'mm', value: 138 } })
   })

   it('opens on the paper from a point past it', () => {
      const pages = [zoomedPage(0, 100, 100, 50)]
      expect(rulerPressGuide('top', pages, 5000, 20, 0, 'mm')?.at).toEqual({ unit: 'mm', value: 210 })
   })

   it('opens from the corner on a vertical guide at 50 % of the followed page', () => {
      expect(rulerPressGuide('corner', PAGES, 0, 0, 2, 'mm')).toEqual({ masterId: 'cover', axis: 'vertical', at: { unit: 'percent', value: 50 } })
      expect(rulerPressGuide('corner', PAGES, 0, 0, null, 'mm')?.masterId).toBe('letterhead')
   })

   it('opens nothing with no page drawn', () => {
      expect(rulerPressGuide('top', [], 300, 20, null, 'mm')).toBeNull()
      expect(rulerPressGuide('corner', [], 0, 0, null, 'mm')).toBeNull()
   })
})
