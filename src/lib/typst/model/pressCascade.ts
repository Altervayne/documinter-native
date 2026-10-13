/*
 * The places a data path is written in the tree: chips in rich text, the array of every repeat (a table row
 * binding, a Repeat, a repeated grid row), and the conditions of every rule (on nodes, row ranges, cells, chips,
 * text ranges and a repeat's items). One mapper rewrites them all, so renaming a field reaches every copy of its
 * path in one step, masters included. Deleting removes chips and repeats only: a chip removed from its text lets
 * the runs around it merge again, a row binding left with neither a repeat nor rules is dropped, a Repeat keeps
 * its template with no array, and a grid stops repeating. A condition is rewritten by a rename and never by a delete: a comparison
 * on a deleted field stays, flagged incomplete on read, since dropping it would silently widen or narrow its rule.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { mapInlineContents, rewriteNodes } from './inlineFields'
import { walkDocument } from './nodeIndex'
import { nodeRuleSites } from './ruleSites'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { RuleTarget } from './ruleSites'
import type {
   CellRules, Comparison, ComparisonGroup, Condition, ConditionTerm, StyleRule, TargetRules, TextRange, Visibility,
} from './ruleTypes'
import type { BlockNode, DataPath, FlowNode, GridNode, NodeId, RepeatNode, TableRowBinding, TypstDocument } from './types'

/** The new path, the same path to keep it, or null to remove what holds it. */
export type PathMap = (path: DataPath) => DataPath | null

export type FieldUsageKind = 'chip' | 'repeat' | 'visibility' | 'style'

export interface FieldUsage {
   nodeId:  NodeId
   kind:    FieldUsageKind
   path:    DataPath
   /** The rule's target, for a visibility or a style usage. */
   target?: RuleTarget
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

function mapBinding(binding: TableRowBinding, mapPath: PathMap): TableRowBinding | null {
   const repeat = binding.repeat === undefined ? undefined : mapPath(binding.repeat) ?? undefined
   const rules = binding.rules === undefined ? undefined : mapTargetRules(binding.rules, mapPath)
   if (repeat === binding.repeat && rules === binding.rules) return binding
   if (repeat === undefined && rules === undefined) return null
   const next: TableRowBinding = { row: binding.row }
   if (binding.rowCount !== undefined) next.rowCount = binding.rowCount
   if (repeat !== undefined) next.repeat = repeat
   if (rules !== undefined) next.rules = rules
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
   if (node.kind === 'break' || node.kind === 'pageNumber' || node.rules === undefined) return node
   const rules = mapTargetRules(node.rules, mapPath)
   return rules === node.rules ? node : { ...node, rules }
}

/** One node with every path it holds itself mapped (not its children's). The node itself when none
 *  changes. */
export function mapNodePaths(node: FlowNode, mapPath: PathMap): FlowNode {
   let next = mapInlineContents(node, content => mapRuns(content, mapPath))
   next = mapNodeRules(next, mapPath)
   if (next.kind === 'block') next = mapCellRules(mapBindings(next, mapPath), mapPath)
   if (next.kind === 'repeat') next = mapRepeatNode(next, mapPath)
   if (next.kind === 'grid') next = mapGridRepeat(next, mapPath)
   return mapRanges(next, mapPath)
}

/** Every path in the document mapped. `touched` lists the nodes that changed. */
export function mapDocumentPaths(document: TypstDocument, mapPath: PathMap): { document: TypstDocument; touched: NodeId[] } {
   return rewriteNodes(document, node => mapNodePaths(node, mapPath))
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

/** Every place a path matching `matches` is written, in document order. */
export function pathUsages(document: TypstDocument, matches: (path: DataPath) => boolean): FieldUsage[] {
   const usages: FieldUsage[] = []
   walkDocument(document, ({ node }) => {
      const record = (kind: FieldUsageKind, path: DataPath, target?: RuleTarget): void => {
         if (matches(path)) usages.push({ nodeId: node.id, kind, path, ...(target === undefined ? {} : { target }) })
      }
      mapInlineContents(node, content => {
         for (const run of content) if (run.field !== undefined) record('chip', run.field)
         return content
      })
      if (node.kind === 'block') {
         for (const binding of node.rowBindings ?? []) if (binding.repeat !== undefined) record('repeat', binding.repeat)
      }
      if (node.kind === 'repeat' && node.array !== undefined) record('repeat', node.array)
      if (node.kind === 'grid' && node.repeat !== undefined) record('repeat', node.repeat.array)
      for (const site of nodeRuleSites(node)) {
         if (site.rules.visibility !== undefined) {
            for (const path of conditionPaths(site.rules.visibility.condition)) record('visibility', path, site.target)
         }
         for (const rule of site.rules.styles ?? []) {
            for (const path of conditionPaths(rule.condition)) record('style', path, site.target)
         }
      }
   })
   return usages
}
