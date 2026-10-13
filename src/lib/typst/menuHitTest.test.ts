import { describe, expect, it } from 'vitest'

import { fieldUnder, isDrawnFresh, subTargetsAt, tableCellUnder } from './menuHitTest'
import { setColumnAlign } from './model/bindingOperations'
import { buildPressFixture, buildRepeatFixture } from './model/fixtures'
import { updateNodeById } from './model/treeUpdate'
import { tableShapeKey } from './model/tableShape'
import type { AtomBox } from './atomBoxes'
import type { ClickRegion } from './compilePreview'
import type { DrawnBoxes } from './menuHitTest'
import type { BlockNode, TypstDocument } from './model/types'

// What the pointer is on inside a node, read from the boxes of the last good compile of the press fixture: its items
// table drawn over two pages (a header repeated on each, the items row printed once per item, then the Total row),
// its bill-to paragraph with a printed client name, and a stand table inside a Repeat printed twice on one page. All
// in page points: the canvas converts the pointer through the page's zoom and scroll before asking (the dom test
// covers that).

const COLUMNS = [50, 70, 300, 350]

const TABLE_REGIONS: ClickRegion[] = [
   { id: 'items-table', page: 0, x: 49.5, y: 99.5, width: 301, height: 81, columnLines: COLUMNS, rowLines: [100, 120, 140, 160, 180] },
   { id: 'items-table', page: 1, x: 49.5, y: 59.5, width: 301, height: 61, columnLines: COLUMNS, rowLines: [60, 80, 100, 120] },
]

function atom(nodeId: string, field: AtomBox['field'], offset: number, page: number, x: number, y: number, width: number): AtomBox {
   return { nodeId, field, offset, page, x, y, width, height: 10 }
}

const description = { kind: 'cell', row: 0, column: 1, header: false } as const

const ATOM_BOXES: AtomBox[] = [
   atom('items-table', description, 0, 0, 75, 125, 100),
   atom('items-table', description, 0, 0, 75, 145, 100),
   atom('items-table', description, 0, 0, 75, 165, 100),
   atom('items-table', description, 0, 1, 75, 85, 100),
   atom('items-table', { kind: 'cell', row: 1, column: 2, header: false }, 0, 1, 310, 105, 30),
   atom('bill-to', { kind: 'body' }, 9, 0, 90, 62, 60),
]

const press = buildPressFixture()
const drawn: DrawnBoxes = { document: press, clickMap: [...TABLE_REGIONS, { id: 'bill-to', page: 0, x: 50, y: 60, width: 300, height: 14 }], atomBoxes: ATOM_BOXES }
const fourItems = (): number => 4
const shape = tableShapeKey(press, 'items-table')

describe('the table cell under the pointer', () => {
   it('reads a body row, every printed item of a repeated row mapping to its template row', () => {
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 200, y: 130 }, fourItems)?.cell).toEqual({ row: 0, column: 1, shape })
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 200, y: 150 }, fourItems)?.cell).toEqual({ row: 0, column: 1, shape })
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 320, y: 170 }, fourItems)?.cell).toEqual({ row: 0, column: 2, shape })
   })

   it('reads the header on every page it prints on', () => {
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 60, y: 110 }, fourItems)?.cell).toEqual({ row: 'header', column: 0, shape })
      expect(tableCellUnder(drawn, 'items-table', 1, { x: 60, y: 70 }, fourItems)?.cell).toEqual({ row: 'header', column: 0, shape })
   })

   it('reads a cell of the part on the next page of a table split across pages', () => {
      expect(tableCellUnder(drawn, 'items-table', 1, { x: 200, y: 90 }, fourItems)?.cell).toEqual({ row: 0, column: 1, shape })
      expect(tableCellUnder(drawn, 'items-table', 1, { x: 320, y: 110 }, fourItems)?.cell).toEqual({ row: 1, column: 2, shape })
   })

   it('outlines the printed row under the pointer and its cell', () => {
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 200, y: 150 }, fourItems)?.marks).toEqual([
         { look: 'row', page: 0, box: { x: 50, y: 140, width: 300, height: 20 } },
         { look: 'cell', page: 0, box: { x: 70, y: 140, width: 230, height: 20 } },
      ])
   })

   it('takes the cell on either side of the line between two, and nothing off the table', () => {
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 69.5, y: 130 }, fourItems)?.cell.column).toBe(0)
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 70, y: 130 }, fourItems)?.cell.column).toBe(1)
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 200, y: 190 }, fourItems)).toBeNull()
      expect(tableCellUnder(drawn, 'items-table', 0, { x: 30, y: 130 }, fourItems)).toBeNull()
      expect(tableCellUnder(drawn, 'bill-to', 0, { x: 100, y: 65 }, fourItems)).toBeNull()
   })

   it('reads a table printed once per copy of a Repeat from the copy under the pointer', () => {
      const repeat = buildRepeatFixture()
      const stand = { kind: 'block', id: 'stand', type: 'table', richRows: [[[{ text: 'Stand' }], [{ text: 'B12' }]], [[{ text: 'Hall' }], [{ text: '2' }]]] } as BlockNode
      const document: TypstDocument = updateNodeById(repeat, 'cards', node => (node.kind === 'repeat' ? { ...node, body: [...node.body, stand] } : node))
      const copy = (x: number, index: number): ClickRegion => ({
         id: 'stand', page: 0, x: x - 0.5, y: 299.5, width: 141, height: 41, columnLines: [x, x + 70, x + 140], rowLines: [300, 320, 340], copy: [index],
      })
      const copies: DrawnBoxes = { document, clickMap: [copy(50, 0), copy(220, 1)], atomBoxes: [] }
      const standShape = tableShapeKey(document, 'stand')
      expect(tableCellUnder(copies, 'stand', 0, { x: 300, y: 330 }, fourItems)?.cell).toEqual({ row: 1, column: 1, shape: standShape })
      expect(tableCellUnder(copies, 'stand', 0, { x: 60, y: 310 }, fourItems)?.cell).toEqual({ row: 0, column: 0, shape: standShape })
      expect(tableCellUnder(copies, 'stand', 0, { x: 205, y: 310 }, fourItems)).toBeNull()
   })
})

describe('the printed field under the pointer', () => {
   it('reads a chip in a paragraph as a rule target with its path, outlined', () => {
      expect(fieldUnder(drawn, 'bill-to', 0, { x: 100, y: 65 })).toEqual({
         field: { target: { kind: 'chip', nodeId: 'bill-to', field: { kind: 'richText' }, offset: 9 }, path: 'client.name' },
         marks: [{ look: 'field', page: 0, box: { x: 90, y: 62, width: 60, height: 10 } }],
      })
   })

   it('reads a chip in a table cell, a repeated row\'s on any item', () => {
      const target = { kind: 'chip', nodeId: 'items-table', field: { kind: 'tableCell', row: 0, column: 1 }, offset: 0 }
      expect(fieldUnder(drawn, 'items-table', 0, { x: 100, y: 150 })?.field).toEqual({ target, path: 'items[].description' })
      expect(fieldUnder(drawn, 'items-table', 1, { x: 100, y: 90 })?.field).toEqual({ target, path: 'items[].description' })
      expect(fieldUnder(drawn, 'items-table', 1, { x: 320, y: 110 })?.field.path).toBe('total')
   })

   it('reads nothing beside a value, or for another node\'s value', () => {
      expect(fieldUnder(drawn, 'bill-to', 0, { x: 200, y: 65 })).toBeNull()
      expect(fieldUnder(drawn, 'title', 0, { x: 100, y: 65 })).toBeNull()
   })
})

describe('the sub-targets of a right-click', () => {
   it('gives the cell and the field together on a value printed in a table', () => {
      const hit = subTargetsAt(press, drawn, 'items-table', 0, { x: 100, y: 150 }, fourItems)
      expect(hit.sub.cell).toEqual({ row: 0, column: 1, shape })
      expect(hit.sub.field?.path).toBe('items[].description')
      expect(hit.marks.map(mark => mark.look)).toEqual(['row', 'cell', 'field'])
   })

   it('gives none while the compile trails an edit of the node, and keeps them when only another node changed', () => {
      const edited = setColumnAlign(press, 'items-table', 0, 'right').document
      expect(isDrawnFresh(edited, press, 'items-table')).toBe(false)
      expect(subTargetsAt(edited, drawn, 'items-table', 0, { x: 100, y: 150 }, fourItems)).toEqual({ sub: {}, marks: [] })
      const otherEdited = updateNodeById(press, 'title', node => ({ ...node, richText: [{ text: 'Invoice' }] }))
      expect(isDrawnFresh(otherEdited, press, 'items-table')).toBe(true)
      expect(subTargetsAt(otherEdited, drawn, 'items-table', 0, { x: 100, y: 150 }, fourItems).sub.cell?.row).toBe(0)
   })

   it('gives none before any compile, or for a node the page did not draw', () => {
      expect(subTargetsAt(press, { ...drawn, document: null }, 'items-table', 0, { x: 100, y: 150 }, fourItems)).toEqual({ sub: {}, marks: [] })
      const added: TypstDocument = { ...press, flow: [...press.flow, { kind: 'block', id: 'later', type: 'p', richText: [] }] }
      expect(isDrawnFresh(added, press, 'later')).toBe(false)
   })
})
