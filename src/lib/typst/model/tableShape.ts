/*
 * Table shape edits that keep the table's data bindings and column settings in step: row bindings index body
 * rows, column alignment and column widths index columns and cell rules index both, so adding or removing a row
 * or a column goes through here, never through a bare rewrite of the cells. A row lands at any index: inside a
 * bound range it grows the range, at or above its first row it moves the range down. A binding losing its last row
 * is dropped with its rules; one losing a row of several is shortened. The rules of a removed cell go with it, the
 * cells after a removed row or column keep theirs, and a text range whose text went is dropped. A new column gets
 * an equal share of the width and the left alignment. Custom lines follow too: a new row or column takes the lines
 * of the one beside it, a removed one takes its own with it. The header row is never a body row: it stays as it is.
 */

// -- Utils Imports --
import { tableAt, tableColumnCount, withColumnAlign, withRowBindings } from './bindingOperations'
import { unchanged } from './pressLayer'
import { enclosingArray } from './pressScope'
import { linesWithColumnInserted, linesWithColumnRemoved, linesWithRowInserted, linesWithRowRemoved, tableBodyRowCount } from './tableLines'
import { pruneTextRanges } from './textRanges'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { CellRules } from './ruleTypes'
import type { BlockNode, NodeId, OperationResult, TableRowBinding, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

function replaceTable(document: TypstDocument, next: BlockNode): OperationResult {
   return { document: updateNodeById(document, next.id, () => next), touched: [next.id] }
}

/** The table with its cell rules replaced (none: the key removed). */
function withCellRules(table: BlockNode, cellRules: readonly CellRules[]): BlockNode {
   const { cellRules: _previous, ...rest } = table
   return cellRules.length === 0 ? rest : { ...rest, cellRules: [...cellRules] }
}

function inserted<Item>(list: readonly Item[], at: number, item: Item): Item[] {
   return [...list.slice(0, at), item, ...list.slice(at)]
}

function without<Item>(list: readonly Item[], at: number): Item[] {
   return [...list.slice(0, at), ...list.slice(at + 1)]
}

/** The table without the text ranges no run names any more, their text gone with a row or a column. */
function withNamedRanges(table: BlockNode): BlockNode {
   return pruneTextRanges(table) as BlockNode
}

/** The bindings of a table that gained body row `at`. */
function bindingsWithRowInserted(bindings: readonly TableRowBinding[], at: number): TableRowBinding[] {
   return bindings.map(binding => {
      const count = binding.rowCount ?? 1
      if (binding.row >= at) return { ...binding, row: binding.row + 1 }
      if (at < binding.row + count) return { ...binding, rowCount: count + 1 }
      return binding
   })
}

/** The bindings of a table that lost body row `removed`: the range holding it shortened, or dropped with its rules
 *  when it was its only row. */
function bindingsWithRowRemoved(bindings: readonly TableRowBinding[], removed: number): TableRowBinding[] {
   const next: TableRowBinding[] = []
   for (const binding of bindings) {
      const count = binding.rowCount ?? 1
      if (binding.row > removed) {
         next.push({ ...binding, row: binding.row - 1 })
      } else if (binding.row + count - 1 < removed) {
         next.push(binding)
      } else if (count > 1) {
         const { rowCount: _previous, ...rest } = binding
         next.push(count - 1 > 1 ? { ...rest, rowCount: count - 1 } : rest)
      }
   }
   return next
}

/** The bindings with each tree's indented column moved by `move` (null: it falls back to the default column); the
 *  bindings themselves when none moves. */
function bindingsWithIndentColumn(bindings: readonly TableRowBinding[] | undefined, move: (column: number) => number | null): TableRowBinding[] | undefined {
   if (bindings === undefined || !bindings.some(binding => binding.indentColumn !== undefined)) return bindings as TableRowBinding[] | undefined
   return bindings.map(binding => {
      if (binding.indentColumn === undefined) return binding
      const column = move(binding.indentColumn)
      if (column === binding.indentColumn) return binding
      const { indentColumn: _previous, ...rest } = binding
      return column === null ? rest : { ...rest, indentColumn: column }
   })
}

// ##############
// # PUBLIC API #
// ##############

/** A table's body rows and columns as one comparable key, or null when the node is not a table (any more). What
 *  holds a row or a cell by its index (the Rule window, a cell's handle) lets go of it when this changes. */
export function tableShapeKey(document: TypstDocument, nodeId: NodeId): string | null {
   const table = tableAt(document, nodeId)
   return table === null ? null : `${tableBodyRowCount(table)}x${tableColumnCount(table)}`
}

/** Inserts an empty body row at `at` (from 0 to the row count, which appends). Undo: structural. */
export function insertTableRow(document: TypstDocument, nodeId: NodeId, at: number): OperationResult {
   const table = tableAt(document, nodeId)
   const rows = table?.richRows ?? []
   if (table === null || !Number.isInteger(at) || at < 0 || at > rows.length) return unchanged(document)
   const row = Array.from({ length: tableColumnCount(table) }, (): InlineContent => [])
   let next: BlockNode = linesWithRowInserted({ ...table, richRows: inserted(rows, at, row) }, at)
   if (table.cellRules !== undefined) {
      next = withCellRules(next, table.cellRules.map(entry => (entry.row >= at ? { ...entry, row: entry.row + 1 } : entry)))
   }
   const bindings = table.rowBindings ?? []
   const shifted = bindingsWithRowInserted(bindings, at)
   if (shifted.every((binding, index) => binding === bindings[index])) return replaceTable(document, next)
   return replaceTable(document, withRowBindings(next, shifted, enclosingArray(document, nodeId)))
}

/** Removes body row `row` with its cells, rules and lines; a table keeps at least one. Undo: structural. */
export function removeTableRow(document: TypstDocument, nodeId: NodeId, row: number): OperationResult {
   const table = tableAt(document, nodeId)
   const rows = table?.richRows ?? []
   if (table === null || rows.length <= 1 || !Number.isInteger(row) || row < 0 || row >= rows.length) return unchanged(document)
   let next: BlockNode = linesWithRowRemoved({ ...table, richRows: without(rows, row) }, row)
   if (table.cellRules !== undefined) {
      next = withCellRules(next, table.cellRules
         .filter(entry => entry.row !== row)
         .map(entry => (entry.row > row ? { ...entry, row: entry.row - 1 } : entry)))
   }
   if (table.rowBindings !== undefined) next = withRowBindings(next, bindingsWithRowRemoved(table.rowBindings, row), enclosingArray(document, nodeId))
   return replaceTable(document, withNamedRanges(next))
}

/** Inserts a column at `at` (from 0 to the column count, which appends); `header` is its header cell when the table
 *  has header cells. The new column is left-aligned, 1fr wide when the table sets its widths. Undo: structural. */
export function insertTableColumn(document: TypstDocument, nodeId: NodeId, at: number, header: InlineContent): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || !Number.isInteger(at) || at < 0 || at > tableColumnCount(table)) return unchanged(document)
   let next: BlockNode = { ...table, richRows: (table.richRows ?? []).map(row => inserted(row, Math.min(at, row.length), [])) }
   const headers = table.richHeaders ?? []
   if (headers.length > 0) next.richHeaders = inserted(headers, Math.min(at, headers.length), header)
   if (table.columnWidths !== undefined) next.columnWidths = inserted(table.columnWidths, Math.min(at, table.columnWidths.length), { kind: 'fr', value: 1 })
   next = linesWithColumnInserted(next, at)
   if (table.cellRules !== undefined) {
      next = withCellRules(next, table.cellRules.map(entry => (entry.column >= at ? { ...entry, column: entry.column + 1 } : entry)))
   }
   const bindings = bindingsWithIndentColumn(table.rowBindings, column => (column >= at ? column + 1 : column))
   if (bindings !== table.rowBindings) next = { ...next, rowBindings: bindings }
   const align = table.columnAlign
   return replaceTable(document, align === undefined || at >= align.length ? next : withColumnAlign(next, inserted(align, at, 'left')))
}

/** Removes one column with its alignment, width, rules and lines; a table keeps at least one. Undo: structural. */
export function removeTableColumn(document: TypstDocument, nodeId: NodeId, column: number): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || !Number.isInteger(column) || column < 0 || column >= tableColumnCount(table) || tableColumnCount(table) <= 1) return unchanged(document)
   let next: BlockNode = linesWithColumnRemoved({ ...table, richRows: (table.richRows ?? []).map(row => without(row, column)) }, column)
   if (table.richHeaders !== undefined) next.richHeaders = without(table.richHeaders, column)
   if (table.columnWidths !== undefined) next.columnWidths = without(table.columnWidths, column)
   if (table.cellRules !== undefined) {
      next = withCellRules(next, table.cellRules
         .filter(entry => entry.column !== column)
         .map(entry => (entry.column > column ? { ...entry, column: entry.column - 1 } : entry)))
   }
   if (table.columnAlign !== undefined) next = withColumnAlign(next, without(table.columnAlign, column))
   // A tree indenting the removed column falls back to the default one.
   const bindings = bindingsWithIndentColumn(table.rowBindings, indented => (indented === column ? null : indented > column ? indented - 1 : indented))
   if (bindings !== table.rowBindings) next = { ...next, rowBindings: bindings }
   return replaceTable(document, withNamedRanges(next))
}

/** Appends an empty body row. Undo: structural. */
export function appendTableRow(document: TypstDocument, nodeId: NodeId): OperationResult {
   const table = tableAt(document, nodeId)
   return table === null ? unchanged(document) : insertTableRow(document, nodeId, tableBodyRowCount(table))
}

/** Removes the last body row; a table keeps at least one. Undo: structural. */
export function removeLastTableRow(document: TypstDocument, nodeId: NodeId): OperationResult {
   const table = tableAt(document, nodeId)
   return table === null ? unchanged(document) : removeTableRow(document, nodeId, tableBodyRowCount(table) - 1)
}

/** Appends a column with the given header cell. Undo: structural. */
export function appendTableColumn(document: TypstDocument, nodeId: NodeId, header: InlineContent): OperationResult {
   const table = tableAt(document, nodeId)
   return table === null ? unchanged(document) : insertTableColumn(document, nodeId, tableColumnCount(table), header)
}
