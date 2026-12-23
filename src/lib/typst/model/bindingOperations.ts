/*
 * Pure operations binding a table to the data: its row bindings (a row range that repeats over an array and
 * carries rules), its column alignment and whether its header row prints and repeats. A row binding change also
 * removes the item chips its rows can no longer read, in the same step, and counts them (`pruned`), so a table never
 * keeps a chip that has no item to print from and none goes silently. Rules are kept: a comparison reading items the rows no longer repeat over is flagged
 * incomplete on read and reads as missing data. A repeating range may nest a tree (treeBinding.ts): Nest, Stop
 * nesting and the tree's settings are written here too, and a change that ends a tree counts it (`stoppedNesting`).
 * A repeating range may carry an items filter and a text color for its rows, its own or read from each item, which stand
 * only with its repeat: a change that stops the range repeating, or unbinds it, clears them and counts the filter and
 * the binding (`clearedFilters`, `prunedBindings`).
 */

// -- Utils Imports --
import { canonicalPath, fieldAt, isRootRepeatPath, itemPathOf } from './dataPath'
import { findNode } from './nodeIndex'
import { withPruned } from './operations'
import { canonicalPathMap, mapCondition, mapTargetRules, withStoppedNesting } from './pressCascade'
import { pressOf, unchanged } from './pressLayer'
import { isInTemplate } from './repeatPlacement'
import { enclosingArray, outOfScopeCounts, pruneOutOfScope, rowBindingAt } from './pressScope'
import { nodeBindings } from './propertyFrom'
import { isRuleComplete } from './ruleChecks'
import { DEFAULT_TREE_INDENT, isTreePath, storedTreeKeeps, withoutTree } from './treeBinding'
import { isValidNumbering, storedNumbering } from './treeNumbering'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { TargetRules, Visibility } from './ruleTypes'
import type {
   BlockNode, ColumnAlign, DataField, DataPath, FlowNode, Length, NodeId, OperationResult, StyleColor, TableRowBinding, TreeKeeps, TreeNumbering,
   TypstDocument,
} from './types'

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

/** The table under new bindings, with the item chips and the bindings (an item line color, the rows' own) its rows can
 *  no longer read removed and counted. */
function rebound(document: TypstDocument, table: BlockNode, bindings: readonly TableRowBinding[]): OperationResult {
   const enclosing = enclosingArray(document, table.id)
   const next = withRowBindings(table, bindings, enclosing)
   const { chips } = outOfScopeCounts(table, bindings, enclosing)
   return withPruned(replaceNode(document, table, next), { chips, bindings: Math.max(0, nodeBindings(table).length - nodeBindings(next).length) })
}

/** Whether a table's rows may repeat where it sits: not inside the template of a Repeat or a repeated grid row,
 *  since repeats do not nest. */
export function canRowRepeatIn(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   return location !== null && !isInTemplate(document, location.ancestors)
}

/** An items filter with every path of its condition in its canonical form, or the filter itself when all are. */
function canonicalFilter(filter: Visibility, fields: readonly DataField[]): Visibility {
   const condition = mapCondition(filter.condition, canonicalPathMap(fields))
   return condition === filter.condition ? filter : { ...filter, condition }
}

/** The result counting the items filter it cleared, when it changed the document and `cleared` says one went. */
function withClearedFilter(result: OperationResult, cleared: boolean): OperationResult {
   return cleared && result.touched.length > 0 ? { ...result, clearedFilters: 1 } : result
}

/** Binds a range of body rows: it repeats over an array and / or carries rules (a static range with a
 *  visibility is a line printed only when the data says so), a repeating range may carry an items filter (`filter`,
 *  dropped and counted in `clearedFilters` once the range does not repeat), and a repeating range may nest a tree (`nested` and its
 *  settings, kept only when `nested` names a recursive field directly under the items of `repeat`, else dropped and
 *  counted in `stoppedNesting`). Its rows' text color (`color`) and what they read from each item (`from`) stand
 *  with the repeat too, `from` pruned of what the new array does not give. A binding starting at the same row is replaced;
 *  any other overlap is refused, as is a second repeat in one table (one repeating range per table) and a
 *  binding with neither a repeat nor rules, and a repeat in a table inside a Repeat (repeats do not nest).
 *  `repeat` names a declared array read from the root. New rules must be complete where the range reads; the
 *  binding's own rules kept through a change of range or repeat are not checked again (a rule reading items the
 *  rows no longer repeat over is flagged on read). Undo: structural. */
export function setRowBinding(document: TypstDocument, nodeId: NodeId, binding: TableRowBinding): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null) return unchanged(document)
   const { row, rowCount, repeat } = binding
   const fields = pressOf(document).fields
   const rules = binding.rules === undefined ? undefined : mapTargetRules(binding.rules, canonicalPathMap(fields))
   const filter = binding.filter === undefined || repeat === undefined ? undefined : canonicalFilter(binding.filter, fields)
   const rowTotal = table.richRows?.length ?? 0
   if (!Number.isInteger(row) || row < 0) return unchanged(document)
   if (rowCount !== undefined && (!Number.isInteger(rowCount) || rowCount < 1)) return unchanged(document)
   if (repeat === undefined && rules === undefined) return unchanged(document)
   if (repeat !== undefined && (!isRootRepeatPath(repeat) || fieldAt(fields, repeat)?.type !== 'array')) return unchanged(document)
   if (repeat !== undefined && !canRowRepeatIn(document, nodeId)) return unchanged(document)
   const current = table.rowBindings?.find(existing => existing.row === row)
   if (rules !== undefined && rules !== current?.rules && !areRowRulesComplete(document, rules, repeat ?? null)) return unchanged(document)
   if (filter !== undefined && filter !== current?.filter && (repeat === undefined || !isRuleComplete(fields, filter, { array: repeat, numbered: false }))) return unchanged(document)

   const normalized: TableRowBinding = { row }
   if (rowCount !== undefined && rowCount > 1) normalized.rowCount = rowCount
   if (repeat !== undefined) normalized.repeat = repeat
   if (rules !== undefined) normalized.rules = rules
   if (filter !== undefined) normalized.filter = filter
   if (repeat !== undefined && binding.color !== undefined) normalized.color = binding.color
   if (repeat !== undefined && binding.from !== undefined) normalized.from = binding.from
   if (rangeEnd(normalized) > rowTotal) return unchanged(document)
   const tree = treeKeysOf(binding, fields, tableColumnCount(table))
   if (tree === null) return unchanged(document)
   Object.assign(normalized, tree)

   const others = (table.rowBindings ?? []).filter(existing => existing.row !== row)
   if (others.some(existing => overlaps(existing, normalized))) return unchanged(document)
   if (repeat !== undefined && others.some(existing => existing.repeat !== undefined)) return unchanged(document)
   if (current !== undefined && JSON.stringify(current) === JSON.stringify(normalized)) return unchanged(document)
   const cleared = current?.filter !== undefined && normalized.filter === undefined
   return withClearedFilter(withStoppedNesting(document, rebound(document, table, [...others, normalized])), cleared)
}

/** Sets the text color of the rows of the table's repeated range at `row`, undefined for the one they follow. Unchanged
 *  when no range repeats there or it has that color. Undo: one step per change. */
export function setRowColor(document: TypstDocument, nodeId: NodeId, row: number, color: StyleColor | undefined): OperationResult {
   const range = tableAt(document, nodeId)?.rowBindings?.find(binding => binding.row === row)
   return range?.repeat === undefined || range.color === color ? unchanged(document) : setRowBinding(document, nodeId, { ...range, color })
}

/** Removes the binding starting at `row`; the item chips of rows that stop repeating leave their cells in
 *  the same step, and its items filter goes (counted). Undo: structural. */
export function clearRowBinding(document: TypstDocument, nodeId: NodeId, row: number): OperationResult {
   const table = tableAt(document, nodeId)
   const bindings = table?.rowBindings ?? []
   const cleared = bindings.find(binding => binding.row === row)
   if (table === null || cleared === undefined) return unchanged(document)
   return withClearedFilter(withStoppedNesting(document, rebound(document, table, bindings.filter(binding => binding.row !== row))), cleared.filter !== undefined)
}

// #########
// # TREES #
// #########

/** The tree keys a binding keeps in their stored form (each default left out): none when it does not repeat or its
 *  `nested` names no tree under its repeat, null when a setting is out of range (a negative indent, a column past the
 *  table's last, numbering rules that are not valid). */
function treeKeysOf(binding: TableRowBinding, fields: readonly DataField[], columnCount: number): Partial<TableRowBinding> | null {
   const { repeat, nested, indent, indentColumn, numbering, keeps } = binding
   if (repeat === undefined || nested === undefined || !isTreePath(fields, repeat, nested)) return {}
   if (indent !== undefined && (!Number.isFinite(indent.value) || indent.value < 0)) return null
   if (indentColumn !== undefined && (!Number.isInteger(indentColumn) || indentColumn < 0 || indentColumn >= columnCount)) return null
   const tree: Partial<TableRowBinding> = { nested }
   const isDefaultIndent = indent?.unit === DEFAULT_TREE_INDENT.unit && indent.value === DEFAULT_TREE_INDENT.value
   if (indent !== undefined && !isDefaultIndent) tree.indent = { unit: indent.unit, value: indent.value }
   if (indentColumn !== undefined) tree.indentColumn = indentColumn
   if (numbering !== undefined && numbering !== 'numbers') {
      const storedRules = storedNumbering(numbering)
      if (!isValidNumbering(storedRules)) return null
      tree.numbering = storedRules
   }
   const stored = keeps === undefined ? null : storedTreeKeeps(keeps)
   if (stored !== null) tree.keeps = stored
   return tree
}

/** The table's tree range (its one repeating range, when it nests), or null. */
export function treeRangeOf(table: BlockNode): TableRowBinding | null {
   return table.rowBindings?.find(binding => binding.nested !== undefined) ?? null
}

/** The table's tree range with `change` applied, written through setRowBinding; unchanged when the table has none. */
function changeTree(document: TypstDocument, nodeId: NodeId, change: (binding: TableRowBinding) => TableRowBinding): OperationResult {
   const table = tableAt(document, nodeId)
   const tree = table === null ? null : treeRangeOf(table)
   return tree === null ? unchanged(document) : setRowBinding(document, nodeId, change(tree))
}

/** Makes the range holding body `row` (the row alone when no range holds it) a tree: it repeats over the array the
 *  recursive field at `path` sits under ('lines' for 'lines[].sub_lines') and prints each item's children below it,
 *  at every depth. A range nesting already keeps its settings; `column` is the indented column (the cell the menu
 *  was opened on), absent to keep the current one. A range repeating over another array switches, the item chips
 *  its rows can no longer read removed and counted (`pruned`). Refused for a path naming no recursive array
 *  directly under the items of a root array, a column past the table's last, a second repeating range, or a table
 *  that may not repeat where it sits. Undo: structural. */
export function nestTableItems(document: TypstDocument, nodeId: NodeId, row: number, path: DataPath, column?: number): OperationResult {
   const table = tableAt(document, nodeId)
   if (table === null || !Number.isInteger(row) || row < 0) return unchanged(document)
   const fields = pressOf(document).fields
   const nested = canonicalPath(fields, path)
   const array = itemPathOf(nested)?.array
   if (array === undefined || !isTreePath(fields, array, nested)) return unchanged(document)
   if (column !== undefined && (!Number.isInteger(column) || column < 0 || column >= tableColumnCount(table))) return unchanged(document)
   const current = rowBindingAt(table.rowBindings, row) ?? { row }
   const next: TableRowBinding = { ...(current.repeat === array ? current : withoutTree(current)), repeat: array, nested }
   if (column !== undefined) next.indentColumn = column
   return setRowBinding(document, nodeId, next)
}

/** Stops the table's tree: its range keeps repeating over the same array, flat, and every chip stays (a path reads
 *  the same item at depth 0). Every tree setting goes with it. Undo: structural. */
export function stopNesting(document: TypstDocument, nodeId: NodeId): OperationResult {
   return changeTree(document, nodeId, withoutTree)
}

/** How far each level of the table's tree is indented; null for the default (5 mm). Refused for a negative length.
 *  Undo: one step per change. */
export function setTreeIndent(document: TypstDocument, nodeId: NodeId, indent: Length | null): OperationResult {
   return changeTree(document, nodeId, binding => {
      const { indent: _previous, ...rest } = binding
      return indent === null ? rest : { ...rest, indent }
   })
}

/** How the table's tree numbers its levels, a preset or rules per level; refused for rules that are not valid. Undo: one
 *  step per change. */
export function setTreeNumbering(document: TypstDocument, nodeId: NodeId, numbering: TreeNumbering): OperationResult {
   return changeTree(document, nodeId, binding => ({ ...binding, numbering }))
}

/** Changes the keeps of the table's tree: each key given replaces the current one, the others stay. Undo: one step per
 *  change. */
export function setTreeKeeps(document: TypstDocument, nodeId: NodeId, keeps: TreeKeeps): OperationResult {
   return changeTree(document, nodeId, binding => ({ ...binding, keeps: { ...binding.keeps, ...keeps } }))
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
