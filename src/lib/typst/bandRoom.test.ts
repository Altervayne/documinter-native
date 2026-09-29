import { describe, it, expect } from 'vitest'

import { bandLayoutRect, overflowingBands } from './bandRoom'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import { PT_PER_MM, paperSizeOf, ptToMm } from './pageContentArea'
import type { ClickRegion } from './compilePreview'

const MASTER = testMaster({ margins: { top: 20, right: 20, bottom: 25, left: 15 } })
const A4 = paperSizeOf(MASTER)

describe('the room of a band', () => {
   it('is the margin less the 30 % Typst keeps from the text, across the text width, against the paper edge', () => {
      const header = bandLayoutRect(MASTER, 'header', A4)
      expect(header.y).toBe(0)
      expect(ptToMm(header.height)).toBe(14)
      expect(ptToMm(header.x)).toBe(15)
      expect(ptToMm(header.width)).toBe(175)
      const footer = bandLayoutRect(MASTER, 'footer', A4)
      expect(ptToMm(footer.height)).toBe(17.5)
      expect(footer.y + footer.height).toBeCloseTo(A4.heightPt)
   })

   it('reads the paper and its orientation off the template', () => {
      expect(ptToMm(paperSizeOf(testMaster()).widthPt)).toBe(210)
      expect(ptToMm(paperSizeOf(testMaster({ landscape: true })).widthPt)).toBe(297)
      expect(ptToMm(paperSizeOf(testMaster({ paper: 'us-letter' })).heightPt)).toBe(279.4)
      expect(ptToMm(paperSizeOf(testMaster({ paper: 'a5' })).widthPt)).toBe(148)
   })
})

describe('the bands running past the paper', () => {
   const document = flowDocument([leaf('body', 'p')], {
      masters: [testMaster({
         header:    [leaf('title', 'p')],
         footer:    [{ kind: 'grid', id: 'row', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [] }] }],
         following: { header: [leaf('running', 'p')] },
      })],
   })
   const region = (id: string, y: number, height: number): ClickRegion => ({ id, page: 0, x: 57, y, width: 100, height })

   it('are those holding a box above the top edge (header) or below the bottom edge (footer), at any depth', () => {
      expect(overflowingBands(document, [region('title', -12, 40)], A4)).toEqual(['header'])
      expect(overflowingBands(document, [region('running', -3, 40)], A4)).toEqual(['header'])
      expect(overflowingBands(document, [region('cell', A4.heightPt - 10, 30)], A4)).toEqual(['footer'])
      expect(overflowingBands(document, [region('title', -12, 40), region('row', A4.heightPt - 10, 30)], A4)).toEqual(['header', 'footer'])
   })

   it('leave out a band that keeps to the paper, and the flow', () => {
      expect(overflowingBands(document, [region('title', 0, 39.6), region('cell', A4.heightPt - 14 * PT_PER_MM, 14 * PT_PER_MM)], A4)).toEqual([])
      expect(overflowingBands(document, [region('body', -20, 900)], A4)).toEqual([])
   })
})
