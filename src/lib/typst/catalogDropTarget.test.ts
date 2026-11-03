import { describe, it, expect } from 'vitest'

import { SHAPE_CARD_KINDS } from './blockKinds'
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

   it('keeps every Shapes card out of a body and a band: a shape is a page item wherever it is held', () => {
      for (const kind of SHAPE_CARD_KINDS) {
         expect(cardEntersBodies(kind), kind).toBe(false)
         expect(cardEntersBands(kind), kind).toBe(false)
      }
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

   it('boxes the cells of an auto column where the page drew it', () => {
      const grid: GridNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'auto' }], cells: [cell('left'), cell('number')] }
      const drawn = [{ left: 100, right: 440 }, { left: 440, right: 500 }]
      expect(gridCellBoxes(grid, gridBox, 2, () => [box(10, 40)], drawn).map(entry => [entry.box.left, entry.box.right])).toEqual([[100, 440], [440, 500]])
      expect(gridCellBoxes(grid, gridBox, 2, () => [box(10, 40)]).map(entry => [entry.box.left, entry.box.right])).toEqual([[100, 300], [300, 500]])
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

   it('fills a placed item holding only an empty paragraph, or nothing', () => {
      const placed = { kind: 'body', nodeId: 'placed' } as const
      expect(resolveCatalogDrop('image', 200, 150, FLOW_GAP, [body({ parent: placed, replaces: 'empty', listLength: 1 })]))
         .toMatchObject({ kind: 'body', index: 0, line: null, replaces: 'empty' })
      expect(resolveCatalogDrop('image', 200, 150, FLOW_GAP, [body({ parent: placed, children: [], listLength: 0 })]))
         .toMatchObject({ kind: 'body', index: 0, line: null, replaces: null })
   })

   it('draws the line across a cell holding only an empty paragraph, after it, and replaces the paragraph', () => {
      const lone = body({ children: [{ index: 0, boxes: [box(110, 120, 100, 300)] }], listLength: 1, replaces: 'empty' })
      expect(resolveCatalogDrop('image', 200, 112, FLOW_GAP, [lone]))
         .toMatchObject({ kind: 'body', index: 0, replaces: 'empty', line: { index: 1, y: 125, left: 100, right: 300 } })
   })

   it('makes the block the content of a cell holding nothing, the line across the middle of the cell', () => {
      const hollow = body({ children: [], listLength: 0 })
      expect(resolveCatalogDrop('image', 200, 104, FLOW_GAP, [hollow]))
         .toMatchObject({ kind: 'body', index: 0, replaces: null, line: { index: 0, y: 150, left: 100, right: 300 } })
   })

   it('enters a body the pointer comes near, where the page draws its ring and a ghost hangs below the pointer', () => {
      const thin = body({ box: { left: 100, top: 100, right: 300, bottom: 110 } })
      expect(resolveCatalogDrop('paragraph', 97, 95, FLOW_GAP, [thin])?.kind).toBe('body')
      expect(resolveCatalogDrop('paragraph', 200, 119, FLOW_GAP, [thin])?.kind).toBe('body')
      expect(resolveCatalogDrop('paragraph', 200, 92, FLOW_GAP, [thin])?.kind).toBe('flow')
      expect(resolveCatalogDrop('paragraph', 200, 122, FLOW_GAP, [thin])?.kind).toBe('flow')
      expect(resolveCatalogDrop('paragraph', 94, 105, FLOW_GAP, [thin])?.kind).toBe('flow')
   })

   it('prefers a body the pointer is inside to one it only comes near', () => {
      const upper = body({ parent: { kind: 'cell', gridId: 'grid', cellId: 'upper' }, box: { left: 100, top: 100, right: 300, bottom: 110 } })
      const lower = body({ parent: { kind: 'cell', gridId: 'grid', cellId: 'lower' }, box: { left: 100, top: 112, right: 300, bottom: 400 } })
      const target = resolveCatalogDrop('paragraph', 200, 115, FLOW_GAP, [upper, lower])
      expect(target?.kind === 'body' ? target.body : null).toBe(lower)
   })

   it('keeps a page break and a placed item card in the flow over a body', () => {
      expect(resolveCatalogDrop('page-break', 200, 150, FLOW_GAP, [body({})])).toEqual({ kind: 'flow', gap: FLOW_GAP })
      expect(resolveCatalogDrop('placed', 200, 150, FLOW_GAP, [body({})])).toEqual({ kind: 'flow', gap: FLOW_GAP })
   })
})

describe('a card dropped on the copies of a Repeat', () => {
   // Three copies side by side, each holding a heading and a paragraph of the template, and the Repeat's room around
   // them on the page.
   const copyLefts = [100, 260, 420]
   const copies = copyLefts.map(left => body({
      parent:     { kind: 'body', nodeId: 'cards' },
      box:        { left, top: 100, right: left + 140, bottom: 200 },
      children:   [{ index: 0, boxes: [box(105, 125, left, left + 140)] }, { index: 1, boxes: [box(135, 190, left, left + 140)] }],
      insideOnly: true,
      inTemplate: true,
   }))
   const room = body({
      parent:     { kind: 'body', nodeId: 'cards' },
      box:        { left: 100, top: 100, right: 560, bottom: 200 },
      children:   [],
      inTemplate: true,
      insideOnly: true,
      copies:     copies.map(copy => copy.box),
   })
   const bodies = [room, ...copies]

   it('lands inside a copy in the template, at the gap nearest the pointer in that copy', () => {
      const target = resolveCatalogDrop('paragraph', 480, 130, FLOW_GAP, bodies)
      expect(target?.kind === 'body' && { index: target.index, left: target.line?.left, y: target.line?.y }).toEqual({ index: 1, left: 420, y: 130 })
   })

   it('lands between copies at the end of the template, the line under the nearest copy', () => {
      const target = resolveCatalogDrop('paragraph', 255, 150, FLOW_GAP, bodies)
      expect(target?.kind === 'body' && { index: target.index, left: target.line?.left, y: target.line?.y }).toEqual({ index: 2, left: 260, y: 200 })
   })

   it('leaves a pointer just outside the copies to the flow, above the first and below the last', () => {
      expect(resolveCatalogDrop('paragraph', 300, 205, FLOW_GAP, bodies)?.kind).toBe('flow')
      expect(resolveCatalogDrop('paragraph', 300, 96, FLOW_GAP, bodies)?.kind).toBe('flow')
   })

   it('fills a fresh template, a lone empty paragraph, from a copy or from the room around them', () => {
      const fresh = [room, ...copies].map(candidate => ({ ...candidate, replaces: 'blank', listLength: 1 }))
      for (const [x, y] of [[480, 130], [250, 150]]) {
         const target = resolveCatalogDrop('heading', x, y, FLOW_GAP, fresh)
         expect(target?.kind === 'body' && [target.index, target.line, target.replaces]).toEqual([0, null, 'blank'])
      }
   })

   it('keeps a Repeat card out of a template: it lands in the flow', () => {
      expect(cardEntersBodies('repeat')).toBe(true)
      expect(resolveCatalogDrop('repeat', 480, 130, FLOW_GAP, bodies)?.kind).toBe('flow')
      expect(resolveCatalogDrop('repeat', 150, 150, FLOW_GAP, [body({})])?.kind).toBe('body')
   })
})
