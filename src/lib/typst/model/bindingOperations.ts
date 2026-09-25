/*
 * Pure operations binding the tree to the data: a node's "shown when present" condition, a table's row
 * bindings (a row range that repeats over an array and / or shows when a value is present) and a table's
 * column alignment. A row binding change also removes the item chips its rows can no longer read, in the
 * same step, so a table never keeps a chip that has no item to print from.
 */

// -- Utils Imports --
import { arrayAncestors, fieldAt, isRowNumberPath } from './dataPath'
import { findNode } from './nodeIndex'
import { pressOf, unchanged } from './pressLayer'
import { isPathInScope, pruneOutOfScopeChips } from './pressScope'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { BlockNode, ColumnAlign, DataPath, FlowNode, NodeId, OperationResult, TableRowBinding, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

/** The table leaf with this id, or null. */
export function tableAt(document: TypstDocument, nodeId: NodeId): BlockNode | null {
   const node = findNode(document, nodeId)?.node
   return node?.kind === 'block' && node.type === 'table' ? node : null
}

function replaceNode(document: TypstDocument, current: FlowNode, next: FlowNode): OperationResult {
   if (next === current) return unchanged(document)
   return { document: updateNodeById(document, current.id, () => next), touched: [current.id] }
}

/** Columns of a table: its header count, or its widest row when that is wider. */
export function tableColumnCount(table: BlockNode): number {
   return Math.max(table.richHeaders?.length ?? 0, ...(table.richRows ?? []).map(row => row.length))
}

function isDeclared(document: TypstDocument, path: DataPath): boolean {
   return !isRowNumberPath(path) && fieldAt(pressOf(document).fields, path) !== null
}

function rangeEnd(binding: TableRowBinding): number {
   return binding.row + (binding.rowCount ?? 1)
}

function overlaps(first: TableRowBinding, second: TableRowBinding): boolean {
   return first.row < rangeEnd(second) && second.row < rangeEnd(first)
}

/** The table with its bindings replaced (none: the key removed) and out-of-scope chips pruned. */
export function withRowBindings(table: BlockNode, bindings: readonly TableRowBinding[]): BlockNode {
   const { rowBindings: _previous, ...rest } = table
   const next: BlockNode = bindings.length === 0 ? rest : { ...rest, rowBindings: [...bindings].sort((first, second) => first.row - second.row) }
   return pruneOutOfScopeChips(next)
}

// ##############
// # CONDITIONS #
// ##############

/** Shows a node only when the value at `path` is present, or always (null). The path must name a declared
 *  field read from the root of the data. A page break and a page number never take one. Undo: coalesces
 *  per node, as a property. */
export function setShowWhen(document: TypstDocument, nodeId: NodeId, path: DataPath | null): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node === undefined || node.kind === 'break' || node.kind === 'pageNumber') return unchanged(document)
   if (path === null) {
      if (node.showWhen === undefined) return unchanged(document)
      const { showWhen: _cleared, ...rest } = node
      return replaceNode(document, node, rest as FlowNode)
   }
   if (node.showWhen === path || !isDeclared(document, path) || arrayAncestors(path).length > 0) return unchanged(document)
   return replaceNode(document, node, { ...node, showWhen: path })
}

// ################
// # ROW BINDINGS #
// ################

/** Binds a range of body rows. A binding starting at the same row is replaced; any other overlap is
 *  refused, as is a second repeat in one table (one repeating range per table). `repeat` names a declared
 *  array read from the root; `showWhen` a declared field in scope of the rows (an item field of the repeated
 *  array, or a root field). Undo: structural. */
export function setRowBinding(document: TypstDocument, nodeId: NodeId, binding: TableRowBinding): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const { row, rowCount, repeat, showWhen } = binding
   const rowTotal = table.richRows?.length ?? 0
   if (!Number.isInteger(row) || row < 0) return unchanged(document)
   if (rowCount !== undefined && (!Number.isInteger(rowCount) || rowCount < 1)) return unchanged(document)
   if (repeat === undefined && showWhen === undefined) return unchanged(document)
   if (repeat !== undefined && (fieldAt(pressOf(document).fields, repeat)?.type !== 'array' || arrayAncestors(repeat).length > 0)) return unchanged(document)
   if (showWhen !== undefined && (!isDeclared(document, showWhen) || !isPathInScope(showWhen, repeat ?? null))) return unchanged(document)

   const normalized: TableRowBinding = { row }
   if (rowCount !== undefined && rowCount > 1) normalized.rowCount = rowCount
   if (repeat !== undefined) normalized.repeat = repeat
   if (showWhen !== undefined) normalized.showWhen = showWhen
   if (rangeEnd(normalized) > rowTotal) return unchanged(document)

   const others = (table.rowBindings ?? []).filter(existing => existing.row !== row)
   if (others.some(existing => overlaps(existing, normalized))) return unchanged(document)
   if (repeat !== undefined && others.some(existing => existing.repeat !== undefined)) return unchanged(document)
   const current = table.rowBindings?.find(existing => existing.row === row)
   if (current !== undefined && JSON.stringify(current) === JSON.stringify(normalized)) return unchanged(document)
   return replaceNode(document, table, withRowBindings(table, [...others, normalized]))
}

/** Removes the binding starting at `row`; the item chips of rows that stop repeating leave their cells in
 *  the same step. Undo: structural. */
export function clearRowBinding(document: TypstDocument, nodeId: NodeId, row: number): OperationResult {
   const table = tableAt(document, nodeId)
   const bindings = table?.rowBindings ?? []
   if (table === null || !bindings.some(binding => binding.row === row)) return unchanged(document)
   return replaceNode(document, table, withRowBindings(table, bindings.filter(binding => binding.row !== row)))
}

// #############
// # ALIGNMENT #
// #############

/** Aligned from the first column; trailing 'left' entries are dropped, and an all-left table has none. */
export function normalizedColumnAlign(align: readonly ColumnAlign[]): ColumnAlign[] {
   const trimmed = align.slice()
   while (trimmed.length > 0 && trimmed[trimmed.length - 1] === 'left') trimmed.pop()
   return trimmed
}

export function withColumnAlign(table: BlockNode, align: readonly ColumnAlign[]): BlockNode {
   const normalized = normalizedColumnAlign(align)
   const { columnAlign: _previous, ...rest } = table
   return normalized.length === 0 ? rest : { ...rest, columnAlign: normalized }
}

/** Aligns one column of a table. Undo: coalesces per node, as a property. */
export function setColumnAlign(document: TypstDocument, nodeId: NodeId, column: number, align: ColumnAlign): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || !Number.isInteger(column) || column < 0 || column >= tableColumnCount(table)) return unchanged(document)
   const current = table.columnAlign ?? []
   if ((current[column] ?? 'left') === align) return unchanged(document)
   const next = Array.from({ length: Math.max(current.length, column + 1) }, (_, index): ColumnAlign => current[index] ?? 'left')
   next[column] = align
   return replaceNode(document, table, withColumnAlign(table, next))
}
