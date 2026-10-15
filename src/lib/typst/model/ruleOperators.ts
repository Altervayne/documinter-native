/*
 * The operators a comparison may use, by the type of the value it reads, and what each takes on its right. The
 * checks, the parser, the emitter and the evaluator all read this one table. Every operator is either positive
 * (false on a missing, null or mistyped value, left or right) or the exact negation of a positive twin (so true
 * on a missing value): every positive and negated pair splits all records in two.
 */

// -- Type Imports --
import type { ComparisonOperator } from './ruleTypes'
import type { DataFieldType } from './types'

/** What the right-hand side of an operator holds: nothing, one value (a literal or a field), or a list of
 *  strings. */
export type OperandKind = 'none' | 'single' | 'list'

export const COMPARISON_OPERATORS: readonly ComparisonOperator[] = [
   'present', 'absent', 'equals', 'notEquals', 'oneOf', 'notOneOf', 'greater', 'greaterOrEqual', 'less',
   'lessOrEqual', 'on', 'notOn', 'before', 'after', 'onOrBefore', 'onOrAfter', 'isTrue', 'isFalse', 'contains',
   'notContains',
]

const PRESENCE: readonly ComparisonOperator[] = ['present', 'absent']

const NUMBER_OPERATORS: readonly ComparisonOperator[] = ['equals', 'notEquals', 'greater', 'greaterOrEqual', 'less', 'lessOrEqual']

/** The operators a value of each type takes. An array takes contains only when its items are plain values. */
const OPERATORS_BY_TYPE: Record<DataFieldType, readonly ComparisonOperator[]> = {
   string:  [...PRESENCE, 'equals', 'notEquals', 'oneOf', 'notOneOf'],
   number:  [...PRESENCE, ...NUMBER_OPERATORS],
   date:    [...PRESENCE, 'on', 'notOn', 'before', 'after', 'onOrBefore', 'onOrAfter'],
   boolean: [...PRESENCE, 'isTrue', 'isFalse'],
   color:   PRESENCE,
   image:   PRESENCE,
   object:  PRESENCE,
   array:   [...PRESENCE, 'contains', 'notContains'],
}

/** A negated operator and the positive twin it negates. */
const NEGATIONS: Partial<Record<ComparisonOperator, ComparisonOperator>> = {
   absent:      'present',
   notEquals:   'equals',
   notOneOf:    'oneOf',
   notOn:       'on',
   notContains: 'contains',
}

const OPERAND_KINDS: Record<ComparisonOperator, OperandKind> = {
   present: 'none', absent: 'none', isTrue: 'none', isFalse: 'none',
   oneOf: 'list', notOneOf: 'list',
   equals: 'single', notEquals: 'single', greater: 'single', greaterOrEqual: 'single', less: 'single',
   lessOrEqual: 'single', on: 'single', notOn: 'single', before: 'single', after: 'single', onOrBefore: 'single',
   onOrAfter: 'single', contains: 'single', notContains: 'single',
}

const DATE_OPERATORS: ReadonlySet<ComparisonOperator> = new Set(['on', 'notOn', 'before', 'after', 'onOrBefore', 'onOrAfter'])

const ORDER_OPERATORS: ReadonlySet<ComparisonOperator> = new Set(['greater', 'greaterOrEqual', 'less', 'lessOrEqual'])

/** The operators a value of `type` takes. `plainItems` says whether an array holds plain values a rule can look
 *  for (pressFields.ts holdsComparableItems); the row number of an item takes the number operators only (it is
 *  always there). A color or an image is tested for presence only. */
export function operatorsFor(type: DataFieldType, options: { plainItems?: boolean; rowNumber?: boolean } = {}): readonly ComparisonOperator[] {
   if (options.rowNumber) return NUMBER_OPERATORS
   if (type === 'array' && !options.plainItems) return PRESENCE
   return OPERATORS_BY_TYPE[type]
}

export function operandKind(operator: ComparisonOperator): OperandKind {
   return OPERAND_KINDS[operator]
}

/** The positive operator a negated one negates, or null for a positive operator. */
export function negatedOperator(operator: ComparisonOperator): ComparisonOperator | null {
   return NEGATIONS[operator] ?? null
}

/** Whether an operator compares dates, so a literal on its right is an ISO calendar date. */
export function isDateOperator(operator: ComparisonOperator): boolean {
   return DATE_OPERATORS.has(operator)
}

/** Whether an operator orders two numbers, so a literal on its right is a number. */
export function isOrderOperator(operator: ComparisonOperator): boolean {
   return ORDER_OPERATORS.has(operator)
}
