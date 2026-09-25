import { describe, it, expect } from 'vitest'
import { allOf, anyOf, buildPressFixture, compare, shownWhenPresent, styleRule, visibility } from './fixtures'
import { dateOf, evaluateCondition, isShown, printedItems, targetOutcomes } from './ruleEvaluation'
import { insertStyleRule } from './ruleOperations'
import type { DataField, TableRowBinding } from './types'

const FIELDS: DataField[] = [
   { key: 'status', type: 'string' }, { key: 'total', type: 'number' }, { key: 'due', type: 'date' }, { key: 'asOf', type: 'date' },
   { key: 'paid', type: 'boolean' }, { key: 'tags', type: 'array', itemType: 'string' }, { key: 'days', type: 'array', itemType: 'date' },
   { key: 'items', type: 'array', itemType: 'object', fields: [{ key: 'amount', type: 'number' }] },
   { key: 'levels', type: 'array', itemType: 'number' },
]

function holds(condition: Parameters<typeof evaluateCondition>[1], root: unknown): boolean {
   return evaluateCondition(FIELDS, condition, { root: root as never })
}

describe('evaluateCondition', () => {
   it('reads a value only as its declared type: "12" is no number, "true" no boolean, 1 no text', () => {
      expect(holds(allOf(compare('total', 'greater', 10)), { total: 12 })).toBe(true)
      expect(holds(allOf(compare('total', 'greater', 10)), { total: '12' })).toBe(false)
      expect(holds(allOf(compare('total', 'notEquals', 10)), { total: '12' })).toBe(true)
      expect(holds(allOf(compare('paid', 'isTrue')), { paid: 'true' })).toBe(false)
      expect(holds(allOf(compare('status', 'equals', '1')), { status: 1 })).toBe(false)
      expect(holds(allOf(compare('total', 'equals', 0)), { total: 0.0 })).toBe(true)
   })

   it('compares dates on the calendar day, a time part dropped, an impossible date as no date', () => {
      expect(dateOf('2026-10-14T23:59:00Z')).toBe('2026-10-14')
      expect(dateOf('2026-02-30')).toBeNull()
      expect(dateOf('2024-02-29')).toBe('2024-02-29')
      expect(dateOf('2100-02-29')).toBeNull()
      expect(holds(allOf(compare('due', 'before', { field: 'asOf' })), { due: '2026-10-14T23:59:00Z', asOf: '2026-10-15' })).toBe(true)
      expect(holds(allOf(compare('due', 'before', { field: 'asOf' })), { due: '2026-10-14' })).toBe(false)
      expect(holds(allOf(compare('days', 'contains', '2026-10-14')), { days: ['2026-10-14T08:00:00Z'] })).toBe(true)
   })

   it('splits every record in two with a positive test and its negation, missing values included', () => {
      for (const root of [{}, { status: null }, { status: 3 }, { status: 'paid' }, { status: 'open' }]) {
         const positive = holds(allOf(compare('status', 'oneOf', ['paid'])), root)
         expect(holds(allOf(compare('status', 'notOneOf', ['paid'])), root)).toBe(!positive)
      }
      expect(holds(allOf(compare('tags', 'notContains', 'x')), { tags: 'x' })).toBe(true)
   })

   it('reads a flagged comparison as data lacking the value, whatever the data holds', () => {
      expect(holds(allOf(compare('ghost', 'equals', 'x')), { ghost: 'x' })).toBe(false)
      expect(holds(allOf(compare('ghost', 'notEquals', 'x')), { ghost: 'x' })).toBe(true)
      expect(holds(allOf(compare('status', 'before', '2026-10-14')), { status: '2026-01-01' })).toBe(false)
      expect(holds(allOf(compare('items[].amount', 'present')), { items: [{ amount: 5 }] })).toBe(false)
      expect(isShown(FIELDS, visibility('hideWhen', compare('ghost', 'present')).visibility!, { root: { ghost: 1 } })).toBe(true)
   })

   it('joins by all and any, one level of groups', () => {
      const condition = anyOf(compare('total', 'greater', 100), { join: 'all', comparisons: [compare('paid', 'isFalse'), compare('status', 'present')] })
      expect(holds(condition, { total: 5, paid: false, status: 'x' })).toBe(true)
      expect(holds(condition, { total: 5, paid: false })).toBe(false)
      expect(isShown(FIELDS, visibility('hideWhen', compare('total', 'greater', 100)).visibility!, { root: { total: 5 } })).toBe(true)
   })
})

describe('printedItems and targetOutcomes', () => {
   it('picks the items that print before numbering them, the item itself of a plain array included', () => {
      const binding: TableRowBinding = { row: 0, repeat: 'levels', rules: visibility('showWhen', compare('levels[]', 'greater', 2)) }
      const printed = printedItems(FIELDS, binding, { levels: [1, 5, '7', 3] })
      expect(printed.map(context => [context.itemNumber, context.item])).toEqual([[1, 5], [2, 3]])
   })

   it('counts how often each rule holds on a sample, a repeated rule per printed item, an incomplete one as such', () => {
      const document = insertStyleRule(buildPressFixture(), { kind: 'rows', nodeId: 'items-table', row: 0 }, 0, styleRule(compare('items[].amount', 'greater', 1500), { bold: true })).document
      const outcomes = targetOutcomes(document, document.press!.samples[0].json)!
      const rows = outcomes.find(outcome => outcome.site.target.kind === 'rows')!
      expect(rows.styles).toEqual([{ matches: 1, of: 2, incomplete: false }])
      const paid = outcomes.find(outcome => outcome.site.target.kind === 'node')!
      expect(paid.visibility).toEqual({ matches: 1, of: 1, incomplete: false })
      const withRefund = { ...document, flow: document.flow.map(node => (node.id === 'paid' ? { ...node, rules: shownWhenPresent('refund') } : node)) }
      const flagged = targetOutcomes(withRefund, withRefund.press!.samples[0].json)!.find(outcome => outcome.site.target.kind === 'node')
      expect(flagged?.visibility).toEqual({ matches: 0, of: 1, incomplete: true })
      expect(targetOutcomes(document, '{"a": ')).toBeNull()
   })
})
