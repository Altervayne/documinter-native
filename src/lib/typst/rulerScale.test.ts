import { describe, expect, it } from 'vitest'

import { LENGTH_UNITS, MM_PER_UNIT } from '../lengthUnits'
import { CSS_PX_PER_PT, fitWidthPx } from './canvasZoom'
import { PT_PER_MM } from './pageContentArea'
import { MIN_INCH_LABEL_GAP_PX, MIN_LABEL_GAP_PX, MIN_MINOR_GAP_PX, quantize, rulerLabelText, rulerTicks, tickPlan } from './rulerScale'

// The ruler of an A4 page at a zoom: one millimetre in screen pixels.
function pxPerMmAt(percent: number): number {
   return percent / 100 * CSS_PX_PER_PT * PT_PER_MM
}

const A4_WIDTH_MM = 210
// Fit width on a pane wide enough for the 760 px cap.
const FIT_WIDTH_PX_PER_MM = fitWidthPx({ width: 1200, height: 800 }) / A4_WIDTH_MM

describe('the tick plan', () => {
   it('keeps minor ticks 5 px apart and labels 30 px apart (46 px in inches) at every zoom and unit', () => {
      for (const unit of LENGTH_UNITS) {
         for (const percent of [25, 33, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300]) {
            const pxPerMm = pxPerMmAt(percent)
            const plan = tickPlan(unit, pxPerMm)
            const pxPerUnit = MM_PER_UNIT[unit] * pxPerMm
            expect(plan.minorStep * pxPerUnit, `${unit} at ${percent}%`).toBeGreaterThanOrEqual(MIN_MINOR_GAP_PX)
            expect(plan.labelStep * pxPerUnit, `${unit} at ${percent}%`).toBeGreaterThanOrEqual(unit === 'in' ? MIN_INCH_LABEL_GAP_PX : MIN_LABEL_GAP_PX)
            // Every label falls on a minor tick.
            expect(Math.abs(plan.labelStep / plan.minorStep - Math.round(plan.labelStep / plan.minorStep))).toBeLessThan(1e-9)
         }
      }
   })

   it('ticks whole millimetres at 200% and every 2 mm at fit width', () => {
      expect(tickPlan('mm', pxPerMmAt(200)).minorStep).toBe(1)
      expect(tickPlan('mm', FIT_WIDTH_PX_PER_MM).minorStep).toBe(2)
      expect(tickPlan('mm', FIT_WIDTH_PX_PER_MM).labelStep).toBe(10)
   })

   it('picks the finest spacing that fits, in each unit', () => {
      expect(tickPlan('mm', pxPerMmAt(300))).toMatchObject({ minorStep: 0.5, labelStep: 5, halfStep: 2.5 })
      expect(tickPlan('mm', pxPerMmAt(25))).toMatchObject({ minorStep: 10, labelStep: 50, halfStep: null })
      expect(tickPlan('cm', pxPerMmAt(100))).toMatchObject({ minorStep: 0.2, labelStep: 1, halfStep: null })
      expect(tickPlan('in', pxPerMmAt(100))).toMatchObject({ minorStep: 1 / 16, labelStep: 0.5, halfStep: 0.25 })
      expect(tickPlan('in', FIT_WIDTH_PX_PER_MM)).toMatchObject({ minorStep: 1 / 16, labelStep: 1, halfStep: 0.5 })
      expect(tickPlan('pt', pxPerMmAt(100))).toMatchObject({ minorStep: 5, labelStep: 50, halfStep: 25 })
   })

   it('gives the minor step in millimetres for the unit', () => {
      expect(tickPlan('in', FIT_WIDTH_PX_PER_MM).minorMm).toBeCloseTo(25.4 / 16, 9)
      expect(tickPlan('cm', pxPerMmAt(100)).minorMm).toBeCloseTo(2, 9)
   })
})

describe('the ticks along a page edge', () => {
   it('start at the paper edge, label each labelled step and mark the half between two labels', () => {
      const ticks = rulerTicks(A4_WIDTH_MM, tickPlan('mm', pxPerMmAt(100)))
      expect(ticks[0]).toEqual({ offsetMm: 0, kind: 'label', value: 0 })
      expect(ticks).toHaveLength(106)
      expect(ticks.at(-1)).toMatchObject({ offsetMm: 210, kind: 'label', value: 210 })
      expect(ticks.slice(0, 6).map(tick => tick.kind)).toEqual(['label', 'minor', 'minor', 'minor', 'minor', 'label'])
      expect(ticks.filter(tick => tick.kind === 'label').map(tick => tick.value).slice(0, 4)).toEqual([0, 10, 20, 30])
      const zoomed = rulerTicks(A4_WIDTH_MM, tickPlan('mm', pxPerMmAt(300)))
      expect(zoomed.slice(0, 11).map(tick => tick.kind)).toEqual(['label', 'minor', 'minor', 'minor', 'minor', 'half', 'minor', 'minor', 'minor', 'minor', 'label'])
   })

   it('count in the unit: an A4 width in inches, whole inches labelled at fit width', () => {
      const ticks = rulerTicks(A4_WIDTH_MM, tickPlan('in', FIT_WIDTH_PX_PER_MM))
      expect(ticks.filter(tick => tick.kind === 'label').map(tick => tick.value)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
      expect(ticks.at(-1)?.offsetMm).toBeLessThanOrEqual(A4_WIDTH_MM)
      expect(ticks.find(tick => tick.value === 1)?.offsetMm).toBeCloseTo(25.4, 9)
   })

   it('reach the paper edge without passing it', () => {
      const ticks = rulerTicks(297, tickPlan('cm', pxPerMmAt(50)))
      expect(ticks.at(-1)?.offsetMm).toBeCloseTo(29.5 * 10, 9)
   })
})

describe('a ruler label', () => {
   it('is the number alone, in the language decimal mark', () => {
      expect(rulerLabelText(0.25, '.')).toBe('0.25')
      expect(rulerLabelText(2.5, ',')).toBe('2,5')
      expect(rulerLabelText(100, ',')).toBe('100')
      expect(rulerLabelText(0.5 + 0.1 + 0.2 - 0.3, ',')).toBe('0,5')
   })
})

describe('quantize', () => {
   it('lands a length on the smallest visible tick of the unit at the zoom', () => {
      // 100%: 2 mm, 1/16 in, 0.2 cm and 5 pt ticks; 200%: whole millimetres; 300%: half millimetres.
      expect(quantize(186.9, tickPlan('mm', pxPerMmAt(100)))).toBeCloseTo(186, 9)
      expect(quantize(187.1, tickPlan('mm', pxPerMmAt(100)))).toBeCloseTo(188, 9)
      expect(quantize(186.4, tickPlan('mm', pxPerMmAt(200)))).toBeCloseTo(186, 9)
      expect(quantize(186.3, tickPlan('mm', pxPerMmAt(300)))).toBeCloseTo(186.5, 9)
      expect(quantize(25.6, tickPlan('in', pxPerMmAt(100)))).toBeCloseTo(25.4, 9)
      expect(quantize(26.5, tickPlan('in', pxPerMmAt(100)))).toBeCloseTo(25.4 + 25.4 / 16, 9)
      expect(quantize(10.9, tickPlan('cm', pxPerMmAt(100)))).toBeCloseTo(10, 9)
      // 10 mm is 28.3 pt: the nearest 5 pt tick is 30 pt.
      expect(quantize(10, tickPlan('pt', pxPerMmAt(100)))).toBeCloseTo(30 * 25.4 / 72, 9)
   })

   it('keeps a length already on a tick where it is', () => {
      const plan = tickPlan('mm', pxPerMmAt(100))
      expect(quantize(20, plan)).toBe(20)
      expect(quantize(0, plan)).toBe(0)
   })
})
