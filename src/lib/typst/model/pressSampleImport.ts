/*
 * New samples: a blank one shaped by the fields (every field at the value a new field starts with), a copy of
 * another, or the developer's JSON read from a file. A file read into a document with no fields can bring its
 * fields along: the developer's sample becomes the schema in one step, the document language set with it.
 */

// -- Utils Imports --
import { withDocumentLanguage } from './documentLanguage'
import { readJsonObject, setOwn } from './jsonText'
import { addInferredFields } from './pressFieldOperations'
import { holdsFields } from './pressFields'
import { seedValue } from './pressFieldSeeding'
import { pressOf } from './pressLayer'
import { addSample } from './pressSampleOperations'

// -- Type Imports --
import type { JsonObject, JsonValue } from './jsonText'
import type { DataField, DataSample, OperationResult, TypstDocument } from './types'

// How many items a blank sample gives an array of objects.
const BLANK_ITEM_COUNT = 3

function objectOf(fields: readonly DataField[], today: string): JsonObject {
   const object: JsonObject = {}
   for (const field of fields) {
      let value: JsonValue
      if (field.type === 'object') value = objectOf(field.fields ?? [], today)
      // A recursive field starts as a leaf: no item holds items of its own yet.
      else if (field.recursive === true) value = []
      else if (field.type === 'array' && holdsFields(field)) value = Array.from({ length: BLANK_ITEM_COUNT }, () => objectOf(field.fields ?? [], today))
      else value = seedValue(field, today)
      setOwn(object, field.key, value)
   }
   return object
}

/** The JSON text of a sample holding every field at the value a new field starts with. */
export function seededSampleJson(fields: readonly DataField[], today: string): string {
   return `${JSON.stringify(objectOf(fields, today), null, 2)}\n`
}

/** Adds a sample read from a file. `withFields` also declares the fields it holds that the document lacks and
 *  sets the document language when it has none. Refused for text that is not a JSON object. Undo:
 *  structural. */
export function importSample(document: TypstDocument, sample: DataSample, withFields: boolean, language: string): OperationResult {
   if (readJsonObject(sample.json) === null) return { document, touched: [] }
   const added = addSample(document, sample)
   if (added.document === document || !withFields) return added
   const inferred = addInferredFields(added.document, [sample.id]).document
   return { document: withDocumentLanguage(inferred, language), touched: [] }
}

/** A sample's name not yet taken: `name`, else `name 2`, `name 3`... */
export function uniqueSampleName(document: TypstDocument, name: string): string {
   const taken = new Set(pressOf(document).samples.map(sample => sample.name))
   if (!taken.has(name)) return name
   let suffix = 2
   while (taken.has(`${name} ${suffix}`)) suffix += 1
   return `${name} ${suffix}`
}
