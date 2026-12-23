import { describe, it, expect } from 'vitest'

import { translations, type T } from '../i18n'
import { leaf } from './emitTestDocuments'
import { edgePositionKey } from './model/tableLines'
import {
   cellAt, edgeAt, edgeSegments, printedItemCount, rangeBoxes, rangeEdges, rangeFrom, tableLinesParts, tableLinesShapeOf,
   type CellText, type TableLinesPart,
} from './tableLinesGeometry'
import { edgeLabel, rangeLabel } from './tableLinesWords'
import type { ClickRegion } from './compilePreview'
import type { BlockNode, TableEdgePosition } from './model/types'

// The lines mode's geometry, on an items table drawn over two pages: a header repeated on each, one row printed for
// each of four items (three on page 1, one on page 2), then a Total row. Every edge is probed, so each page gives
// every column and row edge.

const t = translations.en as T

const COLUMNS = [50, 70, 300, 350]

const REGIONS: ClickRegion[] = [
   { id: 'items', page: 1, x: 49.5, y: 59.5, width: 301, height: 61, columnLines: COLUMNS, rowLines: [60, 80, 100, 120] },
   { id: 'items', page: 0, x: 49.5, y: 99.5, width: 301, height: 81, columnLines: COLUMNS, rowLines: [100, 120, 140, 160, 180] },
]

// The item chips the page drew, and the Total's.
const TEXTS: CellText[] = [
   { page: 0, row: 0, centerY: 130 }, { page: 0, row: 0, centerY: 150 }, { page: 0, row: 0, centerY: 170 },
   { page: 1, row: 0, centerY: 90 }, { page: 1, row: 1, centerY: 110 },
]

function itemsTable(fields: Partial<BlockNode> = {}): BlockNode {
   return leaf('items', 'table', {
      richHeaders: [[{ text: '#' }], [{ text: 'Description' }], [{ text: 'Amount' }]],
      richRows:    [[[], [], []], [[], [{ text: 'Total' }], []]],
      rowBindings: [{ row: 0, repeat: 'items' }],
      ...fields,
   })
}

const shape = tableLinesShapeOf(itemsTable(), true)
const parts = tableLinesParts(shape, REGIONS, TEXTS, 4)

function ys(position: TableEdgePosition, page: number, from: readonly TableLinesPart[] = parts): number[] {
   return edgeSegments(from, shape, position).filter(segment => segment.page === page).map(segment => segment.at)
}

describe('the printed rows', () => {
   it('matches every band to its model row in print order, the header on each page, a repeated row per item', () => {
      expect(parts.map(part => part.page)).toEqual([0, 1])
      expect(parts[0].rows.map(row => [row.row, row.item])).toEqual([['header', null], [0, 0], [0, 1], [0, 2]])
      expect(parts[1].rows.map(row => [row.row, row.item])).toEqual([['header', null], [0, 3], [1, null]])
      expect(printedItemCount(parts)).toBe(4)
   })

   it('gives the room of a caption under the last line to no row', () => {
      const [last, first] = REGIONS
      const captioned = [{ ...last, height: last.height + 24 }, first, { id: 'items', page: 2, x: 49.5, y: 40, width: 301, height: 12 }]
      expect(tableLinesParts(tableLinesShapeOf(itemsTable({ caption: 'Mark' }), true), captioned, TEXTS, 4)).toEqual(parts)
      expect(tableLinesParts(shape, captioned, TEXTS, 4)).not.toEqual(parts)
   })

   it('follows the drawn text where the expected order is off, and leaves out a part with no column edges', () => {
      const filtered = tableLinesParts(shape, REGIONS, TEXTS, 6)
      expect(filtered[1].rows.map(row => [row.row, row.item])).toEqual([['header', null], [0, 3], [1, null]])
      const trailing = tableLinesParts(shape, [{ ...REGIONS[0], columnLines: [50, 300, 350] }, REGIONS[1]], TEXTS, 4)
      expect(trailing.map(part => part.page)).toEqual([0])
   })

   it('reads a literal table row by row, and its header on the first page only when it does not repeat', () => {
      const literal = tableLinesShapeOf(itemsTable({ headerRepeat: false }), false)
      expect(literal.range).toBeNull()
      const split: ClickRegion[] = [
         { id: 'items', page: 0, x: 49.5, y: 99.5, width: 301, height: 41, columnLines: COLUMNS, rowLines: [100, 120, 140] },
         { id: 'items', page: 1, x: 49.5, y: 59.5, width: 301, height: 21, columnLines: COLUMNS, rowLines: [60, 80] },
      ]
      const rows = tableLinesParts(literal, split, [], 0)
      expect(rows.map(part => part.rows.map(row => [row.row, row.item]))).toEqual([[['header', null], [0, null]], [[1, null]]])
   })
})

describe('the edges on the page', () => {
   it('prints a repeated range between its items, its bottom once under the last item, the outer edges on each part', () => {
      expect(ys({ axis: 'horizontal', line: 'top', column: 0 }, 0)).toEqual([100])
      expect(ys({ axis: 'horizontal', line: 'top', column: 0 }, 1)).toEqual([60])
      expect(ys({ axis: 'horizontal', line: 'head', column: 1 }, 0)).toEqual([120])
      expect(ys({ axis: 'horizontal', line: 'head', column: 1 }, 1)).toEqual([80])
      expect(ys({ axis: 'horizontal', line: 'between', column: 0 }, 0)).toEqual([140, 160, 180])
      expect(ys({ axis: 'horizontal', line: 'between', column: 0 }, 1)).toEqual([])
      expect(ys({ axis: 'horizontal', line: 1, column: 2 }, 0)).toEqual([])
      expect(ys({ axis: 'horizontal', line: 1, column: 2 }, 1)).toEqual([100])
      expect(ys({ axis: 'horizontal', line: 2, column: 2 }, 0)).toEqual([180])
      expect(ys({ axis: 'horizontal', line: 2, column: 2 }, 1)).toEqual([120])
      const segment = edgeSegments(parts, shape, { axis: 'horizontal', line: 'head', column: 1 })[0]
      expect([segment.from, segment.to, segment.horizontal]).toEqual([70, 300, true])
   })

   it('prints a vertical edge along every printed copy of its row', () => {
      const items = edgeSegments(parts, shape, { axis: 'vertical', boundary: 1, row: 0 })
      expect(items.map(segment => [segment.page, segment.at, segment.from, segment.to])).toEqual([[0, 70, 120, 140], [0, 70, 140, 160], [0, 70, 160, 180], [1, 70, 80, 100]])
      expect(edgeSegments(parts, shape, { axis: 'vertical', boundary: 3, row: 'header' })).toHaveLength(2)
   })

   it('finds the edge under the pointer, the one every printed copy shares', () => {
      const key = (x: number, y: number, page = 0): string | null => {
         const hit = edgeAt(parts, shape, page, x, y, 4)
         return hit === null ? null : edgePositionKey(hit.position)
      }
      expect(key(100, 141)).toBe('h:between:1')
      expect(key(100, 179)).toBe('h:between:1')
      expect(key(320, 101, 1)).toBe('h:1:2')
      expect(key(320, 118, 1)).toBe('h:2:2')
      expect(key(71, 150)).toBe('v:1:0')
      expect(key(52, 110)).toBe('v:0:header')
      expect(key(100, 101)).toBe('h:top:1')
      expect(key(100, 130)).toBeNull()
      expect(key(20, 130)).toBeNull()
   })
})

describe('ranges', () => {
   it('covers every item from one printed item, on both pages', () => {
      const from = cellAt(parts, 0, 200, 150, false)
      const to = cellAt(parts, 0, 320, 130, false)
      expect(from).toEqual({ page: 0, rowIndex: 2, row: 0, column: 1 })
      const range = rangeFrom(from!, to!)
      expect(range).toEqual({ firstRow: 0, lastRow: 0, firstColumn: 1, lastColumn: 2 })
      const boxes = rangeBoxes(parts, range)
      expect(boxes.map(box => [box.page, box.x, box.y, box.width, box.height, box.opensTop, box.opensBottom])).toEqual([
         [0, 70, 120, 280, 60, false, true],
         [1, 70, 80, 280, 20, true, false],
      ])
      expect(cellAt(parts, 0, 10, 10, false)).toBeNull()
      expect(cellAt(parts, 0, 10, 10, true)).toEqual({ page: 0, rowIndex: 0, row: 'header', column: 0 })
   })

   it('reads Apply lines as Excel reads a selection of every printed row', () => {
      const keys = (positions: TableEdgePosition[]): string[] => positions.map(edgePositionKey)
      const items = { firstRow: 0, lastRow: 0, firstColumn: 1, lastColumn: 2 }
      expect(keys(rangeEdges(shape, items, 'top'))).toEqual(['h:head:1', 'h:head:2'])
      expect(keys(rangeEdges(shape, items, 'bottom'))).toEqual(['h:1:1', 'h:1:2'])
      expect(keys(rangeEdges(shape, items, 'insideHorizontal'))).toEqual(['h:between:1', 'h:between:2'])
      expect(keys(rangeEdges(shape, items, 'insideVertical'))).toEqual(['v:2:0'])
      expect(keys(rangeEdges(shape, items, 'outside'))).toEqual(['h:head:1', 'h:head:2', 'h:1:1', 'h:1:2', 'v:1:0', 'v:3:0'])
      expect(rangeEdges(shape, items, 'clear')).toEqual(rangeEdges(shape, items, 'all'))
      const withHeader = { firstRow: -1, lastRow: 1, firstColumn: 0, lastColumn: 0 }
      expect(keys(rangeEdges(shape, withHeader, 'top'))).toEqual(['h:top:0'])
      expect(keys(rangeEdges(shape, withHeader, 'insideHorizontal'))).toEqual(['h:head:0', 'h:1:0', 'h:between:0'])
      expect(keys(rangeEdges(shape, withHeader, 'left'))).toEqual(['v:0:header', 'v:0:0', 'v:0:1'])
   })
})

describe('the chips', () => {
   it('names a range by its columns and rows', () => {
      const names = ['#', 'Description', 'Amount']
      expect(rangeLabel(shape, { firstRow: 0, lastRow: 0, firstColumn: 1, lastColumn: 2 }, names, 4, t)).toBe('Description to Amount, every item (4)')
      expect(rangeLabel(shape, { firstRow: -1, lastRow: 0, firstColumn: 0, lastColumn: 0 }, names, 4, t)).toBe('#, header and every item (4)')
      expect(rangeLabel(shape, { firstRow: -1, lastRow: -1, firstColumn: 0, lastColumn: 2 }, names, 4, t)).toBe('# to Amount, header row')
      expect(rangeLabel(shape, { firstRow: 1, lastRow: 1, firstColumn: 1, lastColumn: 1 }, names, 4, t)).toBe('Description, row 2')
      expect(rangeLabel(shape, { firstRow: 0, lastRow: 1, firstColumn: 1, lastColumn: 1 }, names, 4, t)).toBe('Description, rows 1 to 2')
      expect(rangeLabel(shape, { firstRow: -1, lastRow: 1, firstColumn: 1, lastColumn: 1 }, names, 4, t)).toBe('Description, header and rows 1 to 2')
   })

   it('says what a click on an edge sets', () => {
      expect(edgeLabel(shape, { axis: 'horizontal', line: 'between', column: 0 }, 3, true, t)).toBe('Between items (3 lines)')
      expect(edgeLabel(shape, { axis: 'horizontal', line: 'head', column: 0 }, 2, true, t)).toBe('Under the header, repeats on each page')
      expect(edgeLabel(shape, { axis: 'horizontal', line: 'top', column: 0 }, 2, true, t)).toBe('Above the header, repeats on each page')
      expect(edgeLabel(shape, { axis: 'horizontal', line: 1, column: 0 }, 1, true, t)).toBe('Under the last item')
      expect(edgeLabel(shape, { axis: 'horizontal', line: 2, column: 0 }, 2, true, t)).toBe('Under row 2')
      expect(edgeLabel(shape, { axis: 'vertical', boundary: 1, row: 0 }, 4, true, t)).toBe('Every item (4 lines)')
      expect(edgeLabel(shape, { axis: 'vertical', boundary: 1, row: 'header' }, 2, false, t)).toBe('Header row')
      const once = tableLinesShapeOf(itemsTable({ headerRepeat: false }), true)
      expect(edgeLabel(once, { axis: 'horizontal', line: 'head', column: 0 }, 1, true, t)).toBe('Under the header')
      const last = tableLinesShapeOf(itemsTable({ richRows: [[[], [], []]] }), true)
      expect(edgeLabel(last, { axis: 'horizontal', line: 1, column: 0 }, 2, true, t)).toBe('Under the last item, and at each page break')
   })

   it('counts the same rows the same way on a table whose header row is turned off', () => {
      const names = ['#', 'Description', 'Amount']
      const headless = tableLinesShapeOf(itemsTable({ headerRow: false, rowBindings: undefined }), false)
      expect(headless.hasHeader).toBe(false)
      expect(rangeLabel(headless, { firstRow: 0, lastRow: 0, firstColumn: 1, lastColumn: 1 }, names, 4, t)).toBe('Description, row 1')
      expect(rangeLabel(headless, { firstRow: 0, lastRow: 1, firstColumn: 0, lastColumn: 2 }, names, 4, t)).toBe('# to Amount, rows 1 to 2')
      expect(edgeLabel(headless, { axis: 'horizontal', line: 'top', column: 0 }, 1, false, t)).toBe('Above row 1')
      expect(edgeLabel(headless, { axis: 'horizontal', line: 1, column: 0 }, 1, false, t)).toBe('Under row 1')
   })
})
