import { describe, it, expect } from 'vitest'

import { insertionAfterLastInView, insertionGaps, nearestInsertionGap, pageBreakIndices, type NodeBox, type PageContentArea } from './insertionGap'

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
         { index: 0, page: 0, y: 95, left: 100, right: 500 },
         { index: 1, page: 0, y: 150, left: 100, right: 500 },
         { index: 2, page: 0, y: 225, left: 120, right: 480 },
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

   it('keeps a place on each side of a block the active sample hides', () => {
      const nodes = [
         { index: 0, boxes: [box(0, 100, 140)] },
         { index: 1, boxes: [] },
         { index: 2, boxes: [box(0, 170, 200)] },
      ]
      const gaps = insertionGaps(nodes, 3, [], 0, new Set([1]))
      expect(gaps.map(gap => [gap.index, gap.y])).toEqual([[0, 95], [1, 150], [2, 160], [3, 205]])
   })

   it('keeps a place past hidden blocks at the start and the end of the list', () => {
      const nodes = [
         { index: 0, boxes: [] },
         { index: 1, boxes: [box(0, 100, 140)] },
         { index: 2, boxes: [] },
      ]
      const gaps = insertionGaps(nodes, 3, [], 0, new Set([0, 2]))
      expect(gaps.map(gap => [gap.index, gap.y])).toEqual([[0, 85], [1, 95], [2, 145], [3, 155]])
   })

   it('draws a gap across pages at the foot of one page and the head of the next', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 900)] },
         { index: 1, boxes: [box(1, 1100, 1200)] },
      ], 2, [])
      expect(gaps.filter(gap => gap.index === 1).map(gap => [gap.page, gap.y])).toEqual([[0, 905], [1, 1095]])
   })

   it('reads a block split across pages by its last box and the next block by its first', () => {
      const gaps = insertionGaps([
         { index: 0, boxes: [box(0, 100, 900), box(1, 1100, 1300)] },
         { index: 1, boxes: [box(1, 1320, 1400)] },
      ], 2, [])
      expect(gaps.find(gap => gap.index === 1)?.y).toBe(1310)
   })

   it('lands the head of the next page after a page break and keeps the foot before it', () => {
      const nodes = [
         { index: 0, boxes: [box(0, 100, 900)] },
         { index: 1, boxes: [] },
         { index: 2, boxes: [box(1, 1100, 1200)] },
      ]
      const gaps = insertionGaps(nodes, 3, [], 0, new Set(), new Set([1]))
      expect(gaps.map(gap => [gap.index, gap.page, gap.y])).toEqual([[0, 0, 95], [1, 0, 905], [2, 1, 1095], [3, 1, 1205]])
   })

   it('offers a place on each side of a page break that starts no page', () => {
      const nodes = [
         { index: 0, boxes: [box(0, 100, 140)] },
         { index: 1, boxes: [] },
         { index: 2, boxes: [box(0, 170, 200)] },
      ]
      const gaps = insertionGaps(nodes, 3, [], 0, new Set(), new Set([1]))
      expect(gaps.map(gap => [gap.index, gap.y])).toEqual([[0, 95], [1, 150], [2, 160], [3, 205]])
   })

   it('offers the place after a trailing page break', () => {
      const nodes = [
         { index: 0, boxes: [box(0, 100, 140)] },
         { index: 1, boxes: [] },
      ]
      const gaps = insertionGaps(nodes, 2, [], 0, new Set(), new Set([1]))
      expect(gaps.map(gap => gap.index)).toEqual([0, 1, 2])
   })

   it('names a page break once when the sample also hides blocks around it', () => {
      const nodes = [
         { index: 0, boxes: [box(0, 100, 900)] },
         { index: 1, boxes: [] },
         { index: 2, boxes: [] },
         { index: 3, boxes: [box(1, 1100, 1200)] },
      ]
      const gaps = insertionGaps(nodes, 4, [], 0, new Set([1]), new Set([2]))
      expect(gaps.filter(gap => gap.page === 1).map(gap => gap.index)).toEqual([3, 4])
   })

   it('falls back to the top of the first page when nothing is drawn', () => {
      expect(insertionGaps([{ index: 0, boxes: [] }], 2, [{ top: 80, left: 60, right: 540 }]))
         .toEqual([{ index: 2, page: 0, y: 80, left: 60, right: 540 }])
      expect(insertionGaps([], 0, [])).toEqual([])
   })

   it('falls back to the top of the named page for a list drawn elsewhere', () => {
      const areas: PageContentArea[] = []
      areas[3] = { top: 400, left: 120, right: 300 }
      expect(insertionGaps([], 0, areas, 3)).toEqual([{ index: 0, page: 3, y: 400, left: 120, right: 300 }])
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

describe('page break indices', () => {
   it('lists the breaks of a flow by index', () => {
      expect([...pageBreakIndices([{ kind: 'paragraph' }, { kind: 'break' }, { kind: 'grid' }, { kind: 'break' }])]).toEqual([1, 3])
      expect(pageBreakIndices([]).size).toBe(0)
   })
})

describe('where a card click inserts with nothing selected', () => {
   const nodes = [
      { index: 0, boxes: [box(0, 100, 300)] },
      { index: 1, boxes: [box(0, 320, 900), box(1, 1100, 1200)] },
      { index: 3, boxes: [box(1, 1220, 1300)] },
      { index: 4, boxes: [box(1, 1320, 1400)] },
   ]

   it('goes after the last block whose top is in view, on the page that block ends on', () => {
      expect(insertionAfterLastInView(nodes, 50, 700)).toEqual({ index: 2, page: 1 })
      expect(insertionAfterLastInView(nodes, 1150, 1350)).toEqual({ index: 5, page: 1 })
   })

   it('goes after the block filling the view when no top is in it', () => {
      expect(insertionAfterLastInView(nodes, 400, 850)).toEqual({ index: 2, page: 1 })
   })

   it('finds nothing when every block starts below the view', () => {
      expect(insertionAfterLastInView(nodes, 0, 60)).toBeNull()
      expect(insertionAfterLastInView([], 0, 1000)).toBeNull()
   })
})
