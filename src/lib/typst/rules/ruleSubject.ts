/*
 * What the rule builder edits: a subject (a target of the tree, or a span of text that becomes a text range with
 * its first rule) and a part of it (its visibility, one of its style rules, or a new style rule). Writing a rule
 * goes through the model's rule operations, and creates what the target needs on the way: a static row gets a
 * binding carrying the rules, a span of text becomes a range. Every step is a pure function of the document, so
 * a commit that runs twice gives the same result, and the address the rule has once written is known up front.
 */

// -- Utils Imports --
import { findNode } from '../model/nodeIndex'
import { unchanged } from '../model/pressLayer'
import { enclosingArray, fieldRepeatSource, rowBindingAt } from '../model/pressScope'
import { insertStyleRule, markTextRange, removeStyleRule, setVisibility, updateStyleRule } from '../model/ruleOperations'
import { chipAt, contentAt, itemRepeatOf, rangeScopeArray } from '../model/ruleSites'
import { setRowBinding, tableAt } from '../model/bindingOperations'
import { textRangesOf } from '../model/textRanges'
import { TYPST_STRUCTURE_UNDO_KIND, typstRuleUndoKind } from '../model/undoKinds'

// -- Type Imports --
import type { RuleScope } from '../model/ruleChecks'
import type { RuleSite, RuleTarget } from '../model/ruleSites'
import type { StyleRule, TargetRules, TextRangeId, Visibility } from '../model/ruleTypes'
import type { TextFieldRef } from '../model/textEdits'
import type { NodeId, OperationResult, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** A span of text in one rich text, [start, end) in UTF-16 units, to become a text range. */
export interface TextSpan {
   nodeId: NodeId
   field:  TextFieldRef
   start:  number
   end:    number
}

export type RuleSubject =
   | { kind: 'target'; target: RuleTarget }
   | { kind: 'span'; span: TextSpan }

export type RulePart =
   | { kind: 'visibility' }
   | { kind: 'style'; index: number }
   | { kind: 'newStyle' }

export interface RuleWrite {
   result:  OperationResult
   /** Where the rule sits once written. */
   subject: RuleSubject
   part:    RulePart
}

// #############
// # CONSTANTS #
// #############

const RANGE_ID_PREFIX = 'range-'

// ###########
// # READING #
// ###########

/** A row target named by the first row of the binding holding it, the row its rules are stored under. */
export function rowTarget(document: TypstDocument, nodeId: NodeId, row: number): RuleTarget {
   const binding = rowBindingAt(tableAt(document, nodeId)?.rowBindings, row)
   return { kind: 'rows', nodeId, row: binding?.row ?? row }
}

export function subjectNodeId(subject: RuleSubject): NodeId {
   return subject.kind === 'target' ? subject.target.nodeId : subject.span.nodeId
}

/** The table holding the subject by a row or column index (a row range, a body cell, a chip or a span of text in a
 *  cell or a header cell), or null when it is addressed some other way. */
export function indexedTableOf(subject: RuleSubject): NodeId | null {
   if (subject.kind === 'target' && (subject.target.kind === 'rows' || subject.target.kind === 'cell')) return subject.target.nodeId
   const field = subject.kind === 'span' ? subject.span.field : subject.target.kind === 'chip' ? subject.target.field : null
   return field !== null && (field.kind === 'tableCell' || field.kind === 'tableHeader') ? subjectNodeId(subject) : null
}

function scopeAt(array: string | null, numbered = true): RuleScope {
   return { array, numbered }
}

/** The subject as a rule site: its rules now and the scopes they are tested in, or null when it is gone (a
 *  node deleted, a chip edited away). A span, or a row with no binding yet, has no rules. */
export function subjectSite(document: TypstDocument, subject: RuleSubject): RuleSite | null {
   const node = findNode(document, subjectNodeId(subject))?.node
   if (node === undefined || node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return null
   const site = (target: RuleTarget, rules: TargetRules | undefined, scope: RuleScope, visibilityScope: RuleScope = scope): RuleSite => ({ target, rules: rules ?? {}, scope, visibilityScope })
   const enclosing = enclosingArray(document, node.id)
   if (subject.kind === 'span') {
      const { span } = subject
      if (contentAt(node, span.field) === null) return null
      return site({ kind: 'range', nodeId: span.nodeId, range: '' }, undefined, scopeAt(fieldRepeatSource(node, span.field)?.array ?? enclosing))
   }
   const { target } = subject
   switch (target.kind) {
      case 'node':
         return site(target, node.rules, scopeAt(enclosing))
      case 'items': {
         const items = itemRepeatOf(node)
         if (items === null) return null
         const array = items.array ?? enclosing
         return site(target, items.itemRules, scopeAt(array), scopeAt(array, items.array === undefined))
      }
      case 'rows': {
         if (node.kind !== 'block' || node.type !== 'table' || target.row >= (node.richRows?.length ?? 0)) return null
         const binding = node.rowBindings?.find(candidate => candidate.row === target.row)
         const array = binding?.repeat ?? enclosing
         return site(target, binding?.rules, scopeAt(array), scopeAt(array, binding?.repeat === undefined))
      }
      case 'filter': {
         if (node.kind !== 'block' || node.type !== 'table') return null
         const binding = node.rowBindings?.find(candidate => candidate.row === target.row)
         if (binding?.repeat === undefined) return null
         return site(target, binding.filter === undefined ? undefined : { visibility: binding.filter }, scopeAt(binding.repeat, false))
      }
      case 'cell': {
         if (node.kind !== 'block' || node.type !== 'table' || node.richRows?.[target.row]?.[target.column] === undefined) return null
         const entry = node.cellRules?.find(candidate => candidate.row === target.row && candidate.column === target.column)
         return site(target, entry?.rules, scopeAt(rowBindingAt(node.rowBindings, target.row)?.repeat ?? enclosing))
      }
      case 'chip': {
         const content = contentAt(node, target.field)
         const chip = content === null ? null : chipAt(content, target.offset)
         return chip === null ? null : site(target, chip.rules, scopeAt(fieldRepeatSource(node, target.field)?.array ?? enclosing))
      }
      case 'range': {
         const entry = textRangesOf(node).find(candidate => candidate.id === target.range)
         return entry === undefined ? null : site(target, entry.rules, scopeAt(rangeScopeArray(node, target.range, enclosing)))
      }
   }
}

/** The rule a part names now, or null (a new style rule, or one that is gone). */
export function ruleOfPart(document: TypstDocument, subject: RuleSubject, part: RulePart): Visibility | StyleRule | null {
   const rules = subjectSite(document, subject)?.rules
   if (rules === undefined) return null
   if (part.kind === 'visibility') return rules.visibility ?? null
   if (part.kind === 'style') return rules.styles?.[part.index] ?? null
   return null
}

/** The scope a part's rule is tested in. */
export function partScope(site: RuleSite, part: RulePart): RuleScope {
   return part.kind === 'visibility' ? site.visibilityScope : site.scope
}

// ###########
// # WRITING #
// ###########

/** The first free range id of a node. */
export function nextRangeId(document: TypstDocument, nodeId: NodeId): TextRangeId {
   const node = findNode(document, nodeId)?.node
   const taken = new Set(node === undefined ? [] : textRangesOf(node).map(range => range.id))
   let index = 1
   while (taken.has(`${RANGE_ID_PREFIX}${index}`)) index += 1
   return `${RANGE_ID_PREFIX}${index}`
}

function isVisibility(rule: Visibility | StyleRule): rule is Visibility {
   return 'mode' in rule
}

/** Writes a complete rule at a subject's part. Refused (the document unchanged) for a rule the model does not
 *  take there. */
export function writeRule(document: TypstDocument, subject: RuleSubject, part: RulePart, rule: Visibility | StyleRule): RuleWrite {
   const refused: RuleWrite = { result: unchanged(document), subject, part }
   if (subject.kind === 'span') {
      const { span } = subject
      const range = nextRangeId(document, span.nodeId)
      const rules: TargetRules = isVisibility(rule) ? { visibility: rule } : { styles: [rule] }
      const result = markTextRange(document, span.nodeId, span.field, span.start, span.end, range, rules)
      return {
         result,
         subject: { kind: 'target', target: { kind: 'range', nodeId: span.nodeId, range } },
         part:    isVisibility(rule) ? { kind: 'visibility' } : { kind: 'style', index: 0 },
      }
   }
   const { target } = subject
   const site = subjectSite(document, subject)
   if (site === null) return refused
   if (target.kind === 'rows' && tableAt(document, target.nodeId)?.rowBindings?.some(binding => binding.row === target.row) !== true) {
      const rules: TargetRules = isVisibility(rule) ? { visibility: rule } : { styles: [rule] }
      return {
         result: setRowBinding(document, target.nodeId, { row: target.row, rules }),
         subject,
         part:   isVisibility(rule) ? { kind: 'visibility' } : { kind: 'style', index: 0 },
      }
   }
   if (part.kind === 'visibility') {
      return isVisibility(rule) ? { result: setVisibility(document, target, rule), subject, part } : refused
   }
   if (isVisibility(rule)) return refused
   if (part.kind === 'style') return { result: updateStyleRule(document, target, part.index, rule), subject, part }
   const index = site.rules.styles?.length ?? 0
   return { result: insertStyleRule(document, target, index, rule), subject, part: { kind: 'style', index } }
}

/** Removes a part's rule; a target left with no rule loses its rules (a row binding with no repeat, a range). */
export function removeRule(document: TypstDocument, subject: RuleSubject, part: RulePart): OperationResult {
   if (subject.kind === 'span' || part.kind === 'newStyle') return unchanged(document)
   if (part.kind === 'visibility') return setVisibility(document, subject.target, null)
   return removeStyleRule(document, subject.target, part.index)
}

/** How a write is recorded in the undo history: a visibility or a style rule already there coalesces with its
 *  own edits; anything that adds a rule is a step of its own. */
export function writeUndoKind(document: TypstDocument, subject: RuleSubject, part: RulePart): { kind: string; coalesce: boolean } {
   const structural = { kind: TYPST_STRUCTURE_UNDO_KIND, coalesce: false }
   if (subject.kind === 'span' || part.kind === 'newStyle') return structural
   const target = subject.target
   if (target.kind === 'rows' && tableAt(document, target.nodeId)?.rowBindings?.some(binding => binding.row === target.row) !== true) return structural
   if (part.kind === 'visibility') return { kind: typstRuleUndoKind(target, 'visibility'), coalesce: true }
   return { kind: typstRuleUndoKind(target, `style:${part.index}`), coalesce: true }
}
