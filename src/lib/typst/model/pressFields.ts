/*
 * The rules a data field keeps and the tree edits on the field list. A format belongs to one data type (a
 * date never prints as money); decimals go with number formats and a currency with money only; an array
 * declares the one type of its items; an object, or an array of objects, holds child fields and nothing else
 * does; sibling keys are unique. An array of plain values prints its items with the formats of its item type.
 * The parser and every field operation check the same rules here.
 */

// -- Utils Imports --
import { fieldAt, isDataKey, itemValueArray, parseDataPath, rowNumberArray } from './dataPath'

// -- Type Imports --
import type { DataPathSegment } from './dataPath'
import type { ArrayItemType, DataField, DataFieldFormat, DataFieldType, DataPath } from './types'

// #############
// # CONSTANTS #
// #############

export const DATA_FIELD_TYPES: readonly DataFieldType[] = ['string', 'number', 'date', 'boolean', 'color', 'image', 'object', 'array']

export const ARRAY_ITEM_TYPES: readonly ArrayItemType[] = ['string', 'number', 'date', 'boolean', 'color', 'image', 'object']

export const DATA_FIELD_FORMATS: readonly DataFieldFormat[] = ['text', 'number', 'amount', 'money', 'percent', 'date', 'shortDate', 'isoDate']

/** The formats a type may print with; the first is its own, used when the field names none. */
const FORMATS_BY_TYPE: Record<DataFieldType, readonly DataFieldFormat[]> = {
   string:  ['text'],
   number:  ['number', 'amount', 'money', 'percent'],
   date:    ['date', 'shortDate', 'isoDate'],
   boolean: [],
   color:   [],
   image:   [],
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

/** Whether a field holds child fields: an object, or an array of objects. */
export function holdsFields(field: Pick<DataField, 'type' | 'itemType'>): boolean {
   return field.type === 'object' || (field.type === 'array' && field.itemType === 'object')
}

/** The item type of an array of plain values, or null for any other field. */
export function plainItemType(field: Pick<DataField, 'type' | 'itemType'>): Exclude<ArrayItemType, 'object'> | null {
   return field.type === 'array' && field.itemType !== undefined && field.itemType !== 'object' ? field.itemType : null
}

/** Whether an array's items are plain values a rule can look for in it: not objects, colors or images, which a
 *  rule only tests for presence. */
export function holdsComparableItems(field: Pick<DataField, 'type' | 'itemType'>): boolean {
   const itemType = plainItemType(field)
   return itemType !== null && itemType !== 'color' && itemType !== 'image'
}

/** The type of what a field prints: its own, or its items' for an array of plain values. */
export function printedType(field: Pick<DataField, 'type' | 'itemType'>): DataFieldType {
   return plainItemType(field) ?? field.type
}

export function formatsForField(field: Pick<DataField, 'type' | 'itemType'>): readonly DataFieldFormat[] {
   return FORMATS_BY_TYPE[printedType(field)]
}

/** How a field prints: its format, else its printed type's own; null for a type that prints nothing itself. */
export function effectiveFormat(field: DataField): DataFieldFormat | null {
   return field.format ?? formatsForField(field)[0] ?? null
}

/** The field whose format prints the value at `path`: the field itself, or the array for its item itself. */
export function printingFieldAt(fields: readonly DataField[], path: DataPath): DataField | null {
   const array = itemValueArray(path)
   if (array === null) return fieldAt(fields, path)
   const field = fieldAt(fields, array)
   return field !== null && plainItemType(field) !== null ? field : null
}

/** The type of the value a path reads, or null when no declared field gives it one: a field's own type, the
 *  item type for the item itself of an array of plain values ('tags[]'), a number for a row number
 *  ('items[].#'). */
export function valueTypeAt(fields: readonly DataField[], path: DataPath): DataFieldType | null {
   const counted = rowNumberArray(path)
   if (counted !== null) return fieldAt(fields, counted)?.type === 'array' ? 'number' : null
   const array = itemValueArray(path)
   if (array !== null) {
      const field = fieldAt(fields, array)
      return field === null ? null : plainItemType(field)
   }
   return fieldAt(fields, path)?.type ?? null
}

function areKeysUnique(fields: readonly DataField[]): boolean {
   return new Set(fields.map(field => field.key)).size === fields.length
}

/** Whether a field, and every field under it, keeps the rules. */
export function isFieldShapeValid(field: DataField): boolean {
   if (!isDataKey(field.key) || !DATA_FIELD_TYPES.includes(field.type)) return false
   if ((field.type === 'array') !== (field.itemType !== undefined)) return false
   if (field.itemType !== undefined && !ARRAY_ITEM_TYPES.includes(field.itemType)) return false
   if (field.format !== undefined && !formatsForField(field).includes(field.format)) return false
   if (field.digits !== undefined && (printedType(field) !== 'number' || !Number.isInteger(field.digits) || field.digits < 0 || field.digits > MAX_DIGITS)) return false
   if (field.currency !== undefined && (field.format !== 'money' || !CURRENCY_PATTERN.test(field.currency))) return false
   if (holdsFields(field) !== (field.fields !== undefined)) return false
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
         if (segment.array) return null
         next = update(field)
      } else {
         if (segment.array ? !(field.type === 'array' && holdsFields(field)) : field.type !== 'object') return null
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
 *  of objects at `parentPath`. Null when that parent holds no fields. */
export function siblingsAt(fields: readonly DataField[], parentPath: DataPath | null): readonly DataField[] | null {
   if (parentPath === null) return fields
   const parent = fieldAt(fields, parentPath)
   return parent !== null && holdsFields(parent) ? parent.fields ?? [] : null
}

/** The field list with `siblings` replacing the children of `parentPath` (the root for null). */
export function replaceSiblings(fields: readonly DataField[], parentPath: DataPath | null, siblings: DataField[]): DataField[] | null {
   if (parentPath === null) return siblings
   return updateFieldAt(fields, parentPath, field => holdsFields(field) ? { ...field, fields: siblings } : field)
}
