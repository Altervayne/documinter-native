/*
 * A new field is born with a value in every sample, so a chip bound to it never prints blank by accident: a
 * string takes its key made readable ("vat_number" gives "Vat number"), a number 1234.5, a date the day it was
 * made, a boolean true, an array three items. A value the developer's data already holds is never overwritten,
 * and a missing parent object is created on the way. The first field of a document also creates the first
 * sample and sets the document language, so the whole start of a Press is one undo step. A value still at its
 * seed follows the field: a retype or a rename gives it the new seed, so "Field" never stays in a number. A field of
 * a tree's items is seeded and reseeded in the sub-items at every depth too.
 */

// -- Utils Imports --
import { childPath, fieldAt, isDataKey, lastKey, parentOf, parseDataPath } from './dataPath'
import { withDocumentLanguage } from './documentLanguage'
import { isJsonObject, jsonNodeAt, readJsonText, setJsonValue, setOwn, withSubItems } from './jsonText'
import { addField, renameField, updateField } from './pressFieldOperations'
import { effectiveFormat, holdsFields } from './pressFields'
import { pressOf, withPress } from './pressLayer'
import { addSample } from './pressSampleOperations'
import { sampleObjectSteps, sampleSegments, withNestedRoutes } from './sampleReshape'

// -- Type Imports --
import type { DataPathSegment } from './dataPath'
import type { JsonObject, JsonStep, JsonValue } from './jsonText'
import type { FieldPropertiesPatch } from './pressFieldOperations'
import type { SampleSegment } from './sampleReshape'
import type { DataField, DataPath, DataSample, OperationResult, SampleId, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

const SEED_NUMBER = 1234.5
const SEED_ITEM_COUNT = 3
const SEED_COLOR = '#2f6b4f'

// The key a new Array field of items starts from, and the String field each of its items gets.
const NEW_ITEMS_KEY = 'items'
const NEW_ITEM_FIELD: DataField = { key: 'name', type: 'string' }

// #########
// # TYPES #
// #########

export interface FieldSeedOptions {
   /** Today, as an ISO date: the value a new date field starts with. */
   today:              string
   /** The JSON text the active sample takes instead of the seed (the text a chip replaced). */
   activeValueText?:   string
   /** The sample created when the document has none yet. */
   firstSample:        { id: SampleId; name: string }
   /** The document language set when the document names none. */
   language:           string
}

// #########
// # SEEDS #
// #########

/** A key made readable: "vat_number" gives "Vat number". */
export function readableKey(key: string): string {
   const words = key.replace(/[_-]+/g, ' ').trim()
   return words === '' ? key : words.charAt(0).toUpperCase() + words.slice(1)
}

function plainSeed(type: DataField['type'], key: string, today: string, index: number | null): JsonValue {
   switch (type) {
      case 'number':  return index === null ? SEED_NUMBER : index + 1
      case 'date':    return today
      case 'boolean': return index === null ? true : index % 2 === 0
      case 'object':  return {}
      case 'array':   return []
      case 'string':  return index === null ? readableKey(key) : `${readableKey(key)} ${index + 1}`
      case 'color':   return SEED_COLOR
      case 'image':   return index === null ? `samples/${key}.png` : `samples/${key}-${index + 1}.png`
   }
}

/** The value a field starts with in a sample. */
export function seedValue(field: DataField, today: string): JsonValue {
   if (field.type !== 'array') return plainSeed(field.type, field.key, today, null)
   return Array.from({ length: SEED_ITEM_COUNT }, (_, index) => holdsFields(field) ? {} : plainSeed(field.itemType ?? 'string', field.key, today, index))
}

/** A new item of an array of objects as the Sample data outline adds it: every plain field at an empty start (an
 *  empty string, 0 for an amount or money, 1 for any other number, false, today, the seed color), so a rule such as
 *  "total is 0" keeps it off the page until it is filled in. An image, an object or an array is left out. */
export function newItemValue(fields: readonly DataField[], today: string): JsonObject {
   const item: JsonObject = {}
   for (const field of fields) {
      let value: JsonValue | undefined
      switch (field.type) {
         case 'string':  value = ''; break
         case 'number': {
            const format = effectiveFormat(field)
            value = format === 'money' || format === 'amount' ? 0 : 1
            break
         }
         case 'boolean': value = false; break
         case 'date':    value = today; break
         case 'color':   value = SEED_COLOR; break
         default:        value = undefined
      }
      if (value !== undefined) setOwn(item, field.key, value)
   }
   return item
}

// ###########
// # SAMPLES #
// ###########

function valueAtSteps(root: JsonValue, steps: readonly JsonStep[]): JsonValue | undefined {
   let current: JsonValue | undefined = root
   for (const step of steps) {
      if (typeof step === 'number') current = Array.isArray(current) ? current[step] : undefined
      else current = isJsonObject(current) && Object.hasOwn(current, step) ? current[step] : undefined
      if (current === undefined) return undefined
   }
   return current
}

/** The steps from the data root to the objects a field under `parentPath` sits in: the parent's own segments,
 *  stepping into the items of the parent itself when it is an array. Null for a path that names no field. */
export function parentSegments(fields: readonly DataField[], parentPath: DataPath | null): DataPathSegment[] | null {
   if (parentPath === null) return []
   const segments = parseDataPath(parentPath)
   const parent = fieldAt(fields, parentPath)
   if (segments === null || parent === null) return null
   const last = segments[segments.length - 1]
   return [...segments.slice(0, -1), { key: last.key, array: parent.type === 'array' }]
}

/** A sample's text with `valueText` written at `key` in every object the parent segments reach (each item of
 *  an array on the way, and its sub-items where the segment names them), creating missing parent objects and leaving
 *  a value already there alone. */
export function seedSampleJson(json: string, segments: readonly SampleSegment[], key: string, valueText: string): string {
   let text = json
   let locations: JsonStep[][] = [[]]
   for (const segment of segments) {
      const next: JsonStep[][] = []
      for (const steps of locations) {
         const read = readJsonText(text)
         if (!read.ok) return json
         const here = [...steps, segment.key]
         const value = valueAtSteps(read.value, here)
         if (segment.array) {
            const array = jsonNodeAt(read.tree, here)
            if (array?.kind !== 'array') continue
            array.items.forEach((item, index) => {
               for (const found of withSubItems(item, [...here, index], segment.nested)) if (found.node.kind === 'object') next.push(found.steps)
            })
            continue
         }
         if (value === undefined) {
            const created = setJsonValue(text, here, '{}')
            if (created === null) continue
            text = created
         } else if (!isJsonObject(value)) {
            continue
         }
         next.push(here)
      }
      locations = next
   }
   for (const steps of locations) {
      const read = readJsonText(text)
      if (!read.ok) return json
      if (valueAtSteps(read.value, [...steps, key]) !== undefined) continue
      text = setJsonValue(text, [...steps, key], valueText) ?? text
   }
   return text
}

/** A sample's text with every value of the field at `path` that still equals `before` set to `after`. With the
 *  fields, the sub-items of a tree are reached at every depth. */
export function reseedSampleJson(json: string, path: DataPath, before: JsonValue, after: JsonValue, fields?: readonly DataField[]): string {
   const beforeText = JSON.stringify(before)
   const afterText = JSON.stringify(after)
   if (beforeText === afterText) return json
   const read = readJsonText(json)
   if (!read.ok) return json
   const key = lastKey(path)
   const segments = fields === undefined ? (parseDataPath(path) ?? []).slice(0, -1) : sampleSegments(fields, path)
   let text = json
   for (const steps of sampleObjectSteps(json, segments)) {
      if (JSON.stringify(valueAtSteps(read.value, [...steps, key])) !== beforeText) continue
      text = setJsonValue(text, [...steps, key], afterText) ?? text
   }
   return text
}

function reseeded(result: OperationResult, path: DataPath, before: JsonValue, after: JsonValue): OperationResult {
   const press = pressOf(result.document)
   const samples = press.samples.map((sample): DataSample => {
      const json = reseedSampleJson(sample.json, path, before, after, press.fields)
      return json === sample.json ? sample : { ...sample, json }
   })
   if (samples.every((sample, index) => sample === press.samples[index])) return result
   return { ...result, document: withPress(result.document, { ...press, samples }) }
}

// ##############
// # OPERATIONS #
// ##############

/** A key for a new field among `siblings`: `base`, else `base_2`, `base_3`... */
export function uniqueFieldKey(siblings: readonly DataField[], base: string): string {
   const stem = isDataKey(base) ? base : 'field'
   const taken = new Set(siblings.map(sibling => sibling.key))
   if (!taken.has(stem)) return stem
   let suffix = 2
   while (taken.has(`${stem}_${suffix}`)) suffix += 1
   return `${stem}_${suffix}`
}

/** Declares a field and gives it a value in every sample, in one step: the first field of a document also
 *  creates the first sample and sets the document language. Refused as addField refuses. Undo: structural. */
export function addSeededField(document: TypstDocument, parentPath: DataPath | null, index: number, field: DataField, options: FieldSeedOptions): OperationResult {
   const added = addField(document, parentPath, index, field)
   if (added.document === document) return added
   let next = added.document
   if (pressOf(next).samples.length === 0) {
      next = addSample(next, { id: options.firstSample.id, name: options.firstSample.name, json: '{}' }).document
   }
   const press = pressOf(next)
   const segments = withNestedRoutes(press.fields, parentSegments(press.fields, parentPath) ?? [])
   const seedText = JSON.stringify(seedValue(field, options.today))
   const samples = press.samples.map((sample): DataSample => {
      const valueText = sample.id === press.activeSample && options.activeValueText !== undefined ? options.activeValueText : seedText
      const json = seedSampleJson(sample.json, segments, field.key, valueText)
      return json === sample.json ? sample : { ...sample, json }
   })
   next = withPress(next, { ...press, samples })
   return { document: withDocumentLanguage(next, options.language), touched: [] }
}

/** Declares a new root Array field of items, each with a String field `name`, seeded in every sample, then runs
 *  `then` on it, all in one step: New Array field... wherever an array is chosen. Nothing changes when either part
 *  is refused. Undo: structural. */
export function withNewItemsArray(
   document: TypstDocument,
   options:  FieldSeedOptions,
   then:     (next: TypstDocument, array: DataPath) => OperationResult,
): OperationResult {
   const fields = pressOf(document).fields
   const key = uniqueFieldKey(fields, NEW_ITEMS_KEY)
   const array = addSeededField(document, null, fields.length, { key, type: 'array', itemType: 'object', fields: [] }, options)
   if (array.document === document) return array
   const named = addSeededField(array.document, key, 0, NEW_ITEM_FIELD, options)
   const done = then(named.document, key)
   return done.document === named.document ? { document, touched: [] } : done
}

/** Declares a Color or an Image field named after its type, in the item of `scope` where a Repeat or a repeated row
 *  reads one (else at the root), seeded in every sample, then runs `then` on its path, all in one step: New Color
 *  field... and New Image field... in the field picker of a bound property. Nothing changes when either part is
 *  refused. Undo: structural. */
export function withNewValueField(
   document: TypstDocument,
   scope:    DataPath | null,
   type:     'color' | 'image',
   options:  FieldSeedOptions,
   then:     (next: TypstDocument, path: DataPath) => OperationResult,
): OperationResult {
   const fields = pressOf(document).fields
   const scopeField = scope === null ? null : fieldAt(fields, scope)
   const parentPath = scopeField !== null && holdsFields(scopeField) ? scope : null
   const siblings = parentPath === null ? fields : scopeField?.fields ?? []
   const key = uniqueFieldKey(siblings, type)
   const added = addSeededField(document, parentPath, siblings.length, { key, type }, options)
   if (added.document === document) return added
   const done = then(added.document, newFieldPath(document, parentPath, key))
   return done.document === added.document ? { document, touched: [] } : done
}

/** Runs `then` on `array`, or on a new Array field of items made for it in the same step when `array` is null. */
export function withChosenArray(
   document: TypstDocument,
   array:    DataPath | null,
   options:  FieldSeedOptions,
   then:     (next: TypstDocument, chosen: DataPath) => OperationResult,
): OperationResult {
   return array === null ? withNewItemsArray(document, options, then) : then(document, array)
}

/** The path a field gets under `parentPath` (null for the root). */
export function newFieldPath(document: TypstDocument, parentPath: DataPath | null, key: string): DataPath {
   const parent = parentPath === null ? null : fieldAt(pressOf(document).fields, parentPath)
   return childPath(parentPath, parent?.type === 'array', key)
}

/** updateField, with every sample value still at the old type's seed given the new type's. A value the
 *  developer typed is left alone. */
export function updateSeededField(document: TypstDocument, path: DataPath, patch: FieldPropertiesPatch, today: string): OperationResult {
   const before = fieldAt(pressOf(document).fields, path)
   const result = updateField(document, path, patch)
   const after = fieldAt(pressOf(result.document).fields, path)
   if (result.document === document || before === null || after === null) return result
   return reseeded(result, path, seedValue(before, today), seedValue(after, today))
}

/** renameField, with every sample value still at the old key's seed ("Field") given the new key's
 *  ("Discount"). A value the developer typed is left alone. */
export function renameSeededField(document: TypstDocument, path: DataPath, key: string, today: string): OperationResult {
   const field = fieldAt(pressOf(document).fields, path)
   const result = renameField(document, path, key)
   if (result.document === document || field === null) return result
   const parent = parentOf(path)
   const newPath = childPath(parent?.path ?? null, parent?.isArray ?? false, key)
   return reseeded(result, newPath, seedValue(field, today), seedValue({ ...field, key }, today))
}
