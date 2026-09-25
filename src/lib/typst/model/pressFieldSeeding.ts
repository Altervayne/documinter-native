/*
 * A new field is born with a value in every sample, so a chip bound to it never prints blank by accident: a
 * string takes its key made readable ("vat_number" gives "Vat number"), a number 1234.5, a date the day it was
 * made, a boolean true, an array three items. A value the developer's data already holds is never overwritten,
 * and a missing parent object is created on the way. The first field of a document also creates the first
 * sample and sets the document language, so the whole start of a Press is one undo step.
 */

// -- Utils Imports --
import { childPath, fieldAt, isDataKey, parseDataPath } from './dataPath'
import { withDocumentLanguage } from './documentLanguage'
import { isJsonObject, readJsonText, setJsonValue } from './jsonText'
import { addField } from './pressFieldOperations'
import { holdsFields } from './pressFields'
import { pressOf, withPress } from './pressLayer'
import { addSample } from './pressSampleOperations'

// -- Type Imports --
import type { DataPathSegment } from './dataPath'
import type { JsonStep, JsonValue } from './jsonText'
import type { DataField, DataPath, DataSample, OperationResult, SampleId, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

const SEED_NUMBER = 1234.5
const SEED_ITEM_COUNT = 3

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
   }
}

/** The value a field starts with in a sample. */
export function seedValue(field: DataField, today: string): JsonValue {
   if (field.type !== 'array') return plainSeed(field.type, field.key, today, null)
   return Array.from({ length: SEED_ITEM_COUNT }, (_, index) => holdsFields(field) ? {} : plainSeed(field.itemType ?? 'string', field.key, today, index))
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
 *  an array on the way), creating missing parent objects and leaving a value already there alone. */
export function seedSampleJson(json: string, segments: readonly DataPathSegment[], key: string, valueText: string): string {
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
            if (Array.isArray(value)) value.forEach((item, index) => { if (isJsonObject(item)) next.push([...here, index]) })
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

// #############
// # OPERATION #
// #############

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
   const segments = parentSegments(press.fields, parentPath) ?? []
   const seedText = JSON.stringify(seedValue(field, options.today))
   const samples = press.samples.map((sample): DataSample => {
      const valueText = sample.id === press.activeSample && options.activeValueText !== undefined ? options.activeValueText : seedText
      const json = seedSampleJson(sample.json, segments, field.key, valueText)
      return json === sample.json ? sample : { ...sample, json }
   })
   next = withPress(next, { ...press, samples })
   return { document: withDocumentLanguage(next, options.language), touched: [] }
}

/** The path a field gets under `parentPath` (null for the root). */
export function newFieldPath(document: TypstDocument, parentPath: DataPath | null, key: string): DataPath {
   const parent = parentPath === null ? null : fieldAt(pressOf(document).fields, parentPath)
   return childPath(parentPath, parent?.type === 'array', key)
}
