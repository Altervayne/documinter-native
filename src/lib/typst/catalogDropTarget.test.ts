import { describe, it, expect } from 'vitest'

import { cardEntersBands, cardEntersBodies, gridCellBoxes, loneEmptyParagraph, resolveCatalogDrop, type DropBody } from './catalogDropTarget'
import type { InsertionGap, NodeBox } from './insertionGap'
import type { FlowNode, GridCell, GridNode } from './model/types'

function paragraph(id: string, text: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: text === '' ? [] : [{ text }] }
}

function cell(id: string): GridCell {
   return { id, body: [paragraph(`${id}-text`, 'x')] }
}

function box(top: number, bottom: number, left = 0, right = 1000): NodeBox {
   return { page: 0, top, bottom, left, right }
}

const FLOW_GAP: InsertionGap = { index: 3, page: 0, y: 700, left: 100, right: 500 }

function body(overrides: Partial<DropBody>): DropBody {
   return {
      parent:     { kind: 'cell', gridId: 'grid', cellId: 'cell' },
      page:       0,
      box:        { left: 100, top: 100, right: 300, bottom: 200 },
      children:   [{ index: 0, boxes: [box(110, 130, 100, 300)] }, { index: 1, boxes: [box(150, 190, 100, 300)] }],
      listLength: 2,
      replaces:   null,
      ...overrides,
   }
}

describe('which cards enter a body', () => {
   it('keeps page breaks and placed items in the flow', () => {
      expect(cardEntersBodies('paragraph')).toBe(true)
      expect(cardEntersBodies('image')).toBe(true)
      expect(cardEntersBodies('page-break')).toBe(false)
      expect(cardEntersBodies('placed')).toBe(false)
   })

   it('lets a page number into a cell or a body of a template, and every card but a break or a placed item into a band', () => {
      expect(cardEntersBodies('page-number')).toBe(true)
      expect(cardEntersBands('page-number')).toBe(true)
      expect(cardEntersBands('paragraph')).toBe(true)
      expect(cardEntersBands('placed')).toBe(false)
      expect(cardEntersBands('page-break')).toBe(false)
   })

   it('replaces only a lone empty paragraph', () => {
      expect(loneEmptyParagraph([paragraph('empty', '')])).toBe('empty')
      expect(loneEmptyParagraph([paragraph('text', 'Bonjour')])).toBeNull()
      expect(loneEmptyParagraph([paragraph('first', ''), paragraph('second', '')])).toBeNull()
      expect(loneEmptyParagraph([{ kind: 'block', id: 'heading', type: 'h2', richText: [] }])).toBeNull()
      expect(loneEmptyParagraph([])).toBeNull()
   })
})

describe('the boxes of the cells of a grid on the page', () => {
   const gridBox = { left: 100, top: 0, right: 500, bottom: 100 }

   it('splits the width across the tracks and the gutters', () => {
      const grid: GridNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], columnGap: { unit: 'pt', value: 10 }, cells: [cell('left'), cell('right')] }
      const cells = gridCellBoxes(grid, gridBox, 2, () => [box(10, 40)])
      expect(cells.map(entry => [entry.cell.id, entry.box])).toEqual([
         ['left', { left: 100, right: 290, top: 0, bottom: 100 }],
         ['right', { left: 310, right: 500, top: 0, bottom: 100 }],
      ])
   })

   it('meets rows halfway between their contents and leaves out a row drawn on another page', () => {
      const grid: GridNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [cell('a'), cell('b'), cell('c'), cell('d'), cell('e'), cell('f')] }
      const content: Record<string, NodeBox[]> = { a: [box(10, 40)], b: [box(10, 30)], c: [box(60, 90)], d: [] }
      const cells = gridCellBoxes(grid, gridBox, 2, entry => content[entry.id] ?? [])
      expect(cells.map(entry => [entry.cell.id, entry.box.top, entry.box.bottom])).toEqual([
         ['a', 0, 50], ['b', 0, 50], ['c', 50, 100], ['d', 50, 100],
      ])
   })

   it('lets a spanning cell cover its tracks', () => {
      const grid: GridNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ ...cell('wide'), colSpan: 2 }] }
      expect(gridCellBoxes(grid, gridBox, 2, () => [box(10, 40)])[0].box).toMatchObject({ left: 100, right: 500 })
   })
})

describe('where a card dropped on the page lands', () => {
   it('lands in the flow away from any body', () => {
      expect(resolveCatalogDrop('paragraph', 600, 700, FLOW_GAP, [body({})])).toEqual({ kind: 'flow', gap: FLOW_GAP })
      expect(resolveCatalogDrop('paragraph', 600, 700, null, [body({})])).toBeNull()
   })

   it('lands in a body at the gap nearest the pointer, the line spanning the body only', () => {
      const target = resolveCatalogDrop('paragraph', 200, 145, FLOW_GAP, [body({})])
      expect(target).toMatchObject({ kind: 'body', index: 1, line: { index: 1, y: 140, left: 100, right: 300 } })
      expect(resolveCatalogDrop('paragraph', 200, 198, FLOW_GAP, [body({})])).toMatchObject({ index: 2 })
   })

   it('takes the innermost body under the pointer', () => {
      const frame = body({ parent: { kind: 'body', nodeId: 'placed' }, box: { left: 0, top: 0, right: 600, bottom: 600 } })
      const inner = body({})
      const target = resolveCatalogDrop('paragraph', 200, 150, FLOW_GAP, [frame, inner])
      expect(target?.kind === 'body' ? target.body : null).toBe(inner)
   })

   it('fills a body holding only an empty paragraph, or nothing', () => {
      expect(resolveCatalogDrop('image', 200, 150, FLOW_GAP, [body({ replaces: 'empty', listLength: 1 })])).toMatchObject({ kind: 'body', index: 0, line: null })
      expect(resolveCatalogDrop('image', 200, 150, FLOW_GAP, [body({ children: [], listLength: 0 })])).toMatchObject({ kind: 'body', index: 0, line: null })
   })

   it('keeps a page break and a placed item card in the flow over a body', () => {
      expect(resolveCatalogDrop('page-break', 200, 150, FLOW_GAP, [body({})])).toEqual({ kind: 'flow', gap: FLOW_GAP })
      expect(resolveCatalogDrop('placed', 200, 150, FLOW_GAP, [body({})])).toEqual({ kind: 'flow', gap: FLOW_GAP })
   })
})
