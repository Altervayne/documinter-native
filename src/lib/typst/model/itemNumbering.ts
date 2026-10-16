/*
 * Whether a repeat numbers its items: only when something it prints reads the item number of its array (its row
 * number, level or outline), in a chip or in a rule, so a repeat that never shows a number loops without counting. A table's repeated row range looks
 * at its own rows, its looks, and the cells, chips and text ranges inside it; a Repeat or a repeated grid row at
 * its item looks and at every node of its template. The item filter never counts: it runs before the numbering.
 */

// -- Utils Imports --
import { reservedFieldOf } from './dataPath'
import { forEachInlineContent } from './inlineFields'
import { leafBindings } from './leafBlock'
import { childLists } from './nodeIndex'
import { conditionComparisons } from './ruleChecks'
import { nodeRuleSites } from './ruleSites'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { LeafBindings } from './leafBlock'
import type { RepeatSource } from './pressScope'
import type { Condition, TargetRules } from './ruleTypes'
import type { DataPath, FlowNode, ItemRepeat, TableRowBinding } from './types'

// ###########
// # HELPERS #
// ###########

/** The array whose built-in field (row number, level or outline) a path reads, or null. */
function numberedArray(path: DataPath): DataPath | null {
   return reservedFieldOf(path)?.array ?? null
}

function readsRowNumber(condition: Condition, array: DataPath): boolean {
   return conditionComparisons(condition).some(comparison => numberedArray(comparison.path) === array
      || (comparison.operand !== undefined && 'field' in comparison.operand && numberedArray(comparison.operand.field) === array))
}

/** The conditions of a target's rules: its visibility, then its style rules. */
function ruleConditions(rules: TargetRules | undefined): Condition[] {
   if (rules === undefined) return []
   return [...(rules.visibility === undefined ? [] : [rules.visibility.condition]), ...(rules.styles ?? []).map(rule => rule.condition)]
}

/** Every node of a list and of the lists inside it. */
function subtreeNodes(list: readonly FlowNode[]): FlowNode[] {
   return list.flatMap(node => [node, ...childLists(node).flatMap(subtreeNodes)])
}

// ##############
// # PUBLIC API #
// ##############

/** Whether a table's row range reads the row number of the array it repeats over, in a chip or in a rule on or
 *  inside it. `rows` are the table's body rows and `bindings` its model keys, as the emitter holds them. */
export function rangeNumbersItems(rows: readonly InlineContent[][], binding: TableRowBinding, array: DataPath, bindings: LeafBindings): boolean {
   const end = binding.row + (binding.rowCount ?? 1)
   const conditions: Condition[] = (binding.rules?.styles ?? []).map(rule => rule.condition)
   const rangeIds = new Set<string>()
   for (const entry of bindings.cellRules ?? []) {
      if (entry.row < binding.row || entry.row >= end) continue
      conditions.push(...ruleConditions(entry.rules))
   }
   for (const row of rows.slice(binding.row, end)) {
      for (const cell of row) {
         for (const run of cell) {
            if (run.field !== undefined && numberedArray(run.field) === array) return true
            if (run.range !== undefined) rangeIds.add(run.range)
            if (run.field !== undefined) conditions.push(...ruleConditions(run.rules))
         }
      }
   }
   for (const range of bindings.ranges ?? []) {
      if (rangeIds.has(range.id)) conditions.push(...ruleConditions(range.rules))
   }
   return conditions.some(condition => readsRowNumber(condition, array))
}

/** Whether the template of a Repeat or a repeated grid row reads the item number of the array it repeats over: a
 *  chip anywhere in it, a rule of any of its nodes, or an item style rule. */
export function templateNumbersItems(template: readonly FlowNode[], repeat: ItemRepeat): boolean {
   const { array } = repeat
   const conditions: Condition[] = (repeat.itemRules?.styles ?? []).map(rule => rule.condition)
   for (const node of subtreeNodes(template)) {
      let readsChip = false
      forEachInlineContent(node, content => {
         if (content.some(run => run.field !== undefined && numberedArray(run.field) === array)) readsChip = true
      })
      if (readsChip) return true
      for (const site of nodeRuleSites(node)) conditions.push(...ruleConditions(site.rules))
   }
   return conditions.some(condition => readsRowNumber(condition, array))
}

/** Whether a repeat source numbers its items, `node` being the table, Repeat or grid that repeats. */
export function repeatNumbersItems(node: FlowNode, source: RepeatSource): boolean {
   if (node.kind === 'repeat') return templateNumbersItems(node.body, source)
   if (node.kind === 'grid') return templateNumbersItems(node.cells.flatMap(cell => cell.body), source)
   if (node.kind !== 'block' || node.type !== 'table') return false
   const binding = node.rowBindings?.find(candidate => candidate.repeat === source.array)
   return binding !== undefined && rangeNumbersItems(node.richRows ?? [], binding, source.array, leafBindings(node))
}
