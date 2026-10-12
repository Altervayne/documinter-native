import { describe, expect, it } from 'vitest'

import { columnChipText, columnKindOf, columnLayout, pairStops, snapBoundary } from './columnLayout'
import { translations } from '../i18n'
import { lengthFormat } from '../lengthUnits'
import type { ColumnChipWords, ColumnLayoutInput } from './columnLayout'
import type { TrackSize } from './model/types'

const MM = 72 / 25.4
const fr = (value: number): TrackSize => ({ kind: 'fr', value })
const mm = (value: number): TrackSize => ({ kind: 'length', length: { unit: 'mm', value } })
const auto: TrackSize = { kind: 'auto' }

function layoutOf(input: Partial<ColumnLayoutInput> & Pick<ColumnLayoutInput, 'tracks'>) {
   return columnLayout({ span: { x: 50, width: 420 }, gutterPt: 0, lines: null, isDrawn: false, side: 'left', ...input })
}

function wordsOf(language: 'en' | 'fr'): ColumnChipWords {
   const t = translations[language]
   return {
      share: t.typstColumnKindShare, percent: t.typstColumnKindPercent, auto: t.typstColumnKindAuto, fixed: t.typstColumnKindFixed,
      chip: t.typstColumnChip, lengthFormat: lengthFormat('mm', t),
   }
}

// The invoice's items table: #, Description, Qty, Unit price, Amount, with the lines a stroked table draws.
const ITEMS = [auto, fr(1), auto, auto, auto]
const ITEM_LINES = [51.02, 72.10, 403.15, 432.86, 488.67, 544.25]

describe('columnLayout: which boundaries the page resolves', () => {
   it('puts a grid of shares exactly where Typst does, the divider in the middle of the gutter', () => {
      const layout = layoutOf({ tracks: [fr(1.2), fr(1)], gutterPt: 20 })
      expect(layout.widthsPt[0]).toBeCloseTo(400 * 1.2 / 2.2, 6)
      expect(layout.boundaries).toHaveLength(1)
      expect(layout.boundaries[0].resolved).toBe(true)
      expect(layout.boundaries[0].x).toBeCloseTo(50 + 400 * 1.2 / 2.2 + 10, 6)
   })

   it('resolves every boundary of a table from the lines it draws', () => {
      const layout = layoutOf({ tracks: ITEMS, span: { x: 51.02, width: 493.23 }, lines: ITEM_LINES, isDrawn: true })
      expect(layout.boundaries.map(boundary => [boundary.x, boundary.resolved])).toEqual(ITEM_LINES.slice(1, -1).map(x => [x, true]))
      expect(layout.widthsPt[1]).toBeCloseTo(403.15 - 72.10, 6)
   })

   it('leaves the boundaries next to an auto column unresolved when the table draws no lines', () => {
      const layout = layoutOf({ tracks: ITEMS, span: { x: 51.02, width: 493.23 } })
      expect(layout.boundaries.map(boundary => boundary.resolved)).toEqual([false, false, false, false])
      expect(layout.widthsPt).toEqual([null, null, null, null, null])
   })

   it('resolves a boundary whose side is all fixed, next to a lone share', () => {
      const layout = layoutOf({ tracks: [mm(30), fr(1), auto] })
      expect(layout.boundaries.map(boundary => boundary.resolved)).toEqual([true, false])
      expect(layout.boundaries[0].x).toBeCloseTo(50 + 30 * MM, 6)
   })

   it('keeps an auto column at the width the page drew it while the page trails a change to the others', () => {
      // The # column was just dragged to 25 mm; the lines are still those of the table before.
      const tracks = [mm(25), fr(1), auto, auto, auto]
      const layout = layoutOf({ tracks, span: { x: 51.02, width: 493.23 }, lines: ITEM_LINES, isDrawn: false })
      expect(layout.boundaries.every(boundary => boundary.resolved)).toBe(true)
      expect(layout.boundaries[0].x).toBeCloseTo(51.02 + 25 * MM, 6)
      expect(layout.boundaries[1].x).toBeCloseTo(403.15, 6)
      expect(layout.widthsPt[2]).toBeCloseTo(432.86 - 403.15, 6)
   })

   it('places a table narrower than its span at its alignment', () => {
      const layout = layoutOf({ tracks: [mm(20), mm(30)], span: { x: 0, width: 400 }, side: 'right' })
      expect(layout.boundaries[0].x).toBeCloseTo(400 - 50 * MM + 20 * MM, 6)
      expect(layoutOf({ tracks: [mm(20), mm(30)], span: { x: 0, width: 400 }, side: 'center' }).boundaries[0].x).toBeCloseTo((400 - 50 * MM) / 2 + 20 * MM, 6)
   })

   it('ignores lines that do not give one edge per column', () => {
      const layout = layoutOf({ tracks: ITEMS, span: { x: 51.02, width: 493.23 }, lines: [51.02, 544.25], isDrawn: true })
      expect(layout.boundaries.some(boundary => boundary.resolved)).toBe(false)
   })
})

describe('snapping a dragged boundary', () => {
   it('offers a third, a half and two thirds of the pair, past the gutter', () => {
      expect(pairStops(100, 90, 90, 20)).toEqual([170, 200, 230])
   })

   it('catches the nearest stop within the threshold, and nothing when free', () => {
      expect(snapBoundary(203, [170, 200, 230], 5, false)).toEqual({ x: 200, snapped: true })
      expect(snapBoundary(210, [170, 200, 230], 5, false)).toEqual({ x: 210, snapped: false })
      expect(snapBoundary(203, [170, 200, 230], 5, true)).toEqual({ x: 203, snapped: false })
   })
})

describe('column chips and kinds', () => {
   it('reads a column as its kind and width, in both languages', () => {
      expect(columnChipText(fr(1.2), 86.4 * MM, wordsOf('en'))).toBe('1.2fr, 86.4 mm')
      expect(columnChipText(fr(1.2), 86.4 * MM, wordsOf('fr'))).toBe('1,2 fr, 86,4 mm')
      expect(columnChipText(auto, 15 * MM, wordsOf('en'))).toBe('auto, 15 mm')
      expect(columnChipText(mm(30), 30 * MM, wordsOf('fr'))).toBe('fixe, 30 mm')
      expect(columnChipText(fr(1), null, wordsOf('en'))).toBe('1fr')
   })

   it('counts a percentage as fixed', () => {
      expect([auto, fr(1), mm(3), { kind: 'percent', value: 40 } as TrackSize].map(columnKindOf)).toEqual(['auto', 'share', 'fixed', 'fixed'])
   })
})
