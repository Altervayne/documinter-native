import { describe, it, expect } from 'vitest'
import { allOf, compare, INVOICE_FIELDS, styleRule, visibility } from './fixtures'
import { areEffectsValid, comparisonProblem, conditionProblems, isConditionWellFormed, isRuleComplete } from './ruleChecks'
import { negatedOperator, operatorsFor } from './ruleOperators'
import type { RuleScope } from './ruleChecks'
import type { DataField } from './types'

const FIELDS: DataField[] = [
   ...INVOICE_FIELDS,
   { key: 'paid', type: 'boolean' },
   { key: 'tags', type: 'array', itemType: 'string' },
   { key: 'days', type: 'array', itemType: 'date' },
   { key: 'status', type: 'string' },
]

const ROOT: RuleScope = { array: null, numbered: true }
const ITEMS: RuleScope = { array: 'items', numbered: true }
const FILTERING: RuleScope = { array: 'items', numbered: false }

describe('operators by type', () => {
   it('offers each type its operators, contains only on an array of plain values, the row number no presence', () => {
      expect(operatorsFor('string')).toEqual(['present', 'absent', 'equals', 'notEquals', 'oneOf', 'notOneOf'])
      expect(operatorsFor('array')).toEqual(['present', 'absent'])
      expect(operatorsFor('array', { plainItems: true })).toContain('contains')
      expect(operatorsFor('number', { rowNumber: true })).not.toContain('present')
      expect(negatedOperator('notOn')).toBe('on')
      expect(negatedOperator('before')).toBeNull()
   })
})

describe('comparisonProblem', () => {
   it('accepts a declared field in scope, with an operator and an operand of its type', () => {
      expect(comparisonProblem(FIELDS, compare('total', 'greater', 1000), ROOT)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('items[].amount', 'greaterOrEqual', { field: 'total' }), ITEMS)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('invoice.issueDate', 'before', { field: 'payment.date' }), ROOT)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('status', 'oneOf', ['overdue', 'disputed']), ROOT)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('tags', 'contains', 'rush'), ROOT)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('days', 'contains', '2026-10-14'), ROOT)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('items[].#', 'equals', 1), ITEMS)).toBeNull()
      expect(comparisonProblem(FIELDS, compare('paid', 'isTrue'), ROOT)).toBeNull()
   })

   it('names what makes a comparison incomplete', () => {
      expect(comparisonProblem(FIELDS, compare('refund', 'present'), ROOT)).toBe('undeclaredPath')
      expect(comparisonProblem(FIELDS, compare('items[].amount', 'greater', 5), ROOT)).toBe('outOfScope')
      expect(comparisonProblem(FIELDS, compare('items[].#', 'equals', 1), FILTERING)).toBe('rowNumber')
      expect(comparisonProblem(FIELDS, compare('total', 'on', '2026-10-14'), ROOT)).toBe('operator')
      expect(comparisonProblem(FIELDS, compare('items', 'contains', 'x'), ROOT)).toBe('operator')
      expect(comparisonProblem(FIELDS, compare('total', 'equals', 'five'), ROOT)).toBe('operand')
      expect(comparisonProblem(FIELDS, compare('total', 'greater', { field: 'status' }), ROOT)).toBe('operand')
      expect(comparisonProblem(FIELDS, compare('tags', 'contains', 3), ROOT)).toBe('operand')
      expect(comparisonProblem(FIELDS, compare('total', 'greater'), ROOT)).toBe('operand')
      expect(comparisonProblem(FIELDS, compare('total', 'present', 1), ROOT)).toBe('operand')
   })

   it('flags every comparison of a condition that no longer fits, and only those', () => {
      const condition = allOf(compare('total', 'greater', 1000), { join: 'any', comparisons: [compare('refund', 'present'), compare('status', 'equals', 'paid')] })
      expect(conditionProblems(FIELDS, condition, ROOT)).toEqual([{ comparison: compare('refund', 'present'), problem: 'undeclaredPath' }])
   })
})

describe('isRuleComplete', () => {
   it('needs a well formed condition, complete comparisons and at least one valid effect', () => {
      expect(isRuleComplete(FIELDS, visibility('showWhen', compare('payment', 'present')).visibility!, ROOT)).toBe(true)
      expect(isRuleComplete(FIELDS, styleRule(compare('total', 'greater', 5), { bold: true }), ROOT)).toBe(true)
      expect(isRuleComplete(FIELDS, styleRule(compare('total', 'greater', 5), {}), ROOT)).toBe(false)
      expect(isRuleComplete(FIELDS, styleRule(compare('total', 'greater', 5), { color: 'red' }), ROOT)).toBe(false)
      expect(isConditionWellFormed({ join: 'all', terms: [] })).toBe(false)
      expect(areEffectsValid({ background: '#fef3c7', strikethrough: true })).toBe(true)
   })
})
