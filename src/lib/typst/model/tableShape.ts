/*
 * Table shape edits that keep the table's data bindings and column settings in step: row bindings index body
 * rows, column alignment and column widths index columns and cell rules index both, so adding or removing a row
 * or a column goes through here, never through a bare rewrite of the cells. A binding losing its last row is
 * dropped; one losing a row of several is shortened. The rules of a removed cell go with it; the cells right of a
 * removed column keep theirs. A new column gets an equal share of the width. Custom lines follow too: a new row or
 * column takes the lines of the one beside it, a removed one takes its own with it.
 */

// -- Utils Imports --
import { tableAt, tableColumnCount, withColumnAlign, withRowBindings } from './bindingOperations'
import { unchanged } from './pressLayer'
import { enclosingArray } from './pressScope'
import { linesWithColumnAppended, linesWithColumnRemoved, linesWithLastRowRemoved, linesWithRowAppended } from './tableLines'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { CellRules } from './ruleTypes'
import type { BlockNode, NodeId, OperationResult, TableRowBinding, TypstDocument } from './types'

function replaceTable(document: TypstDocument, next: BlockNode): OperationResult {
   return { document: updateNodeById(document, next.id, () => next), touched: [next.id] }
}

/** The table with its cell rules replaced (none: the key removed). */
function withCellRules(table: BlockNode, cellRules: readonly CellRules[]): BlockNode {
   const { cellRules: _previous, ...rest } = table
   return cellRules.length === 0 ? rest : { ...rest, cellRules: [...cellRules] }
}

/** Appends an empty body row. Undo: structural. */
export function appendTableRow(document: TypstDocument, nodeId: NodeId): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const row = Array.from({ length: tableColumnCount(table) }, (): InlineContent => [])
   return replaceTable(document, linesWithRowAppended({ ...table, richRows: [...(table.richRows ?? []), row] }))
}

/** Removes the last body row; a table keeps at least one. Undo: structural. */
export function removeLastTableRow(document: TypstDocument, nodeId: NodeId): OperationResult {
   const table = tableAt(document, nodeId)
   const rows = table?.richRows ?? []
   if (table === null || rows.length <= 1) return unchanged(document)
   const last = rows.length - 1
   let shrunk: BlockNode = linesWithLastRowRemoved({ ...table, richRows: rows.slice(0, -1) }, last)
   if (table.cellRules !== undefined) shrunk = withCellRules(shrunk, table.cellRules.filter(entry => entry.row !== last))
   if (table.rowBindings === undefined) return replaceTable(document, shrunk)
   const bindings: TableRowBinding[] = []
   for (const binding of table.rowBindings) {
      const count = binding.rowCount ?? 1
      if (binding.row + count - 1 < last) {
         bindings.push(binding)
      } else if (count > 1) {
         const { rowCount: _previous, ...rest } = binding
         bindings.push(count - 1 > 1 ? { ...rest, rowCount: count - 1 } : rest)
      }
   }
   return replaceTable(document, withRowBindings(shrunk, bindings, enclosingArray(document, nodeId)))
}

/** Appends a column with the given header text; the new column is left-aligned, 1fr wide when the table sets
 *  its widths. Undo: structural. */
export function appendTableColumn(document: TypstDocument, nodeId: NodeId, header: InlineContent): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const next: BlockNode = {
      ...table,
      richHeaders: [...(table.richHeaders ?? []), header],
      richRows:    (table.richRows ?? []).map(row => [...row, []]),
   }
   if (table.columnWidths !== undefined) next.columnWidths = [...table.columnWidths, { kind: 'fr', value: 1 }]
   return replaceTable(document, linesWithColumnAppended(next))
}

/** Removes one column, its alignment and width with it; a table keeps at least one. Undo: structural. */
export function removeTableColumn(document: TypstDocument, nodeId: NodeId, column: number): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || !Number.isInteger(column) || column < 0 || column >= tableColumnCount(table) || tableColumnCount(table) <= 1) return unchanged(document)
   const without = <Item>(list: readonly Item[]): Item[] => [...list.slice(0, column), ...list.slice(column + 1)]
   let next: BlockNode = { ...table, richRows: (table.richRows ?? []).map(row => without(row)) }
   next = linesWithColumnRemoved(next, column)
   if (table.richHeaders !== undefined) next.richHeaders = without(table.richHeaders)
   if (table.columnWidths !== undefined) next.columnWidths = without(table.columnWidths)
   if (table.cellRules !== undefined) {
      next = withCellRules(next, table.cellRules
         .filter(entry => entry.column !== column)
         .map(entry => (entry.column > column ? { ...entry, column: entry.column - 1 } : entry)))
   }
   return replaceTable(document, table.columnAlign === undefined ? next : withColumnAlign(next, without(table.columnAlign)))
}
