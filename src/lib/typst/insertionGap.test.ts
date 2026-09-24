import { describe, it, expect } from 'vitest'

import { insertionGaps, nearestInsertionGap, type NodeBox } from './insertionGap'

function box(page: number, top: number, bottom: number, left = 100, right = 500): NodeBox {
   return { page, top, bottom, left, right }
}

describe('insertion gaps from node boxes', () => {
   it('puts a gap above the first block, halfway between neighbours and below the last', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 140)] },
         { index: 1, boxes: [box(0, 160, 220, 120, 480)] },
      ], 2, [])
      expect(gaps).toEqual([
         { index: 0, y: 95, left: 100, right: 500 },
         { index: 1, y: 150, left: 100, right: 500 },
         { index: 2, y: 225, left: 120, right: 480 },
      ])
   })

   it('lands after the block above, past a block that prints nothing', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 140)] },
         { index: 1, boxes: [] },
         { index: 2, boxes: [box(0, 160, 200)] },
      ], 3, [])
      expect(gaps.map(gap => gap.index)).toEqual([0, 1, 3])
   })

   it('draws a gap across pages at the foot of one page and the head of the next', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 900)] },
         { index: 1, boxes: [box(1, 1100, 1200)] },
      ], 2, [])
      expect(gaps.filter(gap => gap.index === 1).map(gap => gap.y)).toEqual([905, 1095])
   })

   it('reads a block split across pages by its last box and the next block by its first', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 900), box(1, 1100, 1300)] },
         { index: 1, boxes: [box(1, 1320, 1400)] },
      ], 2, [])
      expect(gaps.find(gap => gap.index === 1)?.y).toBe(1310)
   })

   it('falls back to the top of the first page when nothing is drawn', () => {
      expect(insertionGaps([{ index: 0, boxes: [] }], 2, [{ top: 80, left: 60, right: 540 }]))
         .toEqual([{ index: 2, y: 80, left: 60, right: 540 }])
      expect(insertionGaps([], 0, [])).toEqual([])
   })

   it('spans the line across the content area of the page it sits on', () => {
      const pages = [{ top: 80, left: 60, right: 540 }, { top: 1080, left: 64, right: 536 }]
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 900, 200, 400)] },
         { index: 1, boxes: [box(1, 1100, 1200, 200, 400)] },
      ], 2, pages)
      expect(gaps.map(gap => [gap.left, gap.right])).toEqual([[60, 540], [60, 540], [64, 536], [64, 536]])
   })

   it('snaps to the gap nearest the pointer', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 140)] },
         { index: 1, boxes: [box(0, 160, 220)] },
      ], 2, [])
      expect(nearestInsertionGap(gaps, 130)?.index).toBe(1)
      expect(nearestInsertionGap(gaps, 20)?.index).toBe(0)
      expect(nearestInsertionGap(gaps, 900)?.index).toBe(2)
      expect(nearestInsertionGap([], 100)).toBeNull()
   })
})
