/*
 * The operator menu of a comparison, by the type of the field it reads: the tests of that type first, then a
 * separator and the presence pair every type takes. Numbers read as their ASCII symbol in the row and as the
 * symbol and the words in the menu; every other type reads in words. The row number of an item is always there,
 * so it takes the number tests only.
 */

// -- Utils Imports --
import { fieldAt, reservedFieldOf } from '../model/dataPath'
import { holdsComparableItems, plainItemType, valueTypeAt } from '../model/pressFields'
import { builtInOptions, operatorsFor } from '../model/ruleOperators'

// -- Type Imports --
import type { ComparisonOperator } from '../model/ruleTypes'
import type { DataField, DataFieldType, DataPath } from '../model/types'
import type { T } from '../../i18n'

// #########
// # TYPES #
// #########

export type OperatorMenuEntry = { kind: 'operator'; operator: ComparisonOperator } | { kind: 'separator' }

/** What the operators of a field compare: its own type, the items of an array of plain values, or only
 *  presence (an object, a color, an image, an array of them, a path no field declares). */
export type OperatorFamily = 'string' | 'number' | 'date' | 'boolean' | 'plainArray' | 'presence'

// #############
// # CONSTANTS #
// #############

const PRESENCE: readonly ComparisonOperator[] = ['present', 'absent']

const TESTS_BY_FAMILY: Record<OperatorFamily, readonly ComparisonOperator[]> = {
   string:     ['equals', 'notEquals', 'oneOf', 'notOneOf'],
   number:     ['equals', 'notEquals', 'greater', 'greaterOrEqual', 'less', 'lessOrEqual'],
   date:       ['on', 'notOn', 'before', 'after', 'onOrBefore', 'onOrAfter'],
   boolean:    ['isTrue', 'isFalse'],
   plainArray: ['contains', 'notContains'],
   presence:   [],
}

const NUMBER_SYMBOLS: Partial<Record<ComparisonOperator, string>> = {
   equals: '=', notEquals: '!=', greater: '>', greaterOrEqual: '>=', less: '<', lessOrEqual: '<=',
}

// ##############
// # PUBLIC API #
// ##############

/** The family of the field a path reads, or 'presence' when no declared field types it. */
export function operatorFamily(fields: readonly DataField[], path: DataPath): OperatorFamily {
   if (reservedFieldOf(path) !== null) {
      const builtIn = valueTypeAt(fields, path)
      return builtIn === null ? 'presence' : builtIn === 'string' ? 'string' : 'number'
   }
   const type = valueTypeAt(fields, path)
   if (type === null || type === 'object' || type === 'color' || type === 'image') return 'presence'
   if (type === 'array') {
      const array = fieldAt(fields, path)
      return array !== null && holdsComparableItems(array) ? 'plainArray' : 'presence'
   }
   return type
}

/** The menu of a comparison reading `path`, in order, a separator before the presence pair. */
export function operatorMenu(fields: readonly DataField[], path: DataPath): OperatorMenuEntry[] {
   const family = operatorFamily(fields, path)
   const tests = TESTS_BY_FAMILY[family].map((operator): OperatorMenuEntry => ({ kind: 'operator', operator }))
   // A built-in field of an item is always there: no presence test.
   if (reservedFieldOf(path) !== null && family !== 'presence') return tests
   const presence = PRESENCE.map((operator): OperatorMenuEntry => ({ kind: 'operator', operator }))
   return tests.length === 0 ? presence : [...tests, { kind: 'separator' }, ...presence]
}

/** Whether a menu offers an operator (its field's type takes it). */
export function menuOffers(fields: readonly DataField[], path: DataPath, operator: ComparisonOperator): boolean {
   return operatorMenu(fields, path).some(entry => entry.kind === 'operator' && entry.operator === operator)
}

/** The type a comparison's operand holds: the item type for contains, else the field's own. Null when no
 *  declared field types the path. */
export function operandTypeOf(fields: readonly DataField[], path: DataPath, operator: ComparisonOperator | null): DataFieldType | null {
   if (operator === 'contains' || operator === 'notContains') {
      const array = fieldAt(fields, path)
      return array === null ? null : plainItemType(array)
   }
   return valueTypeAt(fields, path)
}

/** The ASCII symbol a number test reads as, or null. */
export function numberSymbol(operator: ComparisonOperator, family: OperatorFamily): string | null {
   return family === 'number' ? NUMBER_SYMBOLS[operator] ?? null : null
}

/** The operator in words, in the interface language. */
export function operatorWords(operator: ComparisonOperator, family: OperatorFamily, t: T): string {
   switch (operator) {
      case 'present':        return t.typstOpHasValue
      case 'absent':         return t.typstOpHasNoValue
      case 'equals':         return t.typstOpEquals
      case 'notEquals':      return t.typstOpNotEquals
      case 'oneOf':          return t.typstOpOneOf
      case 'notOneOf':       return t.typstOpNotOneOf
      case 'greater':        return t.typstOpGreater
      case 'greaterOrEqual': return t.typstOpAtLeast
      case 'less':           return t.typstOpLess
      case 'lessOrEqual':    return t.typstOpAtMost
      case 'on':             return family === 'date' ? t.typstOpDateOn : t.typstOpEquals
      case 'notOn':          return t.typstOpDateNotOn
      case 'before':         return t.typstOpDateBefore
      case 'after':          return t.typstOpDateAfter
      case 'onOrBefore':     return t.typstOpDateOnOrBefore
      case 'onOrAfter':      return t.typstOpDateOnOrAfter
      case 'isTrue':         return t.typstOpTrue
      case 'isFalse':        return t.typstOpFalse
      case 'contains':       return t.typstOpContains
      case 'notContains':    return t.typstOpNotContains
   }
}

/** The operator as a comparison row shows it: the symbol of a number test, the words otherwise. */
export function operatorShort(operator: ComparisonOperator, family: OperatorFamily, t: T): string {
   return numberSymbol(operator, family) ?? operatorWords(operator, family, t)
}

/** Whether the model's operator table agrees with the menu (every menu operator is one the type takes). */
export function isMenuConsistent(fields: readonly DataField[], path: DataPath): boolean {
   const type = valueTypeAt(fields, path)
   if (type === null) return true
   const array = type === 'array' ? fieldAt(fields, path) : null
   const allowed = operatorsFor(type, { plainItems: array !== null && plainItemType(array) !== null, ...builtInOptions(path) })
   return operatorMenu(fields, path).every(entry => entry.kind === 'separator' || allowed.includes(entry.operator))
}
