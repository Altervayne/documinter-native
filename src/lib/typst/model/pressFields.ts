/*
 * The rules a data field keeps and the tree edits on the field list. A format belongs to one data type (a
 * date never prints as money); decimals go with number formats and a currency with money only; an object or
 * an array holds child fields and a value type never does; sibling keys are unique. The parser and every
 * field operation check the same rules here.
 */

// -- Utils Imports --
import { fieldAt, isDataKey, parseDataPath } from './dataPath'

// -- Type Imports --
import type { DataPathSegment } from './dataPath'
import type { DataField, DataFieldFormat, DataFieldType, DataPath } from './types'

// #############
// # CONSTANTS #
// #############

export const DATA_FIELD_TYPES: readonly DataFieldType[] = ['string', 'number', 'date', 'boolean', 'object', 'array']

export const DATA_FIELD_FORMATS: readonly DataFieldFormat[] = ['text', 'number', 'amount', 'money', 'percent', 'date']

/** The formats a type may print with; the first is its own, used when the field names none. */
const FORMATS_BY_TYPE: Record<DataFieldType, readonly DataFieldFormat[]> = {
   string:  ['text'],
   number:  ['number', 'amount', 'money', 'percent'],
   date:    ['date'],
   boolean: [],
   object:  [],
   array:   [],
}

const CURRENCY_PATTERN = /^[A-Z]{3}$/

/** More decimals than a double can hold add nothing. */
const MAX_DIGITS = 15

// #########
// # RULES #
// #########

export function isContainerType(type: DataFieldType): boolean {
   return type === 'object' || type === 'array'
}

export function formatsForType(type: DataFieldType): readonly DataFieldFormat[] {
   return FORMATS_BY_TYPE[type]
}

/** How a field prints: its format, else its type's own; null for a type that prints nothing itself. */
export function effectiveFormat(field: DataField): DataFieldFormat | null {
   return field.format ?? FORMATS_BY_TYPE[field.type][0] ?? null
}

function areKeysUnique(fields: readonly DataField[]): boolean {
   return new Set(fields.map(field => field.key)).size === fields.length
}

/** Whether a field, and every field under it, keeps the rules. */
export function isFieldShapeValid(field: DataField): boolean {
   if (!isDataKey(field.key) || !DATA_FIELD_TYPES.includes(field.type)) return false
   if (field.format !== undefined && !FORMATS_BY_TYPE[field.type].includes(field.format)) return false
   if (field.digits !== undefined && (field.type !== 'number' || !Number.isInteger(field.digits) || field.digits < 0 || field.digits > MAX_DIGITS)) return false
   if (field.currency !== undefined && (field.format !== 'money' || !CURRENCY_PATTERN.test(field.currency))) return false
   if (isContainerType(field.type) !== (field.fields !== undefined)) return false
   if (field.fields !== undefined) return areKeysUnique(field.fields) && field.fields.every(isFieldShapeValid)
   return true
}

export function areFieldsValid(fields: readonly DataField[]): boolean {
   return areKeysUnique(fields) && fields.every(isFieldShapeValid)
}

// ##############
// # TREE EDITS #
// ##############

/** The field list with the field at `path` replaced by `update`'s result (removed when it returns null),
 *  or null when no field sits at `path`. Returns the list itself when `update` returns the field. */
export function updateFieldAt(fields: readonly DataField[], path: DataPath, update: (field: DataField) => DataField | null): DataField[] | null {
   const parsed = parseDataPath(path)
   if (parsed === null) return null
   const segments: readonly DataPathSegment[] = parsed
   function visit(level: readonly DataField[], depth: number): DataField[] | null {
      const segment = segments[depth]
      const index = level.findIndex(field => field.key === segment.key)
      if (index === -1) return null
      const field = level[index]
      const isLast = depth === segments.length - 1
      let next: DataField | null
      if (isLast) {
         next = update(field)
      } else {
         if (segment.array ? field.type !== 'array' : field.type !== 'object') return null
         const children = visit(field.fields ?? [], depth + 1)
         if (children === null) return null
         next = children === field.fields ? field : { ...field, fields: children }
      }
      if (next === field) return level as DataField[]
      const copy = level.slice()
      if (next === null) copy.splice(index, 1)
      else copy[index] = next
      return copy
   }
   return visit(fields, 0)
}

/** The sibling list a new field joins: the root for a null parent, else the children of the object or array
 *  at `parentPath`. Null when that parent is not an object or an array. */
export function siblingsAt(fields: readonly DataField[], parentPath: DataPath | null): readonly DataField[] | null {
   if (parentPath === null) return fields
   const parent = fieldAt(fields, parentPath)
   return parent !== null && isContainerType(parent.type) ? parent.fields ?? [] : null
}

/** The field list with `siblings` replacing the children of `parentPath` (the root for null). */
export function replaceSiblings(fields: readonly DataField[], parentPath: DataPath | null, siblings: DataField[]): DataField[] | null {
   if (parentPath === null) return siblings
   return updateFieldAt(fields, parentPath, field => isContainerType(field.type) ? { ...field, fields: siblings } : field)
}
