import { describe, expect, it } from 'vitest'

import { FIELD_CHIP_TEXT } from '../../inline'
import { emitTypstDocument } from '../emitDocument'
import { TEST_ENVELOPE, flowDocument, leaf } from '../emitTestDocuments'
import { canRowRepeatIn, setRowBinding, tableAt, tableColumnCount, withRowBindings } from './bindingOperations'
import { buildPressFixture, compare, shownWhenPresent, styleRule, visibility } from './fixtures'
import { findNode } from './nodeIndex'
import { enclosingArray } from './pressScope'
import { serializeTypstDocument } from './serialize'
import { canonicalEdges, edgePositionKey, tableBodyRowCount } from './tableLines'
import {
   appendTableColumn, appendTableRow, insertTableColumn, insertTableRow, removeLastTableRow, removeTableColumn, removeTableRow, tableShapeKey,
} from './tableShape'
import { updateNodeById } from './treeUpdate'
import { validateTypstDocument } from './validate'
import type { InlineContent, InlineRun } from '../../../types'
import type { CellRules } from './ruleTypes'
import type {
   BlockNode, LeafBlock, OperationResult, TableEdgePosition, TableEdgeRow, TableLineEdge, TableRowBinding, TableRowBoundary, TypstDocument,
} from './types'

// Row and column insert and delete at any index, against every structure keyed by a row or a column: the cells,
// the row bindings (a repeated range and a static one carrying rules), the cell rules, the custom lines (each edge
// carrying its own color, so where it went can be read back), the column widths and alignment, the header row and
// the text ranges. Each case checks the whole table, then that validation finds nothing to repair. The append and
// remove-last forms are checked against the code they replaced, kept below as it was.

const ROWS = 5
const COLUMNS = 3

function chip(path: string, extra: Partial<InlineRun> = {}): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path, ...extra }
}

function cellText(row: number, column: number): InlineContent {
   return [{ text: `r${row}c${column}` }]
}

/** Every edge position the table's grid has, each with its own color: `#` and its index in six hex digits. */
function everyEdge(rows: number, columns: number): TableLineEdge[] {
   const positions: TableEdgePosition[] = []
   const lines: TableRowBoundary[] = ['top', 'head', ...Array.from({ length: rows }, (_unused, index) => index + 1), 'between']
   for (const line of lines) for (let column = 0; column < columns; column += 1) positions.push({ axis: 'horizontal', line, column })
   const edgeRows: TableEdgeRow[] = ['header', ...Array.from({ length: rows }, (_unused, index) => index)]
   for (const row of edgeRows) for (let boundary = 0; boundary <= columns; boundary += 1) positions.push({ axis: 'vertical', boundary, row })
   return canonicalEdges(positions.map((position, index) => ({ ...position, weight: 'thin', color: 'custom', hex: `#${index.toString(16).padStart(6, '0')}` })))
}

function cellRule(row: number, column: number): CellRules {
   return { row, column, rules: visibility('showWhen', compare('total', 'present'), `cell${row}${column}`) }
}

const RANGE_RULES = visibility('showWhen', compare('items[].amount', 'present'), 'range')
const STATIC_RULES = shownWhenPresent('total')

/** The press fixture with its table replaced: five body rows, rows 1 and 2 repeating over the items with rules,
 *  row 4 a static range with rules, a chip and a ranged run, cell rules on a diagonal, widths, alignment and custom
 *  lines on every edge. */
function richDocument(fields: Partial<LeafBlock> = {}): TypstDocument {
   const rows = Array.from({ length: ROWS }, (_unused, row) => Array.from({ length: COLUMNS }, (_other, column) => cellText(row, column)))
   rows[1][0] = [chip('items[].description', { rules: { styles: [styleRule(compare('items[].amount', 'present'), { bold: true })] } })]
   rows[3][2] = [{ text: 'ranged', range: 'note' }]
   const table: BlockNode = {
      ...leaf('items-table', 'table', {
         richHeaders:  [[{ text: 'A' }], [{ text: 'B' }], [{ text: 'C' }]],
         richRows:     rows,
         rowBindings:  [{ row: 1, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 4, rules: STATIC_RULES }],
         cellRules:    [cellRule(0, 0), cellRule(1, 1), cellRule(2, 2), cellRule(3, 1), cellRule(4, 0)],
         columnAlign:  ['left', 'center', 'right'],
         columnWidths: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 2 }, { kind: 'auto' }],
         lines:        'custom',
         lineEdges:    everyEdge(ROWS, COLUMNS),
         ranges:       [{ id: 'note', rules: { styles: [styleRule(compare('total', 'present'), { italic: true })] } }],
         ...fields,
      }),
   }
   return updateNodeById(buildPressFixture(), 'items-table', () => table)
}

function table(document: TypstDocument): BlockNode {
   const found = tableAt(document, 'items-table')
   if (found === null) throw new Error('no table')
   return found
}

function texts(document: TypstDocument): string[][] {
   return (table(document).richRows ?? []).map(row => row.map(cell => cell.map(run => run.field ?? run.text).join('')))
}

function ruleCells(document: TypstDocument): string[] {
   return (table(document).cellRules ?? []).map(entry => `${entry.row},${entry.column}:${entry.rules.visibility?.name}`)
}

/** The custom edges as position key -> color. */
function edgeColors(document: TypstDocument): Record<string, string> {
   return Object.fromEntries((table(document).lineEdges ?? []).map(entry => [edgePositionKey(entry), entry.hex ?? '']))
}

/** The edges expected after an edit: every edge of `before` moved by `move` (null: gone), then `copies`, each a
 *  new position taking the color of an edge of `before`. */
function expectedColors(
   before:  TypstDocument,
   move:    (position: TableEdgePosition) => TableEdgePosition | null,
   copies:  readonly [TableEdgePosition, TableEdgePosition][],
): Record<string, string> {
   const old = edgeColors(before)
   const next: Record<string, string> = {}
   for (const entry of table(before).lineEdges ?? []) {
      const moved = move(entry)
      if (moved !== null) next[edgePositionKey(moved)] = entry.hex ?? ''
   }
   for (const [to, from] of copies) {
      const color = old[edgePositionKey(from)]
      if (color !== undefined) next[edgePositionKey(to)] = color
   }
   return next
}

function horizontal(line: TableRowBoundary, column: number): TableEdgePosition {
   return { axis: 'horizontal', line, column }
}

function vertical(boundary: number, row: TableEdgeRow): TableEdgePosition {
   return { axis: 'vertical', boundary, row }
}

/** The copies of a whole body row's vertical edges onto another row. */
function rowCopies(to: number, from: number): [TableEdgePosition, TableEdgePosition][] {
   return Array.from({ length: COLUMNS + 1 }, (_unused, boundary): [TableEdgePosition, TableEdgePosition] => [vertical(boundary, to), vertical(boundary, from)])
}

/** The copies of a whole horizontal line onto another. */
function lineCopies(to: TableRowBoundary, from: TableRowBoundary, columns = COLUMNS): [TableEdgePosition, TableEdgePosition][] {
   return Array.from({ length: columns }, (_unused, column): [TableEdgePosition, TableEdgePosition] => [horizontal(to, column), horizontal(from, column)])
}

/** The moves of a row inserted at `at`: rows from `at` down one, the lines under them with them. */
function rowInsertMove(at: number): (position: TableEdgePosition) => TableEdgePosition {
   return position => {
      if (position.axis === 'vertical') return typeof position.row === 'number' && position.row >= at ? { ...position, row: position.row + 1 } : position
      return typeof position.line === 'number' && position.line > at ? { ...position, line: position.line + 1 } : position
   }
}

function rowRemoveMove(removed: number): (position: TableEdgePosition) => TableEdgePosition | null {
   return position => {
      if (position.axis === 'vertical') {
         if (position.row === removed) return null
         return typeof position.row === 'number' && position.row > removed ? { ...position, row: position.row - 1 } : position
      }
      if (position.line === removed + 1) return null
      return typeof position.line === 'number' && position.line > removed + 1 ? { ...position, line: position.line - 1 } : position
   }
}

function expectRepairFree(document: TypstDocument): void {
   const result = validateTypstDocument(document, () => 'unused')
   expect(result.notices).toEqual([])
   expect(result.document).toBe(document)
}

function shape(document: TypstDocument, edit: (current: TypstDocument) => OperationResult): TypstDocument {
   const result = edit(document)
   expect(result.touched).toEqual(['items-table'])
   expectRepairFree(result.document)
   return result.document
}

// ############
// # THE BASE #
// ############

describe('the rich table', () => {
   it('needs no repair, so every case below starts from a valid table', () => {
      expectRepairFree(richDocument())
      expect(tableShapeKey(richDocument(), 'items-table')).toBe('5x3')
      expect(tableShapeKey(richDocument(), 'paid')).toBeNull()
   })
})

// #################
// # ROW INSERTION #
// #################

describe('inserting a body row', () => {
   it('at the first index: every row, range, rule and line moves down one, the new row takes the lines of the row under it', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableRow(current, 'items-table', 0))
      expect(texts(after)).toEqual([['', '', ''], ...texts(before)])
      expect(table(after).rowBindings).toEqual([{ row: 2, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 5, rules: STATIC_RULES }])
      expect(ruleCells(after)).toEqual(['1,0:cell00', '2,1:cell11', '3,2:cell22', '4,1:cell31', '5,0:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, position => {
         if (position.axis === 'vertical') return typeof position.row === 'number' ? { ...position, row: position.row + 1 } : position
         return typeof position.line === 'number' ? { ...position, line: position.line + 1 } : position
      }, [...rowCopies(0, 0), ...lineCopies(1, 1)]))
   })

   it('in the middle, outside every range: the rows under it move, the new row copies the row above', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableRow(current, 'items-table', 4))
      expect(texts(after)).toEqual([...texts(before).slice(0, 4), ['', '', ''], ...texts(before).slice(4)])
      expect(table(after).rowBindings).toEqual([{ row: 1, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 5, rules: STATIC_RULES }])
      expect(ruleCells(after)).toEqual(['0,0:cell00', '1,1:cell11', '2,2:cell22', '3,1:cell31', '5,0:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, rowInsertMove(4), [...rowCopies(4, 3), ...lineCopies(5, 4)]))
   })

   it('at the last index: the table keeps its bottom edge, the line above the new row is the one above the row before', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableRow(current, 'items-table', ROWS))
      expect(texts(after)).toEqual([...texts(before), ['', '', '']])
      expect(table(after).rowBindings).toEqual(table(before).rowBindings)
      expect(table(after).cellRules).toEqual(table(before).cellRules)
      expect(edgeColors(after)).toEqual(expectedColors(
         before,
         position => (position.axis === 'horizontal' && position.line === ROWS ? null : position),
         [...rowCopies(ROWS, ROWS - 1), ...lineCopies(ROWS + 1, ROWS), ...lineCopies(ROWS, ROWS - 1)],
      ))
   })

   it('at the first row of a range: the range moves down, the new row stays out of it', () => {
      const after = shape(richDocument(), current => insertTableRow(current, 'items-table', 1))
      expect(table(after).rowBindings).toEqual([{ row: 2, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 5, rules: STATIC_RULES }])
      expect(texts(after)[2][0]).toBe('items[].description')
   })

   it('strictly inside a range of two rows: the range grows to three, the rows after it move', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableRow(current, 'items-table', 2))
      expect(table(after).rowBindings).toEqual([{ row: 1, rowCount: 3, repeat: 'items', rules: RANGE_RULES }, { row: 5, rules: STATIC_RULES }])
      expect(ruleCells(after)).toEqual(['0,0:cell00', '1,1:cell11', '3,2:cell22', '4,1:cell31', '5,0:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, rowInsertMove(2), [...rowCopies(2, 1), ...lineCopies(3, 2)]))
   })

   it('right under a range: the range keeps its rows, the static range under it moves', () => {
      const after = shape(richDocument(), current => insertTableRow(current, 'items-table', 3))
      expect(table(after).rowBindings).toEqual([{ row: 1, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 5, rules: STATIC_RULES }])
   })

   it('above, inside and under a range of one row', () => {
      const single = richDocument({ rowBindings: [{ row: 2, repeat: 'items' }], cellRules: undefined })
      expect(table(shape(single, current => insertTableRow(current, 'items-table', 2))).rowBindings).toEqual([{ row: 3, repeat: 'items' }])
      expect(table(shape(single, current => insertTableRow(current, 'items-table', 1))).rowBindings).toEqual([{ row: 3, repeat: 'items' }])
      expect(table(shape(single, current => insertTableRow(current, 'items-table', 3))).rowBindings).toEqual([{ row: 2, repeat: 'items' }])
   })

   it('leaves the header row, its setting, its lines and the line between items as they are', () => {
      const before = richDocument({ headerRow: false, headerRepeat: false })
      const after = shape(before, current => insertTableRow(current, 'items-table', 2))
      expect(table(after).richHeaders).toBe(table(before).richHeaders)
      expect(table(after).headerRow).toBe(false)
      expect(table(after).headerRepeat).toBe(false)
      for (const key of ['h:top:0', 'h:head:1', 'h:between:2', 'v:0:header', 'v:3:header']) expect(edgeColors(after)[key]).toBe(edgeColors(before)[key])
   })

   it('refuses an index off the table and a node that is not a table', () => {
      const before = richDocument()
      for (const at of [-1, ROWS + 1, 1.5]) expect(insertTableRow(before, 'items-table', at).document).toBe(before)
      expect(insertTableRow(before, 'paid', 0).document).toBe(before)
   })
})

// ###############
// # ROW REMOVAL #
// ###############

describe('removing a body row', () => {
   it('the first: everything under it moves up, its rules and its bottom and vertical edges go', () => {
      const before = richDocument()
      const after = shape(before, current => removeTableRow(current, 'items-table', 0))
      expect(texts(after)).toEqual(texts(before).slice(1))
      expect(table(after).rowBindings).toEqual([{ row: 0, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 3, rules: STATIC_RULES }])
      expect(ruleCells(after)).toEqual(['0,1:cell11', '1,2:cell22', '2,1:cell31', '3,0:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, rowRemoveMove(0), []))
   })

   it('a middle row outside every range', () => {
      const before = richDocument()
      const after = shape(before, current => removeTableRow(current, 'items-table', 3))
      expect(texts(after)).toEqual([...texts(before).slice(0, 3), ...texts(before).slice(4)])
      expect(table(after).rowBindings).toEqual([{ row: 1, rowCount: 2, repeat: 'items', rules: RANGE_RULES }, { row: 3, rules: STATIC_RULES }])
      expect(ruleCells(after)).toEqual(['0,0:cell00', '1,1:cell11', '2,2:cell22', '3,0:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, rowRemoveMove(3), []))
   })

   it('the last: a static range on it goes with its rules', () => {
      const before = richDocument()
      const after = shape(before, current => removeTableRow(current, 'items-table', ROWS - 1))
      expect(table(after).rowBindings).toEqual([{ row: 1, rowCount: 2, repeat: 'items', rules: RANGE_RULES }])
      expect(ruleCells(after)).toEqual(['0,0:cell00', '1,1:cell11', '2,2:cell22', '3,1:cell31'])
      expect(edgeColors(after)).toEqual(expectedColors(before, rowRemoveMove(ROWS - 1), []))
   })

   it('a row of a range: the range shortens, from its first row or its last', () => {
      const first = shape(richDocument(), current => removeTableRow(current, 'items-table', 1))
      expect(table(first).rowBindings).toEqual([{ row: 1, repeat: 'items', rules: RANGE_RULES }, { row: 3, rules: STATIC_RULES }])
      expect(texts(first)[1]).toEqual(texts(richDocument())[2])
      const last = shape(richDocument(), current => removeTableRow(current, 'items-table', 2))
      expect(table(last).rowBindings).toEqual([{ row: 1, repeat: 'items', rules: RANGE_RULES }, { row: 3, rules: STATIC_RULES }])
   })

   it('the only row of a repeated range: the binding goes with its repeat and its rules', () => {
      const single = richDocument({ rowBindings: [{ row: 1, repeat: 'items', rules: RANGE_RULES }, { row: 4, rules: STATIC_RULES }] })
      const after = shape(single, current => removeTableRow(current, 'items-table', 1))
      expect(table(after).rowBindings).toEqual([{ row: 3, rules: STATIC_RULES }])
      expect(texts(after).flat()).not.toContain('items[].description')
   })

   it('drops a text range whose text went with the row, and keeps it while its text stays', () => {
      expect(table(shape(richDocument(), current => removeTableRow(current, 'items-table', 3))).ranges).toBeUndefined()
      expect(table(shape(richDocument(), current => removeTableRow(current, 'items-table', 0))).ranges).toEqual(table(richDocument()).ranges)
   })

   it('keeps the last row of a table and refuses an index off it', () => {
      const one = richDocument({ richRows: [[[], [], []]], rowBindings: undefined, cellRules: undefined, lineEdges: everyEdge(1, COLUMNS), ranges: undefined })
      expect(removeTableRow(one, 'items-table', 0).document).toBe(one)
      const before = richDocument()
      for (const row of [-1, ROWS, 0.5]) expect(removeTableRow(before, 'items-table', row).document).toBe(before)
   })

   it('leaves the header row and its edges as they are', () => {
      const before = richDocument({ headerRow: false })
      const after = shape(before, current => removeTableRow(current, 'items-table', 2))
      expect(table(after).richHeaders).toBe(table(before).richHeaders)
      expect(table(after).headerRow).toBe(false)
      for (const key of ['h:top:0', 'h:head:2', 'v:1:header']) expect(edgeColors(after)[key]).toBe(edgeColors(before)[key])
   })
})

// ################
// # COLUMN EDITS #
// ################

function columnInsertMove(at: number): (position: TableEdgePosition) => TableEdgePosition {
   return position => {
      if (position.axis === 'horizontal') return position.column >= at ? { ...position, column: position.column + 1 } : position
      return position.boundary > at ? { ...position, boundary: position.boundary + 1 } : position
   }
}

function columnCopies(to: number, from: number): [TableEdgePosition, TableEdgePosition][] {
   const lines: TableRowBoundary[] = ['top', 'head', ...Array.from({ length: ROWS }, (_unused, index) => index + 1), 'between']
   return lines.map((line): [TableEdgePosition, TableEdgePosition] => [horizontal(line, to), horizontal(line, from)])
}

function boundaryCopies(to: number, from: number): [TableEdgePosition, TableEdgePosition][] {
   const rows: TableEdgeRow[] = ['header', ...Array.from({ length: ROWS }, (_unused, index) => index)]
   return rows.map((row): [TableEdgePosition, TableEdgePosition] => [vertical(to, row), vertical(from, row)])
}

function columnTexts(document: TypstDocument): string[] {
   return (table(document).richHeaders ?? []).map(cell => cell.map(run => run.text).join(''))
}

describe('inserting a column', () => {
   it('at the first index: widths, alignment, rules and lines move right, the new column takes the lines of the one right of it', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableColumn(current, 'items-table', 0, [{ text: 'New' }]))
      expect(columnTexts(after)).toEqual(['New', 'A', 'B', 'C'])
      expect(texts(after).map(row => row[0])).toEqual(['', '', '', '', ''])
      expect(table(after).columnWidths).toEqual([{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }, { kind: 'fr', value: 2 }, { kind: 'auto' }])
      expect(table(after).columnAlign).toEqual(['left', 'left', 'center', 'right'])
      expect(ruleCells(after)).toEqual(['0,1:cell00', '1,2:cell11', '2,3:cell22', '3,2:cell31', '4,1:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, position => {
         if (position.axis === 'horizontal') return { ...position, column: position.column + 1 }
         return position.boundary >= 1 ? { ...position, boundary: position.boundary + 1 } : position
      }, [...columnCopies(0, 0), ...boundaryCopies(1, 1)]))
   })

   it('in the middle: the new column copies the one left of it', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableColumn(current, 'items-table', 2, [{ text: 'New' }]))
      expect(columnTexts(after)).toEqual(['A', 'B', 'New', 'C'])
      expect(table(after).columnWidths).toEqual([{ kind: 'fr', value: 1 }, { kind: 'fr', value: 2 }, { kind: 'fr', value: 1 }, { kind: 'auto' }])
      expect(table(after).columnAlign).toEqual(['left', 'center', 'left', 'right'])
      expect(ruleCells(after)).toEqual(['0,0:cell00', '1,1:cell11', '2,3:cell22', '3,1:cell31', '4,0:cell40'])
      expect(edgeColors(after)).toEqual(expectedColors(before, columnInsertMove(2), [...columnCopies(2, 1), ...boundaryCopies(3, 2)]))
   })

   it('at the end: the table keeps its right edge, the boundary left of the new column copies the one before', () => {
      const before = richDocument()
      const after = shape(before, current => insertTableColumn(current, 'items-table', COLUMNS, [{ text: 'New' }]))
      expect(columnTexts(after)).toEqual(['A', 'B', 'C', 'New'])
      expect(table(after).columnAlign).toEqual(['left', 'center', 'right'])
      expect(table(after).cellRules).toEqual(table(before).cellRules)
      expect(edgeColors(after)).toEqual(expectedColors(
         before,
         position => (position.axis === 'vertical' && position.boundary === COLUMNS ? null : position),
         [...columnCopies(COLUMNS, COLUMNS - 1), ...boundaryCopies(COLUMNS + 1, COLUMNS), ...boundaryCopies(COLUMNS, COLUMNS - 1)],
      ))
   })

   it('adds no header cell to a table without header cells, and no widths or alignment to a table setting none', () => {
      const bare = richDocument({ richHeaders: undefined, columnWidths: undefined, columnAlign: undefined })
      const after = shape(bare, current => insertTableColumn(current, 'items-table', 1, [{ text: 'New' }]))
      expect(table(after).richHeaders).toBeUndefined()
      expect(table(after).columnWidths).toBeUndefined()
      expect(table(after).columnAlign).toBeUndefined()
      expect(tableColumnCount(table(after))).toBe(COLUMNS + 1)
   })

   it('aligns the new column left past a shorter alignment list without writing it', () => {
      const short = richDocument({ columnAlign: ['right'] })
      expect(table(shape(short, current => insertTableColumn(current, 'items-table', 2, []))).columnAlign).toEqual(['right'])
      expect(table(shape(short, current => insertTableColumn(current, 'items-table', 0, []))).columnAlign).toEqual(['left', 'right'])
   })

   it('refuses an index off the table', () => {
      const before = richDocument()
      for (const at of [-1, COLUMNS + 1]) expect(insertTableColumn(before, 'items-table', at, []).document).toBe(before)
   })
})

describe('removing a column', () => {
   it('the first, a middle one and the last: its cells, width, alignment, rules and inner lines go, the rest move left', () => {
      const before = richDocument()
      const first = shape(before, current => removeTableColumn(current, 'items-table', 0))
      expect(columnTexts(first)).toEqual(['B', 'C'])
      expect(table(first).columnWidths).toEqual([{ kind: 'fr', value: 2 }, { kind: 'auto' }])
      expect(table(first).columnAlign).toEqual(['center', 'right'])
      expect(ruleCells(first)).toEqual(['1,0:cell11', '2,1:cell22', '3,0:cell31'])
      const middle = shape(before, current => removeTableColumn(current, 'items-table', 1))
      expect(columnTexts(middle)).toEqual(['A', 'C'])
      expect(ruleCells(middle)).toEqual(['0,0:cell00', '2,1:cell22', '4,0:cell40'])
      expect(edgeColors(middle)).toEqual(expectedColors(before, position => {
         if (position.axis === 'horizontal') return position.column === 1 ? null : position.column > 1 ? { ...position, column: position.column - 1 } : position
         return position.boundary === 1 ? null : position.boundary > 1 ? { ...position, boundary: position.boundary - 1 } : position
      }, []))
      const last = shape(before, current => removeTableColumn(current, 'items-table', COLUMNS - 1))
      expect(table(last).columnAlign).toEqual(['left', 'center'])
      expect(table(last).ranges).toBeUndefined()
   })
})

// ###############
// # ROUND TRIPS #
// ###############

describe('an insert then a delete at the same index', () => {
   // The operations may write a table's keys in another order; what they hold, and what is emitted, is the same.
   it('gives the table and its emitted source back, at the first and a middle index, for rows and columns', () => {
      const before = richDocument()
      const emitted = emitTypstDocument(before, TEST_ENVELOPE).main
      const roundTrips = [
         ...[0, 1, 2, 3].map(at => removeTableRow(insertTableRow(before, 'items-table', at).document, 'items-table', at).document),
         ...[0, 1].map(at => removeTableColumn(insertTableColumn(before, 'items-table', at, []).document, 'items-table', at).document),
      ]
      for (const document of roundTrips) {
         expect(document).toEqual(before)
         expect(emitTypstDocument(document, TEST_ENVELOPE).main).toBe(emitted)
      }
   })

   it('gives a table without any of these keys back byte for byte, and its emitted source with it', () => {
      const plain = flowDocument([leaf('items-table', 'table', { richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], richRows: [[[{ text: 'a' }], [{ text: 'b' }]]] })])
      const written = JSON.stringify(serializeTypstDocument(plain))
      const emitted = emitTypstDocument(plain, TEST_ENVELOPE).main
      const rows = removeLastTableRow(appendTableRow(plain, 'items-table').document, 'items-table').document
      const columns = removeTableColumn(appendTableColumn(plain, 'items-table', []).document, 'items-table', 2).document
      const middle = removeTableRow(insertTableRow(plain, 'items-table', 0).document, 'items-table', 0).document
      for (const document of [rows, columns, middle]) {
         expect(JSON.stringify(serializeTypstDocument(document))).toBe(written)
         expect(emitTypstDocument(document, TEST_ENVELOPE).main).toBe(emitted)
      }
   })
})

// ############################
// # A ROW REPEAT IN A REPEAT #
// ############################

describe('a table inside a Repeat', () => {
   it('refuses repeating one of its rows, as validation would drop it', () => {
      const press = buildPressFixture()
      const inner = leaf('inner', 'table', { richHeaders: [[{ text: 'A' }]], richRows: [[[{ text: 'a' }]]] })
      const document: TypstDocument = { ...press, flow: [...press.flow, { kind: 'repeat', id: 'cards', array: 'items', body: [inner] }] }
      expect(canRowRepeatIn(document, 'inner')).toBe(false)
      expect(canRowRepeatIn(document, 'items-table')).toBe(true)
      expect(setRowBinding(document, 'inner', { row: 0, repeat: 'items' }).document).toBe(document)
      expect(setRowBinding(document, 'inner', { row: 0, rules: shownWhenPresent('total') }).document).not.toBe(document)
   })
})

// ############################
// # THE FORMS THESE REPLACED #
// ############################

// The append and remove-last forms as they were before any index form existed, kept to check the new ones give the
// same tables at the last index.

function legacyWithLineEdges(target: BlockNode, edges: readonly TableLineEdge[]): BlockNode {
   const { lineEdges: _previous, ...rest } = target
   const canonical = canonicalEdges(edges)
   return canonical.length === 0 ? rest : { ...rest, lineEdges: canonical }
}

function legacyLinesWithRowAppended(target: BlockNode): BlockNode {
   const edges = target.lineEdges
   const added = tableBodyRowCount(target) - 1
   if (edges === undefined || added < 1) return target
   const above = added - 1
   const takesTop = above >= 1
   const next = edges.filter(entry => !(takesTop && entry.axis === 'horizontal' && entry.line === added))
   for (const entry of edges) {
      if (entry.axis === 'vertical' && entry.row === above) next.push({ ...entry, row: added })
      if (entry.axis === 'horizontal' && entry.line === added) next.push({ ...entry, line: added + 1 })
      if (takesTop && entry.axis === 'horizontal' && entry.line === above) next.push({ ...entry, line: added })
   }
   return legacyWithLineEdges(target, next)
}

function legacyLinesWithLastRowRemoved(target: BlockNode, removed: number): BlockNode {
   const edges = target.lineEdges
   if (edges === undefined) return target
   return legacyWithLineEdges(target, edges.filter(entry => (entry.axis === 'horizontal' ? entry.line !== removed + 1 : entry.row !== removed)))
}

function legacyLinesWithColumnAppended(target: BlockNode): BlockNode {
   const edges = target.lineEdges
   const added = tableColumnCount(target) - 1
   if (edges === undefined || added < 1) return target
   const left = added - 1
   const takesLeft = left >= 1
   const next = edges.filter(entry => !(takesLeft && entry.axis === 'vertical' && entry.boundary === added))
   for (const entry of edges) {
      if (entry.axis === 'horizontal' && entry.column === left) next.push({ ...entry, column: added })
      if (entry.axis === 'vertical' && entry.boundary === added) next.push({ ...entry, boundary: added + 1 })
      if (takesLeft && entry.axis === 'vertical' && entry.boundary === left) next.push({ ...entry, boundary: added })
   }
   return legacyWithLineEdges(target, next)
}

function legacyReplace(document: TypstDocument, next: BlockNode): TypstDocument {
   return updateNodeById(document, next.id, () => next)
}

function legacyAppendRow(document: TypstDocument): TypstDocument {
   const target = table(document)
   const row = Array.from({ length: tableColumnCount(target) }, (): InlineContent => [])
   return legacyReplace(document, legacyLinesWithRowAppended({ ...target, richRows: [...(target.richRows ?? []), row] }))
}

function legacyRemoveLastRow(document: TypstDocument): TypstDocument {
   const target = table(document)
   const rows = target.richRows ?? []
   if (rows.length <= 1) return document
   const last = rows.length - 1
   let shrunk: BlockNode = legacyLinesWithLastRowRemoved({ ...target, richRows: rows.slice(0, -1) }, last)
   if (target.cellRules !== undefined) {
      const kept = target.cellRules.filter(entry => entry.row !== last)
      const { cellRules: _previous, ...rest } = shrunk
      shrunk = kept.length === 0 ? rest : { ...rest, cellRules: kept }
   }
   if (target.rowBindings === undefined) return legacyReplace(document, shrunk)
   const bindings: TableRowBinding[] = []
   for (const binding of target.rowBindings) {
      const count = binding.rowCount ?? 1
      if (binding.row + count - 1 < last) {
         bindings.push(binding)
      } else if (count > 1) {
         const { rowCount: _previous, ...rest } = binding
         bindings.push(count - 1 > 1 ? { ...rest, rowCount: count - 1 } : rest)
      }
   }
   return legacyReplace(document, withRowBindings(shrunk, bindings, enclosingArray(document, target.id)))
}

function legacyAppendColumn(document: TypstDocument, header: InlineContent): TypstDocument {
   const target = table(document)
   const next: BlockNode = {
      ...target,
      richHeaders: [...(target.richHeaders ?? []), header],
      richRows:    (target.richRows ?? []).map(row => [...row, []]),
   }
   if (target.columnWidths !== undefined) next.columnWidths = [...target.columnWidths, { kind: 'fr', value: 1 }]
   return legacyReplace(document, legacyLinesWithColumnAppended(next))
}

describe('the append and remove-last forms', () => {
   const tables: Record<string, TypstDocument> = {
      'the rich table':              richDocument(),
      'the press fixture':           buildPressFixture(),
      'one body row':                richDocument({ richRows: [[[], [], []]], rowBindings: undefined, cellRules: undefined, lineEdges: everyEdge(1, COLUMNS), ranges: undefined }),
      'two body rows, custom lines': richDocument({ richRows: [[[], [], []], [[], [], []]], rowBindings: [{ row: 1, repeat: 'items' }], cellRules: [cellRule(1, 2)], lineEdges: everyEdge(2, COLUMNS), ranges: undefined }),
      'a range at the bottom':       richDocument({ rowBindings: [{ row: 3, rowCount: 2, repeat: 'items' }], ranges: undefined }),
   }

   for (const [name, document] of Object.entries(tables)) {
      it(`give what they gave before on ${name}`, () => {
         expect(appendTableRow(document, 'items-table').document).toEqual(legacyAppendRow(document))
         expect(removeLastTableRow(document, 'items-table').document).toEqual(legacyRemoveLastRow(document))
         expect(appendTableColumn(document, 'items-table', [{ text: 'New' }]).document).toEqual(legacyAppendColumn(document, [{ text: 'New' }]))
      })
   }

   it('no longer give a table without header cells a one-cell header when a column is appended', () => {
      const bare = richDocument({ richHeaders: undefined, ranges: undefined })
      expect(legacyAppendColumn(bare, [{ text: 'New' }]).flow).not.toEqual(appendTableColumn(bare, 'items-table', [{ text: 'New' }]).document.flow)
      expect(table(appendTableColumn(bare, 'items-table', [{ text: 'New' }]).document).richHeaders).toBeUndefined()
   })
})

describe('what rides on the cells', () => {
   it('keeps a chip with its rules and a ranged run in their cells when rows and columns move', () => {
      const after = shape(richDocument(), current => insertTableColumn(insertTableRow(current, 'items-table', 0).document, 'items-table', 0, [{ text: 'New' }]))
      const rows = table(after).richRows ?? []
      expect(rows[2][1]).toEqual(table(richDocument()).richRows?.[1][0])
      expect(rows[4][3]).toEqual([{ text: 'ranged', range: 'note' }])
      expect(table(after).ranges).toEqual(table(richDocument()).ranges)
      expect(findNode(after, 'items-table')?.node).toBe(table(after))
   })
})
