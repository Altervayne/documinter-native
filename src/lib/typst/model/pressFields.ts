/*
 * The rules a data field keeps and the tree edits on the field list. A format belongs to one data type (a
 * date never prints as money); decimals go with number formats and a currency with money only; an array
 * declares the one type of its items; an object, or an array of objects, holds child fields and nothing else
 * does; sibling keys are unique. An array of plain values prints its items with the formats of its item type.
 * The parser and every field operation check the same rules here.
 */

// -- Utils Imports --
import { OUTLINE_KEY, arrayAncestors, childPath, fieldAt, isDataKey, itemValueArray, parseDataPath, reservedFieldOf, walkFields } from './dataPath'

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
 *  item type for the item itself of an array of plain values ('tags[]'), a number for a row number or a level
 *  ('items[].#', 'items[].#level'), a string for an outline ('items[].#outline'). */
export function valueTypeAt(fields: readonly DataField[], path: DataPath): DataFieldType | null {
   const reserved = reservedFieldOf(path)
   if (reserved !== null) return fieldAt(fields, reserved.array)?.type !== 'array' ? null : reserved.key === OUTLINE_KEY ? 'string' : 'number'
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

/** Whether a field, and every field under it, keeps the rules. A recursive flag is only checked for its value
 *  here, and spares an array of objects its `fields`: where it may stand is clearMisplacedRecursion's to repair. */
export function isFieldShapeValid(field: DataField): boolean {
   if (!isDataKey(field.key) || !DATA_FIELD_TYPES.includes(field.type)) return false
   if ((field.type === 'array') !== (field.itemType !== undefined)) return false
   if (field.itemType !== undefined && !ARRAY_ITEM_TYPES.includes(field.itemType)) return false
   if (field.format !== undefined && !formatsForField(field).includes(field.format)) return false
   if (field.digits !== undefined && (printedType(field) !== 'number' || !Number.isInteger(field.digits) || field.digits < 0 || field.digits > MAX_DIGITS)) return false
   if (field.currency !== undefined && (field.format !== 'money' || !CURRENCY_PATTERN.test(field.currency))) return false
   if (field.recursive !== undefined && field.recursive !== true) return false
   const spared = field.recursive === true && field.fields === undefined
   if (holdsFields(field) !== (field.fields !== undefined) && !(spared && holdsFields(field))) return false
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
 *  of objects at `parentPath`. Null when that parent holds no fields, a recursive field included (its items are
 *  the enclosing array's). */
export function siblingsAt(fields: readonly DataField[], parentPath: DataPath | null): readonly DataField[] | null {
   if (parentPath === null) return fields
   const parent = fieldAt(fields, parentPath)
   return parent !== null && holdsFields(parent) && parent.recursive !== true ? parent.fields ?? [] : null
}

/** The field list with `siblings` replacing the children of `parentPath` (the root for null). */
export function replaceSiblings(fields: readonly DataField[], parentPath: DataPath | null, siblings: DataField[]): DataField[] | null {
   if (parentPath === null) return siblings
   return updateFieldAt(fields, parentPath, field => holdsFields(field) ? { ...field, fields: siblings } : field)
}

// #############
// # RECURSION #
// #############

/** Whether a field may carry the recursive flag where it stands: an array of objects holding no fields of its own,
 *  inside the items of an array of objects. */
export function mayBeRecursive(field: DataField, isInItem: boolean): boolean {
   return isInItem && field.type === 'array' && field.itemType === 'object' && field.fields === undefined
}

/** The paths of the recursive fields in a field list, at every depth, in field order. */
export function recursivePaths(fields: readonly DataField[]): DataPath[] {
   const paths: DataPath[] = []
   walkFields(fields, (field, path) => {
      if (field.recursive === true) paths.push(path)
   })
   return paths
}

/** The field list with every recursive flag that may not stand where it is cleared (mayBeRecursive): on a field
 *  that is not an array of objects, on one holding fields, or outside the items of every array of objects. A
 *  cleared array of objects without fields gets an empty list of them. `cleared` lists their paths, in field
 *  order; the list itself comes back when none is cleared. */
export function clearMisplacedRecursion(fields: readonly DataField[]): { fields: DataField[]; cleared: DataPath[] } {
   const cleared: DataPath[] = []
   function visit(level: readonly DataField[], parentPath: DataPath | null, parentIsArray: boolean, isInItem: boolean): DataField[] {
      let result = level as DataField[]
      level.forEach((field, index) => {
         const path = childPath(parentPath, parentIsArray, field.key)
         let next = field
         if (field.recursive !== undefined && !mayBeRecursive(field, isInItem)) {
            cleared.push(path)
            const { recursive: _cleared, ...rest } = field
            next = holdsFields(rest) && rest.fields === undefined ? { ...rest, fields: [] } : rest
         }
         if (next.fields !== undefined) {
            const children = visit(next.fields, path, next.type === 'array', isInItem || next.type === 'array')
            if (children !== next.fields) next = { ...next, fields: children }
         }
         if (next === field) return
         if (result === level) result = level.slice()
         result[index] = next
      })
      return result
   }
   return { fields: visit(fields, null, false, false), cleared }
}

/** Whether the array field at `path` can be declared "Same as the enclosing array": it holds objects (or is not told
 *  to hold anything else) and sits inside the items of another array. */
export function canBeRecursive(fields: readonly DataField[], path: DataPath): boolean {
   const field = fieldAt(fields, path)
   return field !== null && field.type === 'array' && (field.itemType ?? 'object') === 'object' && arrayAncestors(path).length > 0
}

/** The canonical paths of the recursive arrays directly under the items of the array at `array`
 *  ('lines[].sub_lines' for 'lines'), in field order: what a table repeating over it can nest. */
export function nestableFieldsOf(fields: readonly DataField[], array: DataPath): DataPath[] {
   const items = fieldAt(fields, array)
   if (items === null || items.type !== 'array') return []
   return (items.fields ?? []).filter(child => child.type === 'array' && child.recursive === true).map(child => childPath(array, true, child.key))
}

/** The arrays directly under the items of the array at `array` that are not recursive, which a table cannot nest
 *  (listed beside the reason), in field order. */
export function otherArraysUnder(fields: readonly DataField[], array: DataPath): DataPath[] {
   const items = fieldAt(fields, array)
   if (items === null || items.type !== 'array') return []
   return (items.fields ?? []).filter(child => child.type === 'array' && child.recursive !== true).map(child => childPath(array, true, child.key))
}

/** Whether any field of the document is declared "Same as the enclosing array". */
export function hasRecursiveField(fields: readonly DataField[]): boolean {
   return recursivePaths(fields).length > 0
}
