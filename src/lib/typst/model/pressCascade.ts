/*
 * The places a data path is written in the tree: chips in rich text, the array of every repeat (a table row binding, a
 * Repeat, a repeated grid row), the conditions of every rule (on nodes, row ranges and their items filters, cells,
 * chips, text ranges and a repeat's items), and the property bindings (a frame's fill read from the data,
 * propertyFrom.ts). One mapper rewrites them all, so renaming a field reaches every copy of its path in one step,
 * masters included. Deleting removes chips, repeats and bindings: a chip removed from its text lets the runs around it
 * merge again, a row binding left with neither a repeat nor rules is dropped, a range that stops repeating loses its
 * items filter and its rows' bindings, a tree range whose child array goes (or leaves the items of the array it
 * repeats over) stops nesting, its tree settings with it, a Repeat keeps its template with no array, a grid stops
 * repeating, and a property loses its binding and prints its own value again. A condition is rewritten by a rename and
 * never by a delete: a comparison on a deleted field stays, flagged incomplete on read, since dropping it would
 * silently widen or narrow its rule. A change of a field's type keeps its bindings the same way (`keepBindings`): a
 * binding reading a field that is no longer of its type stays, flagged on read, and prints the fallback.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { canonicalPath } from './dataPath'
import { mapInlineContents, rewriteNodes } from './inlineFields'
import { walkDocument, walkNodes } from './nodeIndex'
import { mapNodeBindings, mapStylesBindings, nodeBindings } from './propertyFrom'
import { nodeRuleSites } from './ruleSites'
import { nestedChildKey, withoutTree } from './treeBinding'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { BoundProperty } from './propertyFrom'
import type { RuleTarget } from './ruleSites'
import type {
   CellRules, Comparison, ComparisonGroup, Condition, ConditionTerm, StyleRule, TargetRules, TextRange, Visibility,
} from './ruleTypes'
import type { BlockNode, DataField, DataPath, FlowNode, GridNode, NodeId, OperationResult, RepeatNode, TableRowBinding, TypstDocument } from './types'

/** The new path, the same path to keep it, or null to remove what holds it. */
export type PathMap = (path: DataPath) => DataPath | null

/** `nested` is a tree range's child array ('lines[].sub_lines'), written beside the repeat it nests under. */
export type FieldUsageKind = 'chip' | 'repeat' | 'nested' | 'visibility' | 'style' | 'property'

export interface FieldUsage {
   /** The node writing the path; for a grid cell's binding, the grid; null for the accent, which the styles hold. */
   nodeId:    NodeId | null
   kind:      FieldUsageKind
   path:      DataPath
   /** The rule's target, for a visibility or a style usage. */
   target?:   RuleTarget
   /** The property read, for a property usage. */
   property?: BoundProperty
   /** The grid cell holding the binding, for a cell's fill. */
   cellId?:   NodeId
   /** The first row of the range holding the binding, for a repeated row's color. */
   row?:      number
}

/** The map writing every path in its canonical form, the one stored (dataPath.ts canonicalPath). */
export function canonicalPathMap(fields: readonly DataField[]): PathMap {
   return path => canonicalPath(fields, path)
}

export interface PathMapOptions {
   /** Bindings are renamed like conditions and never removed: a change of type keeps them, flagged on read. */
   keepBindings?: boolean
}

// ##############
// # CONDITIONS #
// ##############

/** A path a condition keeps: renamed, or itself when the map would remove it. */
function renamedPath(path: DataPath, mapPath: PathMap): DataPath {
   return mapPath(path) ?? path
}

function mapComparison(comparison: Comparison, mapPath: PathMap): Comparison {
   const path = renamedPath(comparison.path, mapPath)
   const operand = comparison.operand !== undefined && 'field' in comparison.operand
      ? renamedPath(comparison.operand.field, mapPath)
      : undefined
   const operandChanged = operand !== undefined && comparison.operand !== undefined && 'field' in comparison.operand && operand !== comparison.operand.field
   if (path === comparison.path && !operandChanged) return comparison
   const next: Comparison = { ...comparison, path }
   if (operandChanged) next.operand = { field: operand }
   return next
}

function mapTerm(term: ConditionTerm, mapPath: PathMap): ConditionTerm {
   if (!('comparisons' in term)) return mapComparison(term, mapPath)
   const comparisons = term.comparisons.map(comparison => mapComparison(comparison, mapPath))
   return comparisons.every((comparison, index) => comparison === term.comparisons[index]) ? term : { ...term, comparisons } satisfies ComparisonGroup
}

/** The condition with its paths renamed by `mapPath`, or the condition itself when none changes. */
export function mapCondition(condition: Condition, mapPath: PathMap): Condition {
   const terms = condition.terms.map(term => mapTerm(term, mapPath))
   return terms.every((term, index) => term === condition.terms[index]) ? condition : { ...condition, terms }
}

/** The rules with every condition's paths renamed, or the rules themselves when none changes. */
export function mapTargetRules(rules: TargetRules, mapPath: PathMap): TargetRules {
   let visibility: Visibility | undefined = rules.visibility
   if (visibility !== undefined) {
      const condition = mapCondition(visibility.condition, mapPath)
      if (condition !== visibility.condition) visibility = { ...visibility, condition }
   }
   let styles: StyleRule[] | undefined = rules.styles
   if (styles !== undefined) {
      const mapped = styles.map(rule => {
         const condition = mapCondition(rule.condition, mapPath)
         return condition === rule.condition ? rule : { ...rule, condition }
      })
      if (mapped.some((rule, index) => rule !== styles?.[index])) styles = mapped
   }
   if (visibility === rules.visibility && styles === rules.styles) return rules
   return { ...rules, ...(visibility === undefined ? {} : { visibility }), ...(styles === undefined ? {} : { styles }) }
}

// ################
// # TREE MAPPING #
// ################

function mapRuns(content: InlineContent, mapPath: PathMap): InlineContent {
   let changed = false
   const runs: InlineRun[] = []
   for (const run of content) {
      if (run.field === undefined) {
         runs.push(run)
         continue
      }
      const mapped = mapPath(run.field)
      const rules = run.rules === undefined ? undefined : mapTargetRules(run.rules, mapPath)
      if (mapped === run.field && rules === run.rules) {
         runs.push(run)
         continue
      }
      changed = true
      if (mapped === null) continue
      const next: InlineRun = { ...run, field: mapped }
      if (rules !== undefined) next.rules = rules
      runs.push(next)
   }
   return changed ? mergeRuns(runs) : content
}

/** A visibility with its condition's paths renamed, or the visibility itself when none changes. */
function mapVisibility(visibility: Visibility, mapPath: PathMap): Visibility {
   const condition = mapCondition(visibility.condition, mapPath)
   return condition === visibility.condition ? visibility : { ...visibility, condition }
}

/** A binding with its paths mapped. A tree goes, its settings with it, when its child array goes or no longer sits
 *  directly under the items of the array the range repeats over; the items filter, the rows' text color
 *  and their bindings go with the repeat. */
function mapBinding(binding: TableRowBinding, mapPath: PathMap): TableRowBinding | null {
   const repeat = binding.repeat === undefined ? undefined : mapPath(binding.repeat) ?? undefined
   const rules = binding.rules === undefined ? undefined : mapTargetRules(binding.rules, mapPath)
   const filter = binding.filter === undefined || repeat === undefined ? undefined : mapVisibility(binding.filter, mapPath)
   const mappedNested = binding.nested === undefined ? undefined : mapPath(binding.nested) ?? undefined
   const moved = mappedNested !== binding.nested || repeat !== binding.repeat
   // A tree that already did not fit is validate's to clear and report; the map only takes one it breaks.
   const nested = moved && nestedChildKey(repeat, mappedNested) === null ? undefined : mappedNested
   if (repeat === binding.repeat && rules === binding.rules && nested === binding.nested && filter === binding.filter) return binding
   if (repeat === undefined && rules === undefined) return null
   const { repeat: _repeat, rules: _rules, filter: _filter, color, from, ...kept } = nested === undefined ? withoutTree(binding) : binding
   const next: TableRowBinding = kept
   if (repeat !== undefined && color !== undefined) next.color = color
   if (repeat !== undefined && from !== undefined) next.from = from
   if (repeat !== undefined) next.repeat = repeat
   if (rules !== undefined) next.rules = rules
   if (filter !== undefined) next.filter = filter
   if (nested !== undefined) next.nested = nested
   return next
}

function mapBindings(node: BlockNode, mapPath: PathMap): BlockNode {
   if (node.rowBindings === undefined) return node
   let changed = false
   const bindings: TableRowBinding[] = []
   for (const binding of node.rowBindings) {
      const mapped = mapBinding(binding, mapPath)
      if (mapped !== binding) changed = true
      if (mapped !== null) bindings.push(mapped)
   }
   if (!changed) return node
   const { rowBindings: _previous, ...rest } = node
   return bindings.length === 0 ? rest : { ...rest, rowBindings: bindings }
}

function mapCellRules(node: BlockNode, mapPath: PathMap): BlockNode {
   if (node.cellRules === undefined) return node
   const cellRules = node.cellRules.map((entry): CellRules => {
      const rules = mapTargetRules(entry.rules, mapPath)
      return rules === entry.rules ? entry : { ...entry, rules }
   })
   return cellRules.every((entry, index) => entry === node.cellRules?.[index]) ? node : { ...node, cellRules }
}

function mapRanges(node: FlowNode, mapPath: PathMap): FlowNode {
   if ((node.kind !== 'block' && node.kind !== 'title') || node.ranges === undefined) return node
   const current = node.ranges
   const ranges = current.map((range): TextRange => {
      const rules = mapTargetRules(range.rules, mapPath)
      return rules === range.rules ? range : { ...range, rules }
   })
   return ranges.every((range, index) => range === current[index]) ? node : { ...node, ranges }
}

function mapRepeatNode(node: RepeatNode, mapPath: PathMap): RepeatNode {
   const array = node.array === undefined ? undefined : mapPath(node.array) ?? undefined
   const itemRules = node.itemRules === undefined ? undefined : mapTargetRules(node.itemRules, mapPath)
   if (array === node.array && itemRules === node.itemRules) return node
   const { array: _array, itemRules: _itemRules, ...rest } = node
   return { ...rest, ...(array === undefined ? {} : { array }), ...(itemRules === undefined ? {} : { itemRules }) }
}

function mapGridRepeat(node: GridNode, mapPath: PathMap): GridNode {
   if (node.repeat === undefined) return node
   const array = mapPath(node.repeat.array)
   const itemRules = node.repeat.itemRules === undefined ? undefined : mapTargetRules(node.repeat.itemRules, mapPath)
   if (array === node.repeat.array && itemRules === node.repeat.itemRules) return node
   const { repeat: _stopped, ...rest } = node
   if (array === null) return rest
   return { ...rest, repeat: { array, ...(itemRules === undefined ? {} : { itemRules }) } }
}

function mapNodeRules(node: FlowNode, mapPath: PathMap): FlowNode {
   if (node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber' || node.rules === undefined) return node
   const rules = mapTargetRules(node.rules, mapPath)
   return rules === node.rules ? node : { ...node, rules }
}

function mapBindingPath(path: DataPath, mapPath: PathMap, options: PathMapOptions): DataPath | null {
   return options.keepBindings === true ? renamedPath(path, mapPath) : mapPath(path)
}

/** One node with every path it holds itself mapped (not its children's). The node itself when none
 *  changes. */
export function mapNodePaths(node: FlowNode, mapPath: PathMap, options: PathMapOptions = {}): FlowNode {
   let next = mapInlineContents(node, content => mapRuns(content, mapPath))
   next = mapNodeRules(next, mapPath)
   if (next.kind === 'block') next = mapCellRules(mapBindings(next, mapPath), mapPath)
   if (next.kind === 'repeat') next = mapRepeatNode(next, mapPath)
   if (next.kind === 'grid') next = mapGridRepeat(next, mapPath)
   next = mapNodeBindings(next, binding => mapBindingPath(binding.path, mapPath, options))
   return mapRanges(next, mapPath)
}

function treeRangeCount(document: TypstDocument): number {
   let count = 0
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block') count += (node.rowBindings ?? []).filter(binding => binding.nested !== undefined).length
   })
   return count
}

/** `result` with how many of the tree ranges of `before` it stopped (`stoppedNesting`), for the step's toast. */
export function withStoppedNesting(before: TypstDocument, result: OperationResult): OperationResult {
   const stopped = treeRangeCount(before) - treeRangeCount(result.document)
   return stopped > 0 ? { ...result, stoppedNesting: stopped } : result
}

/** Every path in the document mapped, the accent's binding included. `touched` lists the nodes that changed. */
export function mapDocumentPaths(document: TypstDocument, mapPath: PathMap, options: PathMapOptions = {}): { document: TypstDocument; touched: NodeId[] } {
   const mapped = rewriteNodes(document, node => mapNodePaths(node, mapPath, options))
   const styles = mapStylesBindings(document.styles, path => mapBindingPath(path, mapPath, options))
   return styles === document.styles ? mapped : { ...mapped, document: { ...mapped.document, styles } }
}

/** Every table range nesting through the recursive field at `path` made flat again, its tree settings gone with it
 *  (the field stopped being recursive). `touched` lists the tables that changed. */
export function stopNestingThrough(document: TypstDocument, path: DataPath): { document: TypstDocument; touched: NodeId[] } {
   return rewriteNodes(document, node => {
      if (node.kind !== 'block' || node.rowBindings === undefined || !node.rowBindings.some(binding => binding.nested === path)) return node
      return { ...node, rowBindings: node.rowBindings.map(binding => (binding.nested === path ? withoutTree(binding) : binding)) }
   })
}

// ##########
// # USAGES #
// ##########

function conditionPaths(condition: Condition): DataPath[] {
   const paths: DataPath[] = []
   for (const term of condition.terms) {
      for (const comparison of 'comparisons' in term ? term.comparisons : [term]) {
         paths.push(comparison.path)
         if (comparison.operand !== undefined && 'field' in comparison.operand) paths.push(comparison.operand.field)
      }
   }
   return paths
}

/** Every place a path matching `matches` is written: the styles, the nodes in document order, then the trees of
 *  `extra` (nodes written in place of the document's own, such as the last good versions of quarantined nodes). */
export function pathUsages(document: TypstDocument, matches: (path: DataPath) => boolean, extra: readonly FlowNode[] = []): FieldUsage[] {
   const usages: FieldUsage[] = []
   const collect = (node: FlowNode): void => {
      const record = (kind: FieldUsageKind, path: DataPath, target?: RuleTarget): void => {
         if (matches(path)) usages.push({ nodeId: node.id, kind, path, ...(target === undefined ? {} : { target }) })
      }
      mapInlineContents(node, content => {
         for (const run of content) if (run.field !== undefined) record('chip', run.field)
         return content
      })
      if (node.kind === 'block') {
         for (const binding of node.rowBindings ?? []) {
            if (binding.repeat !== undefined) record('repeat', binding.repeat)
            if (binding.nested !== undefined) record('nested', binding.nested)
         }
      }
      if (node.kind === 'repeat' && node.array !== undefined) record('repeat', node.array)
      if (node.kind === 'grid' && node.repeat !== undefined) record('repeat', node.repeat.array)
      for (const binding of nodeBindings(node)) {
         if (!matches(binding.path)) continue
         usages.push({ nodeId: node.id, kind: 'property', path: binding.path, property: binding.property, ...(binding.cellId === undefined ? {} : { cellId: binding.cellId }), ...(binding.row === undefined ? {} : { row: binding.row }) })
      }
      for (const site of nodeRuleSites(node)) {
         if (site.rules.visibility !== undefined) {
            for (const path of conditionPaths(site.rules.visibility.condition)) record('visibility', path, site.target)
         }
         for (const rule of site.rules.styles ?? []) {
            for (const path of conditionPaths(rule.condition)) record('style', path, site.target)
         }
      }
   }
   const accent = document.styles.from?.accent
   if (accent !== undefined && matches(accent)) usages.push({ nodeId: null, kind: 'property', path: accent, property: 'accent' })
   walkDocument(document, ({ node }) => collect(node))
   for (const root of extra) walkNodes([root], { kind: 'flow' }, [], 'flow', ({ node }) => collect(node))
   return usages
}
