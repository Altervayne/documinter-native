/*
 * Every place in the tree that carries rules, with the scope its conditions are tested in. The seven targets are
 * a node, a table row range, the items filter of a repeated row range, a table body cell, a chip, a range of text and
 * the items of a Repeat or a repeated grid row. A repeated row range (its filter and its own visibility, together)
 * and a repeat's items test their visibility on each item before the items are numbered (it decides which items print, and so their numbers), so the row number is out of its reach; their
 * looks, and every cell, chip and range inside, see the numbered items. A range of text reads the items of the
 * repeat its text sits in, when all of its text sits in one. Every target of a node inside the template of a Repeat
 * or a repeated grid row reads that repeat's numbered items, unless a row range of its own repeats.
 */

// -- Utils Imports --
import { forEachInlineContent } from './inlineFields'
import { walkDocument } from './nodeIndex'
import { enclosingArray, fieldRepeatSource, rowBindingAt } from './pressScope'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { RuleScope } from './ruleChecks'
import type { TargetRules, TextRangeId } from './ruleTypes'
import type { TextFieldRef } from './textEdits'
import type { DataPath, FlowNode, ItemRepeat, NodeId, TypstDocument } from './types'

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
   /** The per-item rules of a Repeat or of a grid repeating its row: which items print, and their looks. */
   | { kind: 'items'; nodeId: NodeId }
   /** The items filter of a table's repeated row range, named by the range's first row: a visibility only. */
   | { kind: 'filter'; nodeId: NodeId; row: number }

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

/** The array whose items a text range reads: the repeat all of its text sits in, else the one around the node
 *  (`enclosing`, null outside every repeat). */
export function rangeScopeArray(node: FlowNode, range: TextRangeId, enclosing: DataPath | null = null): DataPath | null {
   const arrays = new Set<DataPath | null>()
   forEachInlineContent(node, (content, field) => {
      if (content.some(run => run.range === range)) arrays.add(fieldRepeatSource(node, field)?.array ?? enclosing)
   })
   return arrays.size === 1 ? [...arrays][0] : enclosing
}

/** The ids of the text ranges some run of the node names, in text order. */
export function referencedRanges(node: FlowNode): TextRangeId[] {
   const ids: TextRangeId[] = []
   forEachInlineContent(node, content => {
      for (const run of content) if (run.range !== undefined && !ids.includes(run.range)) ids.push(run.range)
   })
   return ids
}

/** The array and item rules of a node that repeats its template: a Repeat (whose array may not be chosen yet) or
 *  a grid repeating its row. Null for any other node. */
export function itemRepeatOf(node: FlowNode): Partial<ItemRepeat> | null {
   if (node.kind === 'repeat') return node
   if (node.kind === 'grid' && node.repeat !== undefined) return node.repeat
   return null
}

// #########
// # SITES #
// #########

/** The rule sites of one node (not of the nodes inside it), in order: the node, its items, its row ranges (each
 *  one's filter first), its cells, then its chips and text ranges in text order. `enclosing` is the array the templates around the node repeat over
 *  (null outside every template, pressScope.ts enclosingArray). */
export function nodeRuleSites(node: FlowNode, enclosing: DataPath | null = null): RuleSite[] {
   if (node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return []
   const sites: RuleSite[] = []
   const add = (target: RuleTarget, rules: TargetRules, scope: RuleScope, visibilityScope: RuleScope = scope): void => {
      sites.push({ target, rules, scope, visibilityScope })
   }
   if (node.rules !== undefined) add({ kind: 'node', nodeId: node.id }, node.rules, scopeAt(enclosing))
   const items = itemRepeatOf(node)
   if (items?.itemRules !== undefined) {
      const array = items.array ?? enclosing
      add({ kind: 'items', nodeId: node.id }, items.itemRules, scopeAt(array), scopeAt(array, items.array === undefined))
   }
   if (node.kind === 'block') {
      for (const binding of node.rowBindings ?? []) {
         const array = binding.repeat ?? enclosing
         if (binding.filter !== undefined && binding.repeat !== undefined) {
            add({ kind: 'filter', nodeId: node.id, row: binding.row }, { visibility: binding.filter }, scopeAt(array, false))
         }
         if (binding.rules === undefined) continue
         add({ kind: 'rows', nodeId: node.id, row: binding.row }, binding.rules, scopeAt(array), scopeAt(array, binding.repeat === undefined))
      }
      for (const cell of node.cellRules ?? []) {
         const array = rowBindingAt(node.rowBindings, cell.row)?.repeat ?? enclosing
         add({ kind: 'cell', nodeId: node.id, row: cell.row, column: cell.column }, cell.rules, scopeAt(array))
      }
   }
   const ranges = node.kind === 'block' || node.kind === 'title' ? node.ranges ?? [] : []
   const listed = new Set<TextRangeId>()
   forEachInlineContent(node, (content, field) => {
      let offset = 0
      for (const run of content) {
         if (run.range !== undefined && !listed.has(run.range)) {
            listed.add(run.range)
            const range = ranges.find(entry => entry.id === run.range)
            if (range !== undefined) add({ kind: 'range', nodeId: node.id, range: range.id }, range.rules, scopeAt(rangeScopeArray(node, range.id, enclosing)))
         }
         if (run.field !== undefined && run.rules !== undefined) {
            add({ kind: 'chip', nodeId: node.id, field, offset }, run.rules, scopeAt(fieldRepeatSource(node, field)?.array ?? enclosing))
         }
         offset += run.text.length
      }
   })
   return sites
}

/** The rule sites of a node of the document, each in the scope the node sits in. */
export function nodeRuleSitesIn(document: TypstDocument, node: FlowNode): RuleSite[] {
   return nodeRuleSites(node, enclosingArray(document, node.id))
}

/** Every rule site of the document, masters included, in document order. */
export function documentRuleSites(document: TypstDocument): RuleSite[] {
   const sites: RuleSite[] = []
   walkDocument(document, ({ node }) => { sites.push(...nodeRuleSitesIn(document, node)) })
   return sites
}
