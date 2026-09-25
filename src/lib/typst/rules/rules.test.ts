import { describe, it, expect } from 'vitest'
import { translations } from '../../i18n'
import { allOf, anyOf, buildPressFixture, compare, styleRule } from '../model/fixtures'
import {
   addComparison, addGroup, draftFromStyleRule, isUntouchedDraft, newStyleDraft, removeComparison, ruleFromDraft, setComparisonOperand,
   setComparisonOperator, setComparisonPath, setEffect,
} from './ruleDraft'
import { ruleFieldEntries } from './ruleFieldEntries'
import { isMenuConsistent, operatorMenu, operatorShort, operatorFamily } from './ruleOperatorMenu'
import { comparisonTruth, neverApplies, sampleStatuses } from './ruleStatus'
import { ruleOfPart, subjectSite, writeRule } from './ruleSubject'
import { documentRuleEntries, groupRuleEntries, targetLabel } from './ruleTargets'
import { comparisonWords, conditionCard, conditionWords, conflictHint, effectsWords, ruleSentence } from './ruleText'
import { ruleNameFromTyped, ruleTypstPreview } from './ruleTypstPreview'
import type { RuleSubject } from './ruleSubject'
import type { DataField } from '../model/types'
import type { T } from '../../i18n'

const t: T = translations.en
const french: T = translations.fr

const FIELDS: DataField[] = [
   { key: 'status', type: 'string' }, { key: 'total', type: 'number', format: 'money', currency: 'EUR' }, { key: 'due', type: 'date' },
   { key: 'paid', type: 'boolean' }, { key: 'tags', type: 'array', itemType: 'string' },
   { key: 'items', type: 'array', itemType: 'object', fields: [{ key: 'amount', type: 'number' }] },
   { key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] },
]

function operators(path: string): (string | null)[] {
   return operatorMenu(FIELDS, path).map(entry => (entry.kind === 'separator' ? null : entry.operator))
}

describe('the operator menu', () => {
   it('lists the tests of the field type, then the presence pair after a separator', () => {
      expect(operators('status')).toEqual(['equals', 'notEquals', 'oneOf', 'notOneOf', null, 'present', 'absent'])
      expect(operators('total')).toEqual(['equals', 'notEquals', 'greater', 'greaterOrEqual', 'less', 'lessOrEqual', null, 'present', 'absent'])
      expect(operators('due')).toEqual(['on', 'notOn', 'before', 'after', 'onOrBefore', 'onOrAfter', null, 'present', 'absent'])
      expect(operators('paid')).toEqual(['isTrue', 'isFalse', null, 'present', 'absent'])
   })

   it('offers contains on an array of plain values, only presence on objects, arrays of objects and unknown paths', () => {
      expect(operators('tags')).toEqual(['contains', 'notContains', null, 'present', 'absent'])
      expect(operators('items')).toEqual(['present', 'absent'])
      expect(operators('client')).toEqual(['present', 'absent'])
      expect(operators('ghost')).toEqual(['present', 'absent'])
   })

   it('gives the row number the number tests only, and agrees with the model on every type', () => {
      expect(operators('items[].#')).toEqual(['equals', 'notEquals', 'greater', 'greaterOrEqual', 'less', 'lessOrEqual'])
      for (const path of ['status', 'total', 'due', 'paid', 'tags', 'items', 'client', 'items[].amount', 'items[].#']) {
         expect(isMenuConsistent(FIELDS, path)).toBe(true)
      }
   })

   it('reads a number test by its symbol and every other test in words', () => {
      expect(operatorShort('greaterOrEqual', operatorFamily(FIELDS, 'total'), t)).toBe('>=')
      expect(operatorShort('notEquals', operatorFamily(FIELDS, 'total'), t)).toBe('!=')
      expect(operatorShort('notEquals', operatorFamily(FIELDS, 'status'), t)).toBe('does not equal')
      expect(operatorShort('onOrAfter', operatorFamily(FIELDS, 'due'), french)).toBe('est le ou apr\u00e8s le')
   })
})

describe('the field picker of a condition', () => {
   const options = { repeated: null, numbered: true, rowNumberMatches: true }

   it('lists objects and arrays too, never a path into an item outside a repeat', () => {
      const paths = ruleFieldEntries(FIELDS, '', options).map(entry => entry.path)
      expect(paths).toEqual(['status', 'total', 'due', 'paid', 'tags', 'items', 'client', 'client.name'])
   })

   it('puts "This row" first inside a repeat, the row number only where items are numbered', () => {
      const inside = ruleFieldEntries(FIELDS, '', { ...options, repeated: 'items' })
      expect(inside.slice(0, 2).map(entry => [entry.path, entry.section])).toEqual([['items[].amount', 'row'], ['items[].#', 'row']])
      const filtering = ruleFieldEntries(FIELDS, '', { ...options, repeated: 'items', numbered: false })
      expect(filtering.some(entry => entry.isRowNumber)).toBe(false)
   })

   it('offers only fields of the same type to compare with, the compared field left out', () => {
      expect(ruleFieldEntries(FIELDS, '', { ...options, onlyType: 'string', exclude: 'status' }).map(entry => entry.path)).toEqual(['client.name'])
   })
})

describe('the rule draft', () => {
   it('makes a picked field "has a value", complete at once, and keeps the test when a flagged field is picked again', () => {
      const picked = setComparisonPath(newStyleDraft(), { term: 0 }, 'status', false)
      expect(picked.terms[0]).toEqual({ path: 'status', operator: 'present', operand: null, comparesField: false })
      const flagged = draftFromStyleRule(styleRule(compare('ghost', 'equals', 'x'), { bold: true }))
      expect(setComparisonPath(flagged, { term: 0 }, 'ghost', true).terms[0]).toMatchObject({ operator: 'equals', operand: { value: 'x' } })
      expect(setComparisonPath(flagged, { term: 0 }, 'status', true).terms[0]).toMatchObject({ operator: 'present', operand: null })
   })

   it('carries a value into a list and back when the operator changes', () => {
      let draft = setComparisonOperand(setComparisonOperator(setComparisonPath(newStyleDraft(), { term: 0 }, 'status', false), { term: 0 }, 'equals'), { term: 0 }, { value: 'overdue' })
      draft = setComparisonOperator(draft, { term: 0 }, 'oneOf')
      expect(draft.terms[0]).toMatchObject({ operand: { values: ['overdue'] } })
      draft = setComparisonOperator(draft, { term: 0 }, 'notEquals')
      expect(draft.terms[0]).toMatchObject({ operand: { value: 'overdue' } })
      expect(setComparisonOperator(draft, { term: 0 }, 'absent').terms[0]).toMatchObject({ operand: null })
   })

   it('is a rule only once every comparison is whole, and a style rule only with an effect', () => {
      const picked = setComparisonPath(newStyleDraft(), { term: 0 }, 'paid', false)
      expect(ruleFromDraft(picked)).toBeNull()
      expect(ruleFromDraft(setEffect(picked, 'bold', true))).toEqual({ condition: allOf(compare('paid', 'present')), effects: { bold: true } })
      const waiting = setComparisonOperator(picked, { term: 0 }, 'equals')
      expect(ruleFromDraft(setEffect(waiting, 'bold', true))).toBeNull()
      expect(isUntouchedDraft(newStyleDraft())).toBe(true)
      expect(isUntouchedDraft(picked)).toBe(false)
   })

   it('adds a group with the opposite join, one level only, and drops a group emptied of comparisons', () => {
      const grouped = addGroup(setComparisonPath(newStyleDraft(), { term: 0 }, 'paid', false))
      expect(grouped.address).toEqual({ term: 1, comparison: 0 })
      expect(grouped.draft.terms[1]).toMatchObject({ join: 'any' })
      const inner = addComparison(grouped.draft, 1)
      expect(inner.address).toEqual({ term: 1, comparison: 1 })
      const emptied = removeComparison(removeComparison(inner.draft, { term: 1, comparison: 1 }), { term: 1, comparison: 0 })
      expect(emptied.terms).toHaveLength(1)
   })
})

describe('rules in words', () => {
   it('reads a comparison in one line, a path inside a repeat relative to the item', () => {
      expect(comparisonWords(FIELDS, compare('status', 'oneOf', ['overdue', 'disputed']), t)).toBe('status is one of "overdue", "disputed"')
      expect(comparisonWords(FIELDS, compare('items[].amount', 'greaterOrEqual', 1000), t)).toBe('amount >= 1000')
      expect(comparisonWords(FIELDS, compare('items[].#', 'less', 3), t)).toBe('Row number < 3')
      expect(comparisonWords(FIELDS, compare('ghost', 'present'), t)).toBe('No field')
   })

   it('reads a rule as one sentence, and a condition of several terms by its join', () => {
      const condition = anyOf(compare('paid', 'isFalse'), compare('total', 'greater', 5000))
      expect(conditionWords(FIELDS, condition, t)).toBe('any of 2 conditions')
      expect(ruleSentence(FIELDS, { mode: 'hideWhen', condition: allOf(compare('paid', 'isTrue')) }, false, t)).toBe('Hidden when paid is true')
      expect(ruleSentence(FIELDS, styleRule(compare('status', 'equals', 'overdue'), { bold: true, color: '#b83232' }), false, t))
         .toBe('Bold, text color #b83232 when status equals "overdue"')
      expect(effectsWords({ italic: true, background: '#fff9c4' }, true, t)).toBe('Italic, highlight #fff9c4')
      expect(effectsWords({ background: '#fff9c4' }, false, french)).toBe('Fond #fff9c4')
   })

   it('lays a card out: one line for one comparison, three terms under their join, a group with two of its own', () => {
      expect(conditionCard(allOf(compare('paid', 'isTrue'))).head).toBeNull()
      const card = conditionCard(allOf(compare('paid', 'isTrue'), compare('status', 'present'), { join: 'any', comparisons: [compare('total', 'less', 1), compare('total', 'greater', 9), compare('due', 'present')] }, compare('tags', 'present')))
      expect(card.head).toEqual({ join: 'all', count: 4 })
      expect(card.lines.map(line => line.kind)).toEqual(['comparison', 'comparison', 'group', 'comparison', 'comparison'])
      expect(card.more).toBe(1)
   })

   it('names another rule of the target setting the same look', () => {
      const styles = [styleRule(compare('paid', 'isTrue'), { color: '#111111' }), styleRule(compare('paid', 'isFalse'), { bold: true, color: '#b83232' })]
      expect(conflictHint(styles, 1, styles[1].effects, false, t)).toBe('Rule 1 also sets text color. When both apply, the later rule wins.')
      expect(conflictHint(styles, 1, { italic: true }, false, t)).toBeNull()
   })
})

describe('rules on the samples', () => {
   it('gives a visibility its verdict on every sample, and flags one that never applies', () => {
      const document = buildPressFixture()
      const subject: RuleSubject = { kind: 'target', target: { kind: 'node', nodeId: 'paid' } }
      const site = subjectSite(document, subject)!
      const rule = ruleOfPart(document, subject, { kind: 'visibility' })!
      expect(sampleStatuses(document, site, rule).map(status => [status.sample.name, status.verdict])).toEqual([['Two pages', 'on'], ['One page', 'off']])
      const never = { mode: 'showWhen' as const, condition: allOf(compare('total', 'greater', 1e9)) }
      expect(neverApplies(sampleStatuses(document, site, never))).toBe(true)
   })

   it('counts a repeated row over its items, and each comparison as a fraction on the active sample', () => {
      const document = buildPressFixture()
      const subject: RuleSubject = { kind: 'target', target: { kind: 'rows', nodeId: 'items-table', row: 0 } }
      const site = subjectSite(document, subject)!
      const rule = styleRule(compare('items[].amount', 'greaterOrEqual', 1500), { bold: true })
      expect(sampleStatuses(document, site, rule).map(status => [status.outcome.matches, status.outcome.of])).toEqual([[1, 2], [0, 1]])
      const truth = comparisonTruth(document, site, site.scope, compare('items[].amount', 'greaterOrEqual', 1500), document.press!.samples[0])
      expect(truth).toEqual({ kind: 'items', matches: 1, of: 2 })
      expect(comparisonTruth(document, site, site.scope, compare('ghost', 'present'), document.press!.samples[0])).toEqual({ kind: 'incomplete' })
   })
})

describe('writing a rule', () => {
   it('binds a static row with its first rule, then adds the next ones to its binding', () => {
      const document = buildPressFixture()
      const subject: RuleSubject = { kind: 'target', target: { kind: 'rows', nodeId: 'items-table', row: 1 } }
      const first = writeRule(document, subject, { kind: 'newStyle' }, styleRule(compare('total', 'greater', 3000), { bold: true }))
      expect(first.part).toEqual({ kind: 'style', index: 0 })
      const second = writeRule(first.result.document, subject, { kind: 'newStyle' }, styleRule(compare('total', 'greater', 5000), { italic: true }))
      expect(second.part).toEqual({ kind: 'style', index: 1 })
      expect(ruleOfPart(second.result.document, subject, { kind: 'style', index: 1 })).toMatchObject({ effects: { italic: true } })
   })

   it('makes a span of text a range carrying its first rule', () => {
      const document = buildPressFixture()
      const subject: RuleSubject = { kind: 'span', span: { nodeId: 'bill-to', field: { kind: 'richText' }, start: 0, end: 6 } }
      const written = writeRule(document, subject, { kind: 'visibility' }, { mode: 'hideWhen', condition: allOf(compare('payment', 'present')) })
      expect(written.subject).toEqual({ kind: 'target', target: { kind: 'range', nodeId: 'bill-to', range: 'range-1' } })
      expect(targetLabel(written.result.document, { kind: 'range', nodeId: 'bill-to', range: 'range-1' }, t)).toBe('Text "Client"')
   })

   it('lists every rule of the document, grouped by target or by the fields it reads', () => {
      const document = writeRule(buildPressFixture(), { kind: 'target', target: { kind: 'rows', nodeId: 'items-table', row: 1 } }, { kind: 'newStyle' },
         styleRule(allOf(compare('total', 'greater', 3000), compare('payment', 'present')), { bold: true })).result.document
      const entries = documentRuleEntries(document)
      expect(entries.map(entry => entry.site.target.kind)).toEqual(['rows', 'node'])
      expect(groupRuleEntries(document.press!.fields, entries, 'target').map(group => group.key)).toEqual(['items-table', 'paid'])
      expect(groupRuleEntries(document.press!.fields, entries, 'field').map(group => [group.key, group.entries.length])).toEqual([['total', 1], ['payment', 2]])
      expect(targetLabel(document, { kind: 'rows', nodeId: 'items-table', row: 1 }, t)).toBe('Row 3 "Total"')
   })
})

describe('the name and the Typst of a rule', () => {
   it('turns a typed name into a Typst name that is never a keyword', () => {
      expect(ruleNameFromTyped('Overdue total')).toBe('overdue-total')
      expect(ruleNameFromTyped('if')).toBe('if-rule')
      expect(ruleNameFromTyped('table')).toBe('table-rule')
      expect(ruleNameFromTyped('2nd reminder')).toBe('rule-2nd-reminder')
      expect(ruleNameFromTyped('\u00c9ch\u00e9ance')).toBe('echeance')
      expect(ruleNameFromTyped('  ')).toBe('')
   })

   it('shows the generated name an unnamed rule gets and the definition the export writes', () => {
      const document = buildPressFixture()
      const subject: RuleSubject = { kind: 'target', target: { kind: 'node', nodeId: 'paid' } }
      const unnamed = ruleTypstPreview(document, subject, { kind: 'visibility' }, ruleOfPart(document, subject, { kind: 'visibility' })!)
      expect(unnamed).toEqual({ name: 'rule-1', definition: '#let rule-1 = present("payment")', usage: '#if rule-1 [ ... ]' })
      const named = ruleTypstPreview(document, subject, { kind: 'visibility' }, { name: 'is-paid', mode: 'hideWhen', condition: allOf(compare('payment', 'present')) })
      expect(named?.definition).toBe('#let is-paid = present("payment")')
      expect(named?.usage).toBe('#if not is-paid [ ... ]')
   })
})
