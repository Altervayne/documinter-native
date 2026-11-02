/*
 * The rules of a document seen from the chrome: each rule with the site it sits on and the part of it it is,
 * the node a target belongs to (a row, a cell, a chip, a range of text belong to their node), a target named
 * in the typographer's words ("Row 4 "Total"", "Cell: row 2, Due date", "Field invoice.due_date"), the rules
 * inside a node grouped by target, and the grouping of the Conditionals panel by target or by field.
 */

// -- Utils Imports --
import { blockKindLabel, kindOfNode } from '../blockKinds'
import { childLists, findNode } from '../model/nodeIndex'
import { valueTypeAt } from '../model/pressFields'
import { conditionComparisons } from '../model/ruleChecks'
import { contentAt, documentRuleSites, nodeRuleSitesIn } from '../model/ruleSites'
import { displayedRowNumber, placeName } from '../press/dataLabels'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { RuleSite, RuleTarget } from '../model/ruleSites'
import type { StyleRule, Visibility } from '../model/ruleTypes'
import type { DataField, DataPath, FlowNode, NodeId, TypstDocument } from '../model/types'
import type { RulePart } from './ruleSubject'
import type { T } from '../../i18n'

// #########
// # TYPES #
// #########

/** One rule of the document where it sits. */
export interface RuleEntry {
   site: RuleSite
   part: Exclude<RulePart, { kind: 'newStyle' }>
   rule: Visibility | StyleRule
}

export interface RuleGroup {
   /** The node id (by target), or the field path, '' for rules missing a field (by field). */
   key:     string
   entries: RuleEntry[]
}

// #############
// # CONSTANTS #
// #############

const LABEL_TEXT_LENGTH = 30

// ###########
// # ENTRIES #
// ###########

function siteEntries(site: RuleSite): RuleEntry[] {
   const entries: RuleEntry[] = []
   if (site.rules.visibility !== undefined) entries.push({ site, part: { kind: 'visibility' }, rule: site.rules.visibility })
   for (const [index, rule] of (site.rules.styles ?? []).entries()) entries.push({ site, part: { kind: 'style', index }, rule })
   return entries
}

/** Every rule of the document, in document order: per target, its visibility then its style rules. */
export function documentRuleEntries(document: TypstDocument): RuleEntry[] {
   return documentRuleSites(document).flatMap(siteEntries)
}

/** The rules of one node of the document and of the rows, cells, chips and ranges inside it. */
export function nodeRuleEntries(document: TypstDocument, node: FlowNode): RuleEntry[] {
   return nodeRuleSitesIn(document, node).flatMap(siteEntries)
}

/** Whether a target is inside its node (a row, a cell, a chip, a range) rather than the node itself or its items (a
 *  repeat's items, a table range's items filter). */
export function isInnerTarget(target: RuleTarget): boolean {
   return target.kind !== 'node' && target.kind !== 'items' && target.kind !== 'filter'
}

/** Two targets are the same place. */
export function sameTarget(first: RuleTarget, second: RuleTarget): boolean {
   return JSON.stringify(first) === JSON.stringify(second)
}

/** The rules inside a node of the document grouped by target, in the node's order: rows, cells, then chips and
 *  ranges. */
export function innerTargetGroups(document: TypstDocument, node: FlowNode): { site: RuleSite; entries: RuleEntry[] }[] {
   return nodeRuleSitesIn(document, node).filter(site => isInnerTarget(site.target)).map(site => ({ site, entries: siteEntries(site) }))
}

/** The nodes of a repeat's template that carry rules, on them or inside them, in reading order, each with its
 *  rules: a Repeat's "Inside this block" lists them. */
export function templateRuleNodes(document: TypstDocument, holder: FlowNode): { node: FlowNode; entries: RuleEntry[] }[] {
   const found: { node: FlowNode; entries: RuleEntry[] }[] = []
   const visit = (list: readonly FlowNode[]): void => {
      for (const node of list) {
         const entries = nodeRuleEntries(document, node)
         if (entries.length > 0) found.push({ node, entries })
         for (const child of childLists(node)) visit(child)
      }
   }
   for (const list of childLists(holder)) visit(list)
   return found
}

/** The fields a rule reads, left and right, first one first. */
export function fieldsOfRule(rule: Visibility | StyleRule): DataPath[] {
   const paths: DataPath[] = []
   for (const comparison of conditionComparisons(rule.condition)) {
      if (!paths.includes(comparison.path)) paths.push(comparison.path)
      const operand = comparison.operand
      if (operand !== undefined && 'field' in operand && !paths.includes(operand.field)) paths.push(operand.field)
   }
   return paths
}

/** The Conditionals panel's groups: by the node a rule's target belongs to, or by each field it reads (a rule
 *  reading a field that is gone goes under '' too), in the order the document first uses them. */
export function groupRuleEntries(fields: readonly DataField[], entries: readonly RuleEntry[], by: 'target' | 'field'): RuleGroup[] {
   const groups: RuleGroup[] = []
   const add = (key: string, entry: RuleEntry): void => {
      let group = groups.find(candidate => candidate.key === key)
      if (group === undefined) {
         group = { key, entries: [] }
         groups.push(group)
      }
      if (!group.entries.includes(entry)) group.entries.push(entry)
   }
   for (const entry of entries) {
      if (by === 'target') {
         add(entry.site.target.nodeId, entry)
         continue
      }
      const paths = fieldsOfRule(entry.rule)
      for (const path of paths) add(valueTypeAt(fields, path) === null ? '' : path, entry)
   }
   return groups
}

// ##########
// # LABELS #
// ##########

function plainText(content: InlineContent): string {
   return content.map(run => (run.field !== undefined ? `{${run.field}}` : run.text)).join('').replace(/\s+/g, ' ').trim()
}

function clipped(text: string): string {
   return text.length > LABEL_TEXT_LENGTH ? `${text.slice(0, LABEL_TEXT_LENGTH).trimEnd()}...` : text
}

/** A node named by its kind and the start of its text. */
export function nodeLabel(node: FlowNode, t: T): string {
   const kind = blockKindLabel(kindOfNode(node), t)
   const name = placeName(node, t)
   return name === kind ? kind : `${kind} "${name}"`
}

/** The text of a range of a node, joined across the runs that name it. */
function rangeText(node: FlowNode, target: Extract<RuleTarget, { kind: 'range' }>): string {
   for (const field of [{ kind: 'richText' }, { kind: 'attribution' }, { kind: 'title' }] as const) {
      const content = contentAt(node, field)
      if (content !== null && content.some(run => run.range === target.range)) return plainText(content.filter(run => run.range === target.range))
   }
   return ''
}

/** A target named in the typographer's words. */
export function targetLabel(document: TypstDocument, target: RuleTarget, t: T): string {
   const node = findNode(document, target.nodeId)?.node
   if (node === undefined) return ''
   switch (target.kind) {
      case 'node':
         return nodeLabel(node, t)
      case 'rows': {
         if (node.kind !== 'block') return ''
         const label = t.typstRuleTargetRow.replace('{row}', String(displayedRowNumber(target.row)))
         const first = (node.richRows?.[target.row] ?? []).map(plainText).find(text => text !== '') ?? ''
         return first === '' ? label : `${label} "${clipped(first)}"`
      }
      case 'cell': {
         if (node.kind !== 'block') return ''
         const header = plainText(node.richHeaders?.[target.column] ?? [])
         return t.typstRuleTargetCell
            .replace('{row}', String(displayedRowNumber(target.row)))
            .replace('{column}', () => (header === '' ? String(target.column + 1) : clipped(header)))
      }
      case 'chip': {
         const content = contentAt(node, target.field) ?? []
         let offset = 0
         const chip = content.find(run => {
            const found = offset === target.offset && run.field !== undefined
            offset += run.text.length
            return found
         })
         return `${t.typstRuleTargetField} ${chip?.field ?? ''}`
      }
      case 'range':
         return `${t.typstRuleTargetText} "${clipped(rangeText(node, target))}"`
      case 'items':
      case 'filter':
         return t.typstItemsLabel
   }
}

/** The node a target belongs to, named for a list of places. */
export function ownerLabel(document: TypstDocument, nodeId: NodeId, t: T): string {
   const node = findNode(document, nodeId)?.node
   return node === undefined ? '' : nodeLabel(node, t)
}
