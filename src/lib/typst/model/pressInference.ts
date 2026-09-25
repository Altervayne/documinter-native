/*
 * The field list read from sample data, and its merge into the fields the typographer already owns. A
 * string is a string, or a date when every value of the key is an ISO calendar date; a number is a number;
 * an object is an object; an array's items share one type, read the same way, and an array of objects has item
 * fields read across every item of every sample. Formats are left to each type's own: money and percentages
 * look like any number in the data. The merge only appends: an existing field keeps its type, label, format,
 * required flag and note.
 */

// -- Utils Imports --
import { childPath, isDataKey } from './dataPath'
import { isJsonObject } from './jsonText'
import { isIsoDate } from './pressData'
import { holdsFields } from './pressFields'

// -- Type Imports --
import type { JsonObject, JsonValue } from './jsonText'
import type { ArrayItemType, DataField, DataFieldType, DataPath } from './types'

// #########
// # TYPES #
// #########

export interface InferredFields {
   fields:    DataField[]
   /** Keys that are never fields: a key a path cannot address, or an array whose items mix types. */
   skipped:   DataPath[]
   /** Keys whose values disagree on their type across the samples; the first type seen is kept. */
   conflicts: DataPath[]
}

export interface FieldMerge {
   /** The existing list itself when nothing was added. */
   fields:    DataField[]
   added:     DataPath[]
   /** Inferred fields whose type or item type differs from the existing field's; the existing field is kept. */
   conflicts: DataPath[]
}

/** What one value looks like: a field type, with the item type of an array ('emptyArray' says nothing about
 *  its items; 'mixedArray' mixes item types). */
type ValueShape = Exclude<DataFieldType, 'array'> | `array:${ArrayItemType}` | 'emptyArray' | 'mixedArray'

// #############
// # INFERENCE #
// #############

function plainShape(value: JsonValue): Exclude<ArrayItemType, 'object'> | 'object' | null {
   if (value === null) return null
   if (typeof value === 'string') return isIsoDate(value) ? 'date' : 'string'
   if (typeof value === 'number') return 'number'
   if (typeof value === 'boolean') return 'boolean'
   if (Array.isArray(value)) return null
   return 'object'
}

/** The one type the items of an array share: dates among strings make strings; nulls say nothing. */
function itemShape(items: readonly JsonValue[]): ValueShape {
   if (items.some(Array.isArray)) return 'mixedArray'
   const shapes = new Set(items.map(plainShape).filter(shape => shape !== null))
   if (shapes.size === 2 && shapes.has('date') && shapes.has('string')) return 'array:string'
   if (shapes.size > 1) return 'mixedArray'
   const [shape] = shapes
   return shape === undefined ? 'emptyArray' : `array:${shape}`
}

function shapeOf(value: JsonValue): ValueShape | null {
   if (Array.isArray(value)) return itemShape(value)
   return plainShape(value)
}

/** The shape all values of one key agree on. A key holding both dates and other strings is a string, and so is
 *  an array holding dates in one sample and other strings in another. */
function commonShape(values: readonly JsonValue[]): { shape: ValueShape; conflict: boolean } {
   let shapes = values.map(shapeOf).filter((shape): shape is ValueShape => shape !== null)
   if (shapes.some(shape => shape.startsWith('array:') || shape === 'mixedArray')) shapes = shapes.filter(shape => shape !== 'emptyArray')
   if (shapes.length === 0) return { shape: 'string', conflict: false }
   if (shapes.every(shape => shape === 'emptyArray')) return { shape: 'array:object', conflict: false }
   const distinct = new Set(shapes)
   if (distinct.size === 2 && distinct.has('date') && distinct.has('string')) return { shape: 'string', conflict: false }
   if (distinct.size === 2 && distinct.has('array:date') && distinct.has('array:string')) return { shape: 'array:string', conflict: false }
   return { shape: shapes[0], conflict: distinct.size > 1 }
}

function inferLevel(objects: readonly JsonObject[], parentPath: DataPath | null, parentIsArray: boolean, report: InferredFields): DataField[] {
   const keys: string[] = []
   for (const object of objects) for (const key of Object.keys(object)) if (!keys.includes(key)) keys.push(key)
   const fields: DataField[] = []
   for (const key of keys) {
      const path = childPath(parentPath, parentIsArray, key)
      const values = objects.filter(object => Object.hasOwn(object, key)).map(object => object[key])
      const { shape, conflict } = commonShape(values)
      if (!isDataKey(key) || shape === 'mixedArray') {
         report.skipped.push(path)
         continue
      }
      if (conflict) report.conflicts.push(path)
      let field: DataField
      if (shape.startsWith('array:')) {
         const itemType = shape.slice('array:'.length) as ArrayItemType
         field = { key, type: 'array', itemType }
         if (itemType === 'object') {
            const items = values.flatMap(value => Array.isArray(value) ? value.filter(isJsonObject) : [])
            field.fields = inferLevel(items, path, true, report)
         }
      } else {
         field = { key, type: shape as DataFieldType }
         if (shape === 'object') field.fields = inferLevel(values.filter(isJsonObject), path, false, report)
      }
      fields.push(field)
   }
   return fields
}

/** The fields the given sample roots hold, keys in first-seen order. */
export function inferFields(objects: readonly JsonObject[]): InferredFields {
   const report: InferredFields = { fields: [], skipped: [], conflicts: [] }
   report.fields = inferLevel(objects, null, false, report)
   return report
}

// #########
// # MERGE #
// #########

function mergeLevel(existing: DataField[], inferred: readonly DataField[], parentPath: DataPath | null, parentIsArray: boolean, merge: FieldMerge): DataField[] {
   let result = existing
   const replace = (index: number, field: DataField): void => {
      if (result === existing) result = existing.slice()
      result[index] = field
   }
   for (const candidate of inferred) {
      const path = childPath(parentPath, parentIsArray, candidate.key)
      const index = result.findIndex(field => field.key === candidate.key)
      if (index === -1) {
         result = [...result, candidate]
         merge.added.push(path)
         continue
      }
      const current = result[index]
      if (current.type !== candidate.type || current.itemType !== candidate.itemType) {
         merge.conflicts.push(path)
         continue
      }
      if (holdsFields(current)) {
         const children = current.fields ?? []
         const mergedChildren = mergeLevel(children, candidate.fields ?? [], path, current.type === 'array', merge)
         if (mergedChildren !== children) replace(index, { ...current, fields: mergedChildren })
      }
   }
   return result
}

/** `inferred` merged into `existing`: new keys are appended at their level, existing fields are kept. */
export function mergeFields(existing: DataField[], inferred: readonly DataField[]): FieldMerge {
   const merge: FieldMerge = { fields: existing, added: [], conflicts: [] }
   merge.fields = mergeLevel(existing, inferred, null, false, merge)
   return merge
}
