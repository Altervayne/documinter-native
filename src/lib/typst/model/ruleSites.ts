/*
 * Every place in the tree that carries rules, with the scope its conditions are tested in. The five targets are
 * a node, a table row range, a table body cell, a chip and a range of text. A repeated row range tests its own
 * visibility on each item before the items are numbered (it decides which items print, and so their numbers),
 * so the row number is out of its reach; its looks, and every cell, chip and range inside it, see the numbered
 * items. A range of text reads the items of the repeat its text sits in, when all of its text sits in one.
 */

// -- Utils Imports --
import { forEachInlineContent } from './inlineFields'
import { walkDocument } from './nodeIndex'
import { repeatedArrayOf, rowBindingAt } from './pressScope'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { RuleScope } from './ruleChecks'
import type { TargetRules, TextRangeId } from './ruleTypes'
import type { TextFieldRef } from './textEdits'
import type { DataPath, FlowNode, NodeId, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Where a rule lives. A chip is addressed by its text field and its UTF-16 offset in it (it is one unit). */
export type RuleTarget =
   | { kind: 'node';  nodeId: NodeId }
   | { kind: 'rows';  nodeId: NodeId; row: number }
   | { kind: 'cell';  nodeId: NodeId; row: number; column: number }
   | { kind: 'chip';  nodeId: NodeId; field: TextFieldRef; offset: number }
   | { kind: 'range'; nodeId: NodeId; range: TextRangeId }

export interface RuleSite {
   target:          RuleTarget
   rules:           TargetRules
   /** The scope the target's style rules are tested in. */
   scope:           RuleScope
   /** The scope its visibility is tested in. */
   visibilityScope: RuleScope
}

// ###########
// # HELPERS #
// ###########

export function sameTextField(first: TextFieldRef, second: TextFieldRef): boolean {
   return JSON.stringify(first) === JSON.stringify(second)
}

/** The rich text of a node at a text field, or null when the node has none there. */
export function contentAt(node: FlowNode, field: TextFieldRef): InlineContent | null {
   let found: InlineContent | null = null
   forEachInlineContent(node, (content, candidate) => {
      if (found === null && sameTextField(candidate, field)) found = content
   })
   return found
}

/** The chip starting at `offset` in a rich text, or null. */
export function chipAt(content: InlineContent, offset: number): InlineRun | null {
   let start = 0
   for (const run of content) {
      if (start === offset && run.field !== undefined) return run
      start += run.text.length
   }
   return null
}

function scopeAt(array: DataPath | null, numbered = true): RuleScope {
   return { array, numbered }
}

/** The array whose items a text range reads: the repeat all of its text sits in, else none. */
export function rangeScopeArray(node: FlowNode, range: TextRangeId): DataPath | null {
   const arrays = new Set<DataPath | null>()
   forEachInlineContent(node, (content, field) => {
      if (content.some(run => run.range === range)) arrays.add(repeatedArrayOf(node, field))
   })
   return arrays.size === 1 ? [...arrays][0] : null
}

/** The ids of the text ranges some run of the node names, in text order. */
export function referencedRanges(node: FlowNode): TextRangeId[] {
   const ids: TextRangeId[] = []
   forEachInlineContent(node, content => {
      for (const run of content) if (run.range !== undefined && !ids.includes(run.range)) ids.push(run.range)
   })
   return ids
}

// #########
// # SITES #
// #########

/** The rule sites of one node (not of the nodes inside it), in order: the node, its row ranges, its cells, then
 *  its chips and text ranges in text order. */
export function nodeRuleSites(node: FlowNode): RuleSite[] {
   if (node.kind === 'break' || node.kind === 'pageNumber') return []
   const sites: RuleSite[] = []
   const add = (target: RuleTarget, rules: TargetRules, scope: RuleScope, visibilityScope: RuleScope = scope): void => {
      sites.push({ target, rules, scope, visibilityScope })
   }
   if (node.rules !== undefined) add({ kind: 'node', nodeId: node.id }, node.rules, scopeAt(null))
   if (node.kind === 'block') {
      for (const binding of node.rowBindings ?? []) {
         if (binding.rules === undefined) continue
         const array = binding.repeat ?? null
         add({ kind: 'rows', nodeId: node.id, row: binding.row }, binding.rules, scopeAt(array), scopeAt(array, array === null))
      }
      for (const cell of node.cellRules ?? []) {
         const array = rowBindingAt(node.rowBindings, cell.row)?.repeat ?? null
         add({ kind: 'cell', nodeId: node.id, row: cell.row, column: cell.column }, cell.rules, scopeAt(array))
      }
   }
   const ranges = node.kind === 'block' || node.kind === 'slot' || node.kind === 'title' ? node.ranges ?? [] : []
   const listed = new Set<TextRangeId>()
   forEachInlineContent(node, (content, field) => {
      let offset = 0
      for (const run of content) {
         if (run.range !== undefined && !listed.has(run.range)) {
            listed.add(run.range)
            const range = ranges.find(entry => entry.id === run.range)
            if (range !== undefined) add({ kind: 'range', nodeId: node.id, range: range.id }, range.rules, scopeAt(rangeScopeArray(node, range.id)))
         }
         if (run.field !== undefined && run.rules !== undefined) {
            add({ kind: 'chip', nodeId: node.id, field, offset }, run.rules, scopeAt(repeatedArrayOf(node, field)))
         }
         offset += run.text.length
      }
   })
   return sites
}

/** Every rule site of the document, masters included, in document order. */
export function documentRuleSites(document: TypstDocument): RuleSite[] {
   const sites: RuleSite[] = []
   walkDocument(document, ({ node }) => { sites.push(...nodeRuleSites(node)) })
   return sites
}
