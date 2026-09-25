/*
 * Table shape edits that keep the table's data bindings in step: row bindings index body rows and column
 * alignment indexes columns, so adding or removing a row or a column goes through here, never through a
 * bare rewrite of the cells. A binding losing its last row is dropped; one losing a row of several is
 * shortened.
 */

// -- Utils Imports --
import { tableAt, tableColumnCount, withColumnAlign, withRowBindings } from './bindingOperations'
import { unchanged } from './pressLayer'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { BlockNode, NodeId, OperationResult, TableRowBinding, TypstDocument } from './types'

function replaceTable(document: TypstDocument, next: BlockNode): OperationResult {
   return { document: updateNodeById(document, next.id, () => next), touched: [next.id] }
}

/** Appends an empty body row. Undo: structural. */
export function appendTableRow(document: TypstDocument, nodeId: NodeId): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const row = Array.from({ length: tableColumnCount(table) }, (): InlineContent => [])
   return replaceTable(document, { ...table, richRows: [...(table.richRows ?? []), row] })
}

/** Removes the last body row; a table keeps at least one. Undo: structural. */
export function removeLastTableRow(document: TypstDocument, nodeId: NodeId): OperationResult {
   const table = tableAt(document, nodeId)
   const rows = table?.richRows ?? []
   if (table === null || rows.length <= 1) return unchanged(document)
   const last = rows.length - 1
   const shrunk: BlockNode = { ...table, richRows: rows.slice(0, -1) }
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
   return replaceTable(document, withRowBindings(shrunk, bindings))
}

/** Appends a column with the given header text; the new column is left-aligned. Undo: structural. */
export function appendTableColumn(document: TypstDocument, nodeId: NodeId, header: InlineContent): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   return replaceTable(document, {
      ...table,
      richHeaders: [...(table.richHeaders ?? []), header],
      richRows:    (table.richRows ?? []).map(row => [...row, []]),
   })
}

/** Removes one column, its alignment with it; a table keeps at least one. Undo: structural. */
export function removeTableColumn(document: TypstDocument, nodeId: NodeId, column: number): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || !Number.isInteger(column) || column < 0 || column >= tableColumnCount(table) || tableColumnCount(table) <= 1) return unchanged(document)
   const without = <Item>(list: readonly Item[]): Item[] => [...list.slice(0, column), ...list.slice(column + 1)]
   const next: BlockNode = { ...table, richRows: (table.richRows ?? []).map(row => without(row)) }
   if (table.richHeaders !== undefined) next.richHeaders = without(table.richHeaders)
   return replaceTable(document, table.columnAlign === undefined ? next : withColumnAlign(next, without(table.columnAlign)))
}
