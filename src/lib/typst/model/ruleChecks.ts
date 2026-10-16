/*
 * What makes a rule complete where it sits. A comparison reads a path a declared field types, in scope at its
 * target (an item path only where a repeat over its array is in force), with an operator of that type and an
 * operand of the shape and type the operator takes; a right-hand field must have the same type. A style rule
 * also needs at least one valid effect. Nothing here is stored: a rule is flagged incomplete on read, after a
 * field it reads is deleted or retyped or the repeat under it changes. A flagged comparison reads as data lacking
 * the value (false, its negation true), so an incomplete visibility still decides; an incomplete style rule never
 * fires.
 */

// -- Utils Imports --
import { LEVEL_KEY, fieldAt, reservedFieldOf } from './dataPath'
import { isIsoDate } from './pressData'
import { holdsComparableItems, plainItemType, valueTypeAt } from './pressFields'
import { isPathInScope } from './pressScope'
import { COMPARISON_OPERATORS, builtInOptions, isDateOperator, isOrderOperator, operandKind, operatorsFor } from './ruleOperators'

// -- Type Imports --
import type { Comparison, ComparisonOperand, Condition, ConditionJoin, StyleEffects, StyleRule, Visibility } from './ruleTypes'
import type { DataField, DataFieldType, DataPath } from './types'

// #########
// # TYPES #
// #########

/** Where a rule is tested: the array whose items are in scope (null outside every repeat), and whether items
 *  are numbered there (not in the test that filters a repeat's items, which runs before they are numbered). */
export interface RuleScope {
   array:    DataPath | null
   numbered: boolean
}

export type ComparisonProblem =
   /** No declared field gives the path, or the right-hand field, a type. */
   | 'undeclaredPath'
   /** An item path, left or right, where no repeat over its array is in force. */
   | 'outOfScope'
   /** The row number or the outline read where items are not numbered yet. */
   | 'rowNumber'
   /** An operator the type does not take. */
   | 'operator'
   /** An operand missing, extra, or of the wrong shape or type. */
   | 'operand'

export interface ConditionProblem {
   comparison: Comparison
   problem:    ComparisonProblem
}

// #############
// # CONSTANTS #
// #############

const JOINS: readonly ConditionJoin[] = ['all', 'any']

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

const EFFECT_FLAGS = ['bold', 'italic', 'underline', 'strikethrough'] as const

// #########
// # SHAPE #
// #########

function isOperandWellFormed(comparison: Comparison): boolean {
   const operand = comparison.operand as Record<string, unknown> | undefined
   const kind = operandKind(comparison.operator)
   if (kind === 'none') return operand === undefined
   if (operand === undefined || typeof operand !== 'object' || operand === null) return false
   const keys = Object.keys(operand)
   if (keys.length !== 1) return false
   if (kind === 'list') {
      return Array.isArray(operand.values) && operand.values.length > 0 && operand.values.every(entry => typeof entry === 'string')
   }
   if ('field' in operand) return typeof operand.field === 'string'
   if (!('value' in operand)) return false
   const value = operand.value
   if (isDateOperator(comparison.operator)) return typeof value === 'string' && isIsoDate(value)
   if (isOrderOperator(comparison.operator)) return typeof value === 'number' && Number.isFinite(value)
   if (comparison.operator === 'equals' || comparison.operator === 'notEquals') {
      return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
   }
   return typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
}

function isComparisonWellFormed(term: unknown): term is Comparison {
   if (typeof term !== 'object' || term === null) return false
   const comparison = term as Comparison
   return typeof comparison.path === 'string' && COMPARISON_OPERATORS.includes(comparison.operator) && isOperandWellFormed(comparison)
}

/** Whether a condition has the one shape a condition takes: a join and at least one term, a group holding a
 *  join and at least one comparison, every comparison an operator with the operand it takes. */
export function isConditionWellFormed(condition: Condition): boolean {
   if (!JOINS.includes(condition.join) || !Array.isArray(condition.terms) || condition.terms.length === 0) return false
   return condition.terms.every(term => {
      if ('comparisons' in term) {
         return JOINS.includes(term.join) && Array.isArray(term.comparisons) && term.comparisons.length > 0 && term.comparisons.every(isComparisonWellFormed)
      }
      return isComparisonWellFormed(term)
   })
}

/** Whether effects set at least one look and every look they set is valid. */
export function areEffectsValid(effects: StyleEffects): boolean {
   const entries = Object.entries(effects).filter(([, value]) => value !== undefined)
   if (entries.length === 0) return false
   return entries.every(([key, value]) => {
      if ((EFFECT_FLAGS as readonly string[]).includes(key)) return value === true
      if (key === 'color' || key === 'background') return typeof value === 'string' && COLOR_PATTERN.test(value)
      return false
   })
}

// ##########
// # FIELDS #
// ##########

/** Every comparison of a condition, groups flattened, in order. */
export function conditionComparisons(condition: Condition): Comparison[] {
   return condition.terms.flatMap(term => ('comparisons' in term ? term.comparisons : [term]))
}

/** Why a path cannot be read at a scope, or null when it can. */
function pathProblem(fields: readonly DataField[], path: DataPath, scope: RuleScope): ComparisonProblem | null {
   if (valueTypeAt(fields, path) === null) return 'undeclaredPath'
   if (!isPathInScope(path, scope.array)) return 'outOfScope'
   // An item's level is known before the items are numbered, so the filter may read it; its number and outline not.
   const reserved = reservedFieldOf(path)
   if (reserved !== null && reserved.key !== LEVEL_KEY && !scope.numbered) return 'rowNumber'
   return null
}

function literalMatches(value: string | number | boolean, type: DataFieldType): boolean {
   switch (type) {
      case 'string':  return typeof value === 'string'
      case 'number':  return typeof value === 'number' && Number.isFinite(value)
      case 'date':    return typeof value === 'string' && isIsoDate(value)
      case 'boolean': return typeof value === 'boolean'
      default:        return false
   }
}

/** The type of the value the operand of a comparison on `leftType` holds: the item type for contains. */
function operandType(fields: readonly DataField[], comparison: Comparison, leftType: DataFieldType): DataFieldType | null {
   if (comparison.operator !== 'contains' && comparison.operator !== 'notContains') return leftType
   const array = fieldAt(fields, comparison.path)
   return array === null ? null : plainItemType(array)
}

function operandProblem(fields: readonly DataField[], operand: ComparisonOperand, type: DataFieldType, scope: RuleScope): ComparisonProblem | null {
   if ('values' in operand) return type === 'string' ? null : 'operand'
   if ('value' in operand) return literalMatches(operand.value, type) ? null : 'operand'
   const problem = pathProblem(fields, operand.field, scope)
   if (problem !== null) return problem
   return valueTypeAt(fields, operand.field) === type ? null : 'operand'
}

/** Why a comparison is incomplete at a scope, or null when it is complete. */
export function comparisonProblem(fields: readonly DataField[], comparison: Comparison, scope: RuleScope): ComparisonProblem | null {
   if (!isComparisonWellFormed(comparison)) return 'operand'
   const pathIssue = pathProblem(fields, comparison.path, scope)
   if (pathIssue !== null) return pathIssue
   const leftType = valueTypeAt(fields, comparison.path) as DataFieldType
   const array = leftType === 'array' ? fieldAt(fields, comparison.path) : null
   const operators = operatorsFor(leftType, { plainItems: array !== null && holdsComparableItems(array), ...builtInOptions(comparison.path) })
   if (!operators.includes(comparison.operator)) return 'operator'
   if (comparison.operand === undefined) return null
   const type = operandType(fields, comparison, leftType)
   return type === null ? 'operand' : operandProblem(fields, comparison.operand, type, scope)
}

/** The comparisons of a condition that are incomplete at a scope, each with its reason. Empty = complete. */
export function conditionProblems(fields: readonly DataField[], condition: Condition, scope: RuleScope): ConditionProblem[] {
   const problems: ConditionProblem[] = []
   for (const comparison of conditionComparisons(condition)) {
      const problem = comparisonProblem(fields, comparison, scope)
      if (problem !== null) problems.push({ comparison, problem })
   }
   return problems
}

/** Whether a condition is complete at a scope: well formed, every comparison complete. */
export function isConditionComplete(fields: readonly DataField[], condition: Condition, scope: RuleScope): boolean {
   return isConditionWellFormed(condition) && conditionProblems(fields, condition, scope).length === 0
}

/** Whether a visibility or a style rule applies at a scope: its condition complete and, for a style rule, at
 *  least one valid effect. */
export function isRuleComplete(fields: readonly DataField[], rule: Visibility | StyleRule, scope: RuleScope): boolean {
   if ('effects' in rule && !areEffectsValid(rule.effects)) return false
   return isConditionComplete(fields, rule.condition, scope)
}
