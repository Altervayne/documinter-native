import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import { setRowBinding } from './bindingOperations'
import { buildPressFixture, compare, shownWhenPresent, styleRule, visibility } from './fixtures'
import { leafAsBlock, leafBindings, leafPatchFromBlockPatch } from './leafBlock'
import { findNode } from './nodeIndex'
import { fieldUsages, removeField, renameField, updateField } from './pressFieldOperations'
import { isRuleComplete } from './ruleChecks'
import {
   clearTextRange, insertStyleRule, markTextRange, moveStyleRule, removeStyleRule, setVisibility, updateStyleRule,
} from './ruleOperations'
import { documentRuleSites } from './ruleSites'
import { removeTableColumn, removeLastTableRow, appendTableRow } from './tableShape'
import { editText } from './textEdits'
import { typstRuleUndoKind } from './undoKinds'
import type { RuleTarget } from './ruleSites'
import type { BlockNode, FlowNode, TypstDocument } from './types'

function node(document: TypstDocument, id: string): FlowNode {
   return findNode(document, id)!.node
}

function block(document: TypstDocument, id: string): BlockNode {
   return node(document, id) as BlockNode
}

const PAID: RuleTarget = { kind: 'node', nodeId: 'paid' }
const ITEM_ROWS: RuleTarget = { kind: 'rows', nodeId: 'items-table', row: 0 }
const TOTAL_CELL: RuleTarget = { kind: 'cell', nodeId: 'items-table', row: 1, column: 2 }
const NAME_CHIP: RuleTarget = { kind: 'chip', nodeId: 'bill-to', field: { kind: 'richText' }, offset: 9 }

const bold = styleRule(compare('total', 'greater', 1000), { bold: true }, 'big')
const red = styleRule(compare('total', 'greater', 5000), { color: '#b3261e' })

// ##############
// # OPERATIONS #
// ##############

describe('rule operations on each target', () => {
   it('sets and clears a visibility on a node, keeping it only when complete', () => {
      const document = buildPressFixture()
      const hidden = setVisibility(document, PAID, visibility('hideWhen', compare('total', 'less', 100)).visibility!)
      expect(hidden.touched).toEqual(['paid'])
      expect(node(hidden.document, 'paid')).toMatchObject({ rules: visibility('hideWhen', compare('total', 'less', 100)) })
      expect(setVisibility(document, PAID, visibility('showWhen', compare('refund', 'present')).visibility!).document).toBe(document)
      expect(setVisibility(document, PAID, visibility('showWhen', compare('items[].amount', 'present')).visibility!).document).toBe(document)
      const always = setVisibility(hidden.document, PAID, null).document
      expect(node(always, 'paid')).not.toHaveProperty('rules')
      expect(setVisibility(always, PAID, null).document).toBe(always)
   })

   it('inserts, updates, moves and removes style rules on a row range, reading its items', () => {
      const perItem = styleRule(compare('items[].amount', 'greaterOrEqual', 1000), { bold: true })
      let document = insertStyleRule(buildPressFixture(), ITEM_ROWS, 0, perItem).document
      document = insertStyleRule(document, ITEM_ROWS, 1, red).document
      expect(block(document, 'items-table').rowBindings).toEqual([{ row: 0, repeat: 'items', rules: { styles: [perItem, red] } }])
      document = moveStyleRule(document, ITEM_ROWS, 1, 0).document
      expect(block(document, 'items-table').rowBindings?.[0].rules?.styles).toEqual([red, perItem])
      document = updateStyleRule(document, ITEM_ROWS, 0, bold).document
      expect(block(document, 'items-table').rowBindings?.[0].rules?.styles).toEqual([bold, perItem])
      document = removeStyleRule(removeStyleRule(document, ITEM_ROWS, 0).document, ITEM_ROWS, 0).document
      expect(block(document, 'items-table').rowBindings).toEqual([{ row: 0, repeat: 'items' }])
      expect(insertStyleRule(document, { kind: 'rows', nodeId: 'items-table', row: 1 }, 0, bold).document).toBe(document)
   })

   it('creates a cell entry with its first rule and drops it with its last', () => {
      const document = insertStyleRule(buildPressFixture(), TOTAL_CELL, 0, bold).document
      expect(block(document, 'items-table').cellRules).toEqual([{ row: 1, column: 2, rules: { styles: [bold] } }])
      const withRowCell = setVisibility(document, { kind: 'cell', nodeId: 'items-table', row: 0, column: 0 }, visibility('hideWhen', compare('items[].amount', 'equals', 0)).visibility!).document
      expect(block(withRowCell, 'items-table').cellRules?.map(entry => [entry.row, entry.column])).toEqual([[0, 0], [1, 2]])
      expect(block(removeStyleRule(document, TOTAL_CELL, 0).document, 'items-table')).not.toHaveProperty('cellRules')
      expect(insertStyleRule(document, { kind: 'cell', nodeId: 'items-table', row: 5, column: 0 }, 0, bold).document).toBe(document)
   })

   it('puts rules on a chip, found by its field and offset, and nowhere else', () => {
      const document = insertStyleRule(buildPressFixture(), NAME_CHIP, 0, red).document
      expect(block(document, 'bill-to').richText?.[1]).toEqual({ text: FIELD_CHIP_TEXT, field: 'client.name', bold: true, rules: { styles: [red] } })
      expect(insertStyleRule(document, { ...NAME_CHIP, offset: 3 }, 0, red).document).toBe(document)
   })

   it('names every edit of one target and part for undo', () => {
      expect(typstRuleUndoKind(PAID, 'visibility')).toBe('typst-rule:paid:node:visibility')
      expect(typstRuleUndoKind(NAME_CHIP, 'style:0')).toBe('typst-rule:bill-to:chip:richText:9:style:0')
      expect(typstRuleUndoKind({ kind: 'range', nodeId: 'p', range: 'r' }, 'style:2')).toBe('typst-rule:p:range:r:style:2')
   })
})

// ###############
// # TEXT RANGES #
// ###############

describe('text ranges', () => {
   const rules = shownWhenPresent('payment')

   it('marks a span of text as a range, cut at its edges, and clears it back into plain runs', () => {
      const document = buildPressFixture()
      const marked = markTextRange(document, 'bill-to', { kind: 'richText' }, 2, 10, 'r1', rules)
      expect(block(marked.document, 'bill-to').richText).toEqual([
         { text: 'Cl' }, { text: 'ient : ', range: 'r1' }, { text: FIELD_CHIP_TEXT, field: 'client.name', bold: true, range: 'r1' },
         { text: ', ' }, { text: FIELD_CHIP_TEXT, field: 'client.city' },
      ])
      expect(block(marked.document, 'bill-to').ranges).toEqual([{ id: 'r1', rules }])
      const cleared = clearTextRange(marked.document, 'bill-to', 'r1').document
      expect(block(cleared, 'bill-to')).toEqual(block(document, 'bill-to'))
   })

   it('refuses an empty span, a span over another range, a taken id and rules that are not complete there', () => {
      const document = markTextRange(buildPressFixture(), 'bill-to', { kind: 'richText' }, 0, 4, 'r1', rules).document
      expect(markTextRange(document, 'bill-to', { kind: 'richText' }, 5, 5, 'r2', rules).document).toBe(document)
      expect(markTextRange(document, 'bill-to', { kind: 'richText' }, 3, 6, 'r2', rules).document).toBe(document)
      expect(markTextRange(document, 'bill-to', { kind: 'richText' }, 5, 7, 'r1', rules).document).toBe(document)
      expect(markTextRange(document, 'bill-to', { kind: 'richText' }, 5, 7, 'r2', shownWhenPresent('items[].amount')).document).toBe(document)
      expect(markTextRange(document, 'bill-to', { kind: 'richText' }, 5, 7, 'r2', {}).document).toBe(document)
   })

   it('reads the items of the repeat its text sits in', () => {
      const perItem = shownWhenPresent('items[].amount')
      const document = markTextRange(buildPressFixture(), 'items-table', { kind: 'tableCell', row: 0, column: 1 }, 0, 1, 'r', perItem)
      expect(block(document.document, 'items-table').ranges).toEqual([{ id: 'r', rules: perItem }])
   })

   it('survives edits inside the range, splits and merges of its runs, and leaves with its last character', () => {
      let document = markTextRange(buildPressFixture(), 'bill-to', { kind: 'richText' }, 0, 6, 'r1', rules).document
      document = editText(document, { nodeId: 'bill-to', field: { kind: 'richText' }, splice: { offset: 3, deleteLength: 0, insert: 'XY' } }).document
      expect(block(document, 'bill-to').richText?.[0]).toEqual({ text: 'CliXYent', range: 'r1' })
      document = editText(document, { nodeId: 'bill-to', field: { kind: 'richText' }, splice: { offset: 8, deleteLength: 0, insert: '!' } }).document
      expect(block(document, 'bill-to').richText?.slice(0, 2)).toEqual([{ text: 'CliXYent!', range: 'r1' }, { text: ' : ' }])
      document = editText(document, { nodeId: 'bill-to', field: { kind: 'richText' }, splice: { offset: 2, deleteLength: 4, insert: '' } }).document
      expect(block(document, 'bill-to').richText?.[0]).toEqual({ text: 'Clnt!', range: 'r1' })
      expect(block(document, 'bill-to').ranges).toEqual([{ id: 'r1', rules }])
      document = editText(document, { nodeId: 'bill-to', field: { kind: 'richText' }, splice: { offset: 0, deleteLength: 5, insert: '' } }).document
      expect(block(document, 'bill-to')).not.toHaveProperty('ranges')
   })
})

// ############
// # CASCADES #
// ############

/** The fixture with a rule on each of the five targets, all reading `payment`. */
function ruledOnEveryTarget(): TypstDocument {
   const onPayment = styleRule(compare('payment.amount', 'greater', 0), { italic: true })
   let document = setVisibility(buildPressFixture(), PAID, visibility('showWhen', compare('payment.date', 'present')).visibility!).document
   document = insertStyleRule(document, ITEM_ROWS, 0, onPayment).document
   document = insertStyleRule(document, TOTAL_CELL, 0, onPayment).document
   document = insertStyleRule(document, NAME_CHIP, 0, onPayment).document
   return markTextRange(document, 'title', { kind: 'title' }, 0, 3, 'lead', { styles: [onPayment] }).document
}

describe('field cascades on rules', () => {
   it('rewrites every rule path on a rename, on all five targets', () => {
      const result = renameField(ruledOnEveryTarget(), 'payment', 'settlement')
      const paths = documentRuleSites(result.document).flatMap(site => [
         ...(site.rules.visibility === undefined ? [] : [site.rules.visibility]), ...(site.rules.styles ?? []),
      ].map(rule => JSON.stringify(rule.condition)))
      expect(paths).toHaveLength(5)
      expect(paths.every(path => path.includes('settlement.') && !path.includes('payment'))).toBe(true)
   })

   it('counts rule usages by kind and target, and keeps the rules of a deleted field, flagged', () => {
      const document = ruledOnEveryTarget()
      expect(fieldUsages(document, 'payment').map(usage => [usage.kind, usage.target?.kind ?? null])).toEqual([
         ['style', 'range'], ['style', 'chip'], ['style', 'rows'], ['style', 'cell'], ['chip', null], ['visibility', 'node'],
      ])
      const removed = removeField(document, 'payment').document
      const sites = documentRuleSites(removed)
      expect(sites).toHaveLength(5)
      const fields = removed.press!.fields
      for (const site of sites) {
         for (const rule of [...(site.rules.visibility === undefined ? [] : [site.rules.visibility]), ...(site.rules.styles ?? [])]) {
            expect(isRuleComplete(fields, rule, site.scope)).toBe(false)
         }
      }
   })

   it('flags a comparison whose field changes type, and lets it apply again when the type comes back', () => {
      const document = setVisibility(buildPressFixture(), PAID, visibility('showWhen', compare('total', 'greater', 10)).visibility!).document
      const retyped = updateField(document, 'total', { type: 'string' }).document
      const rule = (node(retyped, 'paid') as BlockNode).rules!.visibility!
      expect(isRuleComplete(retyped.press!.fields, rule, { array: null, numbered: true })).toBe(false)
      const restored = updateField(retyped, 'total', { type: 'number' }).document
      expect(isRuleComplete(restored.press!.fields, rule, { array: null, numbered: true })).toBe(true)
   })

   it('keeps a rule reading items when the repeat under the rows goes, flagged', () => {
      const perItem = styleRule(compare('items[].amount', 'greater', 0), { bold: true })
      const document = insertStyleRule(buildPressFixture(), ITEM_ROWS, 0, perItem).document
      const stopped = setRowBinding(document, 'items-table', { row: 0, rules: block(document, 'items-table').rowBindings?.[0].rules }).document
      const [site] = documentRuleSites(stopped).filter(entry => entry.target.kind === 'rows')
      expect(isRuleComplete(stopped.press!.fields, perItem, site.scope)).toBe(false)
   })
})

// ###############
// # DRIFT SITES #
// ###############

describe('rules through every copy path', () => {
   it('keeps the data keys and column widths out of the Block the editors take, and out of the patches they send back', () => {
      const document = insertStyleRule(ruledOnEveryTarget(), TOTAL_CELL, 1, red).document
      const table: BlockNode = { ...block(document, 'items-table'), columnWidths: [{ kind: 'auto' }, { kind: 'fr', value: 1 }, { kind: 'auto' }] }
      const asBlock = leafAsBlock(table, document.assets) as unknown as Record<string, unknown>
      for (const key of ['rules', 'rowBindings', 'columnAlign', 'columnWidths', 'cellRules', 'ranges']) expect(asBlock).not.toHaveProperty(key)
      expect(leafBindings(table).columnWidths).toEqual(table.columnWidths)
      expect(leafPatchFromBlockPatch({ richText: [], ...{ rules: {}, cellRules: [], columnWidths: [] } } as never).patch).toEqual({ richText: [] })
   })

   it('moves cell rules with their column and drops them with their row', () => {
      let document = insertStyleRule(appendTableRow(buildPressFixture(), 'items-table').document, TOTAL_CELL, 0, bold).document
      document = insertStyleRule(document, { kind: 'cell', nodeId: 'items-table', row: 2, column: 0 }, 0, bold).document
      document = removeTableColumn(document, 'items-table', 1).document
      expect(block(document, 'items-table').cellRules?.map(entry => [entry.row, entry.column])).toEqual([[1, 1], [2, 0]])
      document = removeTableColumn(document, 'items-table', 0).document
      expect(block(document, 'items-table').cellRules?.map(entry => [entry.row, entry.column])).toEqual([[1, 0]])
      document = removeLastTableRow(appendTableRow(document, 'items-table').document, 'items-table').document
      expect(block(document, 'items-table').cellRules).toHaveLength(1)
      document = removeLastTableRow(removeLastTableRow(document, 'items-table').document, 'items-table').document
      expect(block(document, 'items-table')).not.toHaveProperty('cellRules')
   })
})
