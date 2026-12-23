/*
 * Pure operations on rules. Each returns the next document and the node it touched, or the input itself when
 * nothing changes or the edit is refused. A rule is only ever written complete where it sits: a well formed
 * condition whose every path is a declared field in scope at the target, with an operator of the field's type
 * and an operand of that type, and for a style rule at least one valid effect. A half-built rule is the
 * builder's draft, never the model's. A target left with no rule loses its rules: a cell its entry, a row range
 * with no repeat its binding, a text range its entry and the references of its runs, a repeat its item rules, a
 * repeated row range its items filter. The filter is a visibility only: a style rule is refused there.
 *
 * Undo: a visibility edit and a style rule update coalesce per target (typstRuleUndoKind); inserting, removing
 * and moving style rules, and marking or clearing a text range, are structural.
 */

// -- Utils Imports --
import { mapInlineContents } from './inlineFields'
import { findNode } from './nodeIndex'
import { canonicalPathMap, mapCondition } from './pressCascade'
import { pressOf, unchanged } from './pressLayer'
import { enclosingArray, fieldRepeatSource, rowBindingAt } from './pressScope'
import { isRuleComplete } from './ruleChecks'
import { chipAt, contentAt, itemRepeatOf, rangeScopeArray, sameTextField } from './ruleSites'
import { contentWithRange, isRangedNode, textRangesOf, withoutTextRange, withTextRanges } from './textRanges'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { RuleScope } from './ruleChecks'
import type { RuleTarget } from './ruleSites'
import type { CellRules, StyleRule, TargetRules, TextRangeId, Visibility } from './ruleTypes'
import type { TextFieldRef } from './textEdits'
import type { BlockNode, DataPath, FlowNode, NodeId, OperationResult, TableRowBinding, TypstDocument } from './types'

// ###########
// # TARGETS #
// ###########

/** A target as found in the document: its rules, the scopes its rules are tested in, and how to write new rules
 *  back onto its node (undefined clears them). */
interface ResolvedTarget {
   node:            FlowNode
   rules:           TargetRules | undefined
   scope:           RuleScope
   visibilityScope: RuleScope
   write:           (rules: TargetRules | undefined) => FlowNode
}

function scopeAt(array: DataPath | null, numbered = true): RuleScope {
   return { array, numbered }
}

function withNodeRules(node: FlowNode, rules: TargetRules | undefined): FlowNode {
   if (node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return node
   const { rules: _previous, ...rest } = node
   return (rules === undefined ? rest : { ...rest, rules }) as FlowNode
}

function withBindingRules(table: BlockNode, row: number, rules: TargetRules | undefined): BlockNode {
   const bindings: TableRowBinding[] = []
   for (const binding of table.rowBindings ?? []) {
      if (binding.row !== row) {
         bindings.push(binding)
         continue
      }
      const { rules: _previous, ...rest } = binding
      if (rules !== undefined) bindings.push({ ...rest, rules })
      else if (rest.repeat !== undefined) bindings.push(rest)
   }
   const { rowBindings: _previous, ...rest } = table
   return bindings.length === 0 ? rest : { ...rest, rowBindings: bindings }
}

function withCellRules(table: BlockNode, row: number, column: number, rules: TargetRules | undefined): BlockNode {
   const others = (table.cellRules ?? []).filter(entry => entry.row !== row || entry.column !== column)
   const entries: CellRules[] = rules === undefined ? others : [...others, { row, column, rules }]
   entries.sort((first, second) => first.row - second.row || first.column - second.column)
   const { cellRules: _previous, ...rest } = table
   return entries.length === 0 ? rest : { ...rest, cellRules: entries }
}

function withChipRules(node: FlowNode, field: TextFieldRef, offset: number, rules: TargetRules | undefined): FlowNode {
   return mapInlineContents(node, (content, candidate) => {
      if (!sameTextField(candidate, field)) return content
      let start = 0
      return content.map(run => {
         const isChip = start === offset && run.field !== undefined
         start += run.text.length
         if (!isChip) return run
         const { rules: _previous, ...rest } = run
         return rules === undefined ? rest : { ...rest, rules }
      })
   })
}

function withRangeRules(node: FlowNode, range: TextRangeId, rules: TargetRules | undefined): FlowNode {
   if (!isRangedNode(node)) return node
   if (rules === undefined) return withoutTextRange(node, range)
   return withTextRanges(node, textRangesOf(node).map(entry => (entry.id === range ? { ...entry, rules } : entry)))
}

/** A Repeat or a repeating grid with its item rules replaced (none: the key removed). */
function withItemRules(node: FlowNode, rules: TargetRules | undefined): FlowNode {
   if (node.kind === 'repeat') {
      const { itemRules: _previous, ...rest } = node
      return rules === undefined ? rest : { ...rest, itemRules: rules }
   }
   if (node.kind !== 'grid' || node.repeat === undefined) return node
   const { itemRules: _previous, ...repeat } = node.repeat
   return { ...node, repeat: rules === undefined ? repeat : { ...repeat, itemRules: rules } }
}

/** A table with the items filter of the repeated range starting at `row` replaced (none: the key removed). A style
 *  rule never sits there: given one, the table is returned as it is. */
function withBindingFilter(table: BlockNode, row: number, rules: TargetRules | undefined): BlockNode {
   if (rules?.styles !== undefined) return table
   const filter = rules?.visibility
   return {
      ...table,
      rowBindings: (table.rowBindings ?? []).map(binding => {
         if (binding.row !== row) return binding
         const { filter: _previous, ...rest } = binding
         return filter === undefined ? rest : { ...rest, filter }
      }),
   }
}

function isTableBodyCell(table: BlockNode, row: number, column: number): boolean {
   const columnTotal = Math.max(table.richHeaders?.length ?? 0, ...(table.richRows ?? []).map(cells => cells.length))
   return Number.isInteger(row) && Number.isInteger(column) && row >= 0 && column >= 0 && row < (table.richRows?.length ?? 0) && column < columnTotal
}

function resolveTarget(document: TypstDocument, target: RuleTarget): ResolvedTarget | null {
   const node = findNode(document, target.nodeId)?.node
   if (node === undefined || node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return null
   const enclosing = enclosingArray(document, node.id)
   switch (target.kind) {
      case 'node':
         return { node, rules: node.rules, scope: scopeAt(enclosing), visibilityScope: scopeAt(enclosing), write: rules => withNodeRules(node, rules) }
      case 'items': {
         const items = itemRepeatOf(node)
         if (items === null) return null
         const array = items.array ?? enclosing
         return { node, rules: items.itemRules, scope: scopeAt(array), visibilityScope: scopeAt(array, items.array === undefined), write: rules => withItemRules(node, rules) }
      }
      case 'rows': {
         if (node.kind !== 'block' || node.type !== 'table') return null
         const binding = node.rowBindings?.find(candidate => candidate.row === target.row)
         if (binding === undefined) return null
         const array = binding.repeat ?? enclosing
         return { node, rules: binding.rules, scope: scopeAt(array), visibilityScope: scopeAt(array, binding.repeat === undefined), write: rules => withBindingRules(node, target.row, rules) }
      }
      case 'filter': {
         if (node.kind !== 'block' || node.type !== 'table') return null
         const binding = node.rowBindings?.find(candidate => candidate.row === target.row)
         if (binding?.repeat === undefined) return null
         const scope = scopeAt(binding.repeat, false)
         const rules = binding.filter === undefined ? undefined : { visibility: binding.filter }
         return { node, rules, scope, visibilityScope: scope, write: rules => withBindingFilter(node, target.row, rules) }
      }
      case 'cell': {
         if (node.kind !== 'block' || node.type !== 'table' || !isTableBodyCell(node, target.row, target.column)) return null
         const entry = node.cellRules?.find(candidate => candidate.row === target.row && candidate.column === target.column)
         const scope = scopeAt(rowBindingAt(node.rowBindings, target.row)?.repeat ?? enclosing)
         return { node, rules: entry?.rules, scope, visibilityScope: scope, write: rules => withCellRules(node, target.row, target.column, rules) }
      }
      case 'chip': {
         const content = contentAt(node, target.field)
         const chip = content === null ? null : chipAt(content, target.offset)
         if (chip === null) return null
         const scope = scopeAt(fieldRepeatSource(node, target.field)?.array ?? enclosing)
         return { node, rules: chip.rules, scope, visibilityScope: scope, write: rules => withChipRules(node, target.field, target.offset, rules) }
      }
      case 'range': {
         const entry = textRangesOf(node).find(candidate => candidate.id === target.range)
         if (entry === undefined) return null
         const scope = scopeAt(rangeScopeArray(node, target.range, enclosing))
         return { node, rules: entry.rules, scope, visibilityScope: scope, write: rules => withRangeRules(node, target.range, rules) }
      }
   }
}

/** Replaces a target's rules by what `edit` returns (null refuses; an empty result clears them). */
function editTargetRules(
   document: TypstDocument,
   target:   RuleTarget,
   edit:     (current: TargetRules | undefined, resolved: ResolvedTarget) => TargetRules | null,
): OperationResult {
   const resolved = resolveTarget(document, target)
   if (resolved === null) return unchanged(document)
   const next = edit(resolved.rules, resolved)
   if (next === null) return unchanged(document)
   const isEmpty = next.visibility === undefined && (next.styles === undefined || next.styles.length === 0)
   const written: TargetRules | undefined = isEmpty ? undefined : next
   if (written !== undefined && written.styles !== undefined && written.styles.length === 0) delete written.styles
   const node = resolved.write(written)
   if (node === resolved.node) return unchanged(document)
   return { document: updateNodeById(document, node.id, () => node), touched: [node.id] }
}

/** The rule with every path of its condition in its canonical form, or the rule itself when all are. */
function canonicalRule<Rule extends Visibility | StyleRule>(document: TypstDocument, rule: Rule): Rule {
   const condition = mapCondition(rule.condition, canonicalPathMap(pressOf(document).fields))
   return condition === rule.condition ? rule : { ...rule, condition }
}

function withStyles(current: TargetRules | undefined, styles: StyleRule[]): TargetRules {
   const next: TargetRules = { ...current }
   if (styles.length === 0) delete next.styles
   else next.styles = styles
   return next
}

function isStyleComplete(document: TypstDocument, rule: StyleRule, resolved: ResolvedTarget): boolean {
   return isRuleComplete(pressOf(document).fields, rule, resolved.scope)
}

// ##############
// # OPERATIONS #
// ##############

/** Sets a target's visibility, or shows it always (null). Refused unless the visibility is complete at the
 *  target. Undo: coalesces (typstRuleUndoKind, 'visibility'). */
export function setVisibility(document: TypstDocument, target: RuleTarget, given: Visibility | null): OperationResult {
   const visibility = given === null ? null : canonicalRule(document, given)
   return editTargetRules(document, target, (current, resolved) => {
      if (visibility === null) {
         if (current?.visibility === undefined) return null
         const { visibility: _cleared, ...rest } = current
         return rest
      }
      if (visibility.mode !== 'showWhen' && visibility.mode !== 'hideWhen') return null
      if (!isRuleComplete(pressOf(document).fields, visibility, resolved.visibilityScope)) return null
      return { ...current, visibility }
   })
}

/** Sets the items filter of a table's repeated row range ("Only items where"), the range holding body `row`, or
 *  removes it (null). The range then prints an item only when the filter keeps it and its own visibility shows it.
 *  Refused for a row no repeated range holds, and unless the filter is complete there (it is tested before the
 *  items are numbered: the level reads, the row number and the outline do not). One undo step: coalesces as a
 *  visibility does (typstRuleUndoKind on the 'filter' target, 'visibility'). */
export function setRangeFilter(document: TypstDocument, tableId: NodeId, row: number, filter: Visibility | null): OperationResult {
   const table = findNode(document, tableId)?.node
   if (table?.kind !== 'block' || table.type !== 'table') return unchanged(document)
   const binding = rowBindingAt(table.rowBindings, row)
   if (binding?.repeat === undefined) return unchanged(document)
   return setVisibility(document, { kind: 'filter', nodeId: tableId, row: binding.row }, filter)
}

/** Inserts a complete style rule at `index` of a target's rules. Undo: structural. */
export function insertStyleRule(document: TypstDocument, target: RuleTarget, index: number, given: StyleRule): OperationResult {
   const rule = canonicalRule(document, given)
   return editTargetRules(document, target, (current, resolved) => {
      const styles = current?.styles ?? []
      if (!Number.isInteger(index) || index < 0 || index > styles.length || !isStyleComplete(document, rule, resolved)) return null
      return withStyles(current, [...styles.slice(0, index), rule, ...styles.slice(index)])
   })
}

/** Replaces the style rule at `index` with a complete one. Undo: coalesces (typstRuleUndoKind, 'style:<index>'). */
export function updateStyleRule(document: TypstDocument, target: RuleTarget, index: number, given: StyleRule): OperationResult {
   const rule = canonicalRule(document, given)
   return editTargetRules(document, target, (current, resolved) => {
      const styles = current?.styles ?? []
      if (!Number.isInteger(index) || index < 0 || index >= styles.length || !isStyleComplete(document, rule, resolved)) return null
      if (JSON.stringify(styles[index]) === JSON.stringify(rule)) return null
      const next = styles.slice()
      next[index] = rule
      return withStyles(current, next)
   })
}

/** Removes the style rule at `index`, complete or not. Undo: structural. */
export function removeStyleRule(document: TypstDocument, target: RuleTarget, index: number): OperationResult {
   return editTargetRules(document, target, current => {
      const styles = current?.styles ?? []
      if (!Number.isInteger(index) || index < 0 || index >= styles.length) return null
      return withStyles(current, [...styles.slice(0, index), ...styles.slice(index + 1)])
   })
}

/** Moves a style rule to another place in the order, which decides the color when several match. Undo:
 *  structural. */
export function moveStyleRule(document: TypstDocument, target: RuleTarget, from: number, to: number): OperationResult {
   return editTargetRules(document, target, current => {
      const styles = current?.styles ?? []
      const isIndex = (value: number): boolean => Number.isInteger(value) && value >= 0 && value < styles.length
      if (!isIndex(from) || !isIndex(to) || from === to) return null
      const next = styles.slice()
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return withStyles(current, next)
   })
}

/** Makes [start, end) of one rich text a text range named `range` carrying `rules`, cut at the edges. Refused
 *  for an empty span, a span holding text of another range, a taken id, or rules that are empty or incomplete
 *  at the range. Undo: structural. */
export function markTextRange(
   document: TypstDocument,
   nodeId:   NodeId,
   field:    TextFieldRef,
   start:    number,
   end:      number,
   range:    TextRangeId,
   rules:    TargetRules,
): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node === undefined || !isRangedNode(node) || range.trim() === '') return unchanged(document)
   const content = contentAt(node, field)
   const length = content?.reduce((total, run) => total + run.text.length, 0) ?? 0
   if (content === null || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > length || start >= end) return unchanged(document)
   if (textRangesOf(node).some(entry => entry.id === range)) return unchanged(document)
   let runStart = 0
   for (const run of content) {
      const runEnd = runStart + run.text.length
      if (run.range !== undefined && runStart < end && runEnd > start) return unchanged(document)
      runStart = runEnd
   }
   if (rules.visibility === undefined && (rules.styles === undefined || rules.styles.length === 0)) return unchanged(document)
   const marked = mapInlineContents(node, (candidateContent, candidate) => sameTextField(candidate, field) ? contentWithRange(candidateContent, start, end, range) : candidateContent)
   const next = withTextRanges(marked as typeof node, [...textRangesOf(node), { id: range, rules }])
   const scope = scopeAt(rangeScopeArray(next, range, enclosingArray(document, nodeId)))
   const fields = pressOf(document).fields
   if (rules.visibility !== undefined && !isRuleComplete(fields, rules.visibility, scope)) return unchanged(document)
   if ((rules.styles ?? []).some(rule => !isRuleComplete(fields, rule, scope))) return unchanged(document)
   return { document: updateNodeById(document, nodeId, () => next), touched: [nodeId] }
}

/** Removes a text range: its entry and the name on its runs, which merge again with their neighbours. Undo:
 *  structural. */
export function clearTextRange(document: TypstDocument, nodeId: NodeId, range: TextRangeId): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node === undefined || !isRangedNode(node) || !textRangesOf(node).some(entry => entry.id === range)) return unchanged(document)
   const next = withoutTextRange(node, range)
   return { document: updateNodeById(document, nodeId, () => next), touched: [nodeId] }
}
