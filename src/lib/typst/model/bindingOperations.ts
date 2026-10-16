/*
 * Pure operations binding a table to the data: its row bindings (a row range that repeats over an array and
 * carries rules), its column alignment and whether its header row prints and repeats. A row binding change also
 * removes the item chips its rows can no longer read, in the same step, and counts them (`pruned`), so a table never
 * keeps a chip that has no item to print from and none goes silently. Rules are kept: a comparison reading items the rows no longer repeat over is flagged
 * incomplete on read and reads as missing data.
 */

// -- Utils Imports --
import { fieldAt, isRootRepeatPath } from './dataPath'
import { findNode } from './nodeIndex'
import { withPruned } from './operations'
import { canonicalPathMap, mapTargetRules } from './pressCascade'
import { pressOf, unchanged } from './pressLayer'
import { isInTemplate } from './repeatPlacement'
import { enclosingArray, outOfScopeCounts, pruneOutOfScope } from './pressScope'
import { isRuleComplete } from './ruleChecks'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { TargetRules } from './ruleTypes'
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


function rangeEnd(binding: TableRowBinding): number {
   return binding.row + (binding.rowCount ?? 1)
}

function overlaps(first: TableRowBinding, second: TableRowBinding): boolean {
   return first.row < rangeEnd(second) && second.row < rangeEnd(first)
}

/** The table with its bindings replaced (none: the key removed) and out-of-scope chips and line color pruned,
 *  `enclosing` being the array in scope around the table. */
export function withRowBindings(table: BlockNode, bindings: readonly TableRowBinding[], enclosing: DataPath | null): BlockNode {
   const { rowBindings: _previous, ...rest } = table
   const next: BlockNode = bindings.length === 0 ? rest : { ...rest, rowBindings: [...bindings].sort((first, second) => first.row - second.row) }
   return pruneOutOfScope(next, enclosing)
}


// ################
// # ROW BINDINGS #
// ################

/** Whether rules may be written on a row range repeating over `array` (null: static): each complete there. */
function areRowRulesComplete(document: TypstDocument, rules: TargetRules, array: DataPath | null): boolean {
   const fields = pressOf(document).fields
   if (rules.visibility === undefined && (rules.styles === undefined || rules.styles.length === 0)) return false
   if (rules.visibility !== undefined && !isRuleComplete(fields, rules.visibility, { array, numbered: array === null })) return false
   return (rules.styles ?? []).every(rule => isRuleComplete(fields, rule, { array, numbered: true }))
}

/** The table under new bindings, with the item chips (and an item line color) its rows can no longer read removed
 *  and counted. */
function rebound(document: TypstDocument, table: BlockNode, bindings: readonly TableRowBinding[]): OperationResult {
   const enclosing = enclosingArray(document, table.id)
   return withPruned(replaceNode(document, table, withRowBindings(table, bindings, enclosing)), outOfScopeCounts(table, [...bindings], enclosing))
}

/** Whether a table's rows may repeat where it sits: not inside the template of a Repeat or a repeated grid row,
 *  since repeats do not nest. */
export function canRowRepeatIn(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   return location !== null && !isInTemplate(document, location.ancestors)
}

/** Binds a range of body rows: it repeats over an array and / or carries rules (a static range with a
 *  visibility is a line printed only when the data says so). A binding starting at the same row is replaced;
 *  any other overlap is refused, as is a second repeat in one table (one repeating range per table) and a
 *  binding with neither a repeat nor rules, and a repeat in a table inside a Repeat (repeats do not nest).
 *  `repeat` names a declared array read from the root. New rules must be complete where the range reads; the
 *  binding's own rules kept through a change of range or repeat are not checked again (a rule reading items the
 *  rows no longer repeat over is flagged on read). Undo: structural. */
export function setRowBinding(document: TypstDocument, nodeId: NodeId, binding: TableRowBinding): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const { row, rowCount, repeat } = binding
   const rules = binding.rules === undefined ? undefined : mapTargetRules(binding.rules, canonicalPathMap(pressOf(document).fields))
   const rowTotal = table.richRows?.length ?? 0
   if (!Number.isInteger(row) || row < 0) return unchanged(document)
   if (rowCount !== undefined && (!Number.isInteger(rowCount) || rowCount < 1)) return unchanged(document)
   if (repeat === undefined && rules === undefined) return unchanged(document)
   if (repeat !== undefined && (!isRootRepeatPath(repeat) || fieldAt(pressOf(document).fields, repeat)?.type !== 'array')) return unchanged(document)
   if (repeat !== undefined && !canRowRepeatIn(document, nodeId)) return unchanged(document)
   const current = table.rowBindings?.find(existing => existing.row === row)
   if (rules !== undefined && rules !== current?.rules && !areRowRulesComplete(document, rules, repeat ?? null)) return unchanged(document)

   const normalized: TableRowBinding = { row }
   if (rowCount !== undefined && rowCount > 1) normalized.rowCount = rowCount
   if (repeat !== undefined) normalized.repeat = repeat
   if (rules !== undefined) normalized.rules = rules
   if (rangeEnd(normalized) > rowTotal) return unchanged(document)

   const others = (table.rowBindings ?? []).filter(existing => existing.row !== row)
   if (others.some(existing => overlaps(existing, normalized))) return unchanged(document)
   if (repeat !== undefined && others.some(existing => existing.repeat !== undefined)) return unchanged(document)
   if (current !== undefined && JSON.stringify(current) === JSON.stringify(normalized)) return unchanged(document)
   return rebound(document, table, [...others, normalized])
}

/** Removes the binding starting at `row`; the item chips of rows that stop repeating leave their cells in
 *  the same step. Undo: structural. */
export function clearRowBinding(document: TypstDocument, nodeId: NodeId, row: number): OperationResult {
   const table = tableAt(document, nodeId)
   const bindings = table?.rowBindings ?? []
   if (table === null || !bindings.some(binding => binding.row === row)) return unchanged(document)
   return rebound(document, table, bindings.filter(binding => binding.row !== row))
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

// ##############
// # HEADER ROW #
// ##############

/** Whether a table's header row prints on every page it spans (stored absent) or on its first page only. A table
 *  without a header row is left as it is. */
export function setTableHeaderRepeat(document: TypstDocument, nodeId: NodeId, repeats: boolean): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || (table.richHeaders?.length ?? 0) === 0 || (table.headerRepeat === undefined) === repeats) return unchanged(document)
   const { headerRepeat: _previous, ...rest } = table
   return replaceNode(document, table, repeats ? rest : { ...rest, headerRepeat: false })
}

/** Turns a table's header row on or off. Off keeps its cells, its lines and where it repeats, so turning it on gives
 *  them back; a table that never had header cells gets empty ones, one per column. */
export function setTableHeaderRow(document: TypstDocument, nodeId: NodeId, shown: boolean): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const hasCells = (table.richHeaders?.length ?? 0) > 0
   const { headerRow: _previous, ...rest } = table
   if (!shown) return hasCells && table.headerRow === undefined ? replaceNode(document, table, { ...rest, headerRow: false }) : unchanged(document)
   if (hasCells) return table.headerRow === false ? replaceNode(document, table, rest) : unchanged(document)
   const columnCount = tableColumnCount(table)
   if (columnCount === 0) return unchanged(document)
   return replaceNode(document, table, { ...rest, richHeaders: Array.from({ length: columnCount }, () => []) })
}
