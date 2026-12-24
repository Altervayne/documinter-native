/*
 * The data a page template reads on its own: the paths its chips, repeats and rule conditions name in every page
 * template, the declared fields reduced to them, and the samples reshaped to those fields. A template saved
 * without its text keeps only this, so a letterhead whose footer prints the invoice number keeps that one field
 * and a sample value for it, not the whole invoice, and a header whose logo reads the data keeps the sample images
 * its samples name.
 */

// -- Utils Imports --
import { childPath, isPathAtOrUnder } from '../model/dataPath'
import { isJsonObject, readJsonObject, setOwn } from '../model/jsonText'
import { pathUsages } from '../model/pressCascade'
import { namedImagePaths } from '../model/sampleImages'

// -- Type Imports --
import type { JsonObject, JsonValue } from '../model/jsonText'
import type { DataField, DataPath, DataSample, PressLayer, TypstDocument } from '../model/types'

/** Every data path the page templates of `document` read, the main flow left aside. */
export function pageTemplatePaths(document: TypstDocument): Set<DataPath> {
   return new Set(pathUsages({ ...document, flow: [] }, () => true).map(usage => usage.path))
}

/**
 * The fields that `read` reaches: a field read itself is kept whole, a container something under it is read
 * from is kept with only those children, anything else is left out.
 */
export function fieldsReadBy(fields: readonly DataField[], read: ReadonlySet<DataPath>, parentPath: DataPath | null = null, parentIsArray = false): DataField[] {
   const kept: DataField[] = []
   for (const field of fields) {
      const path = childPath(parentPath, parentIsArray, field.key)
      const readPaths = [...read]
      if (readPaths.some(readPath => readPath === path || readPath === `${path}[]`)) {
         kept.push(field)
      } else if (field.fields !== undefined && readPaths.some(readPath => isPathAtOrUnder(readPath, path))) {
         kept.push({ ...field, fields: fieldsReadBy(field.fields, read, path, field.type === 'array') })
      }
   }
   return kept
}

function reshapedValue(value: JsonValue, field: DataField): JsonValue {
   if (field.fields === undefined) return value
   if (field.type === 'object') return isJsonObject(value) ? reshapedObject(value, field.fields) : value
   if (!Array.isArray(value)) return value
   const itemFields = field.fields
   return value.map(item => (isJsonObject(item) ? reshapedObject(item, itemFields) : item))
}

function reshapedObject(object: JsonObject, fields: readonly DataField[]): JsonObject {
   const reshaped: JsonObject = {}
   for (const field of fields) {
      if (Object.hasOwn(object, field.key)) setOwn(reshaped, field.key, reshapedValue(object[field.key], field))
   }
   return reshaped
}

/** A sample holding only the values of `fields`, written as two-space JSON. A sample that is not a JSON object
 *  is kept as it is. */
export function reshapedSample(sample: DataSample, fields: readonly DataField[]): DataSample {
   const read = readJsonObject(sample.json)
   if (read === null) return sample
   return { ...sample, json: JSON.stringify(reshapedObject(read.value, fields), null, 2) }
}

/** The Press a page template keeps on its own: the fields its page templates read, every sample reshaped to them,
 *  the same active sample, the schema followed (a field left out then reads as one the author deleted), and the sample
 *  images those samples still name. The window's table layouts are not kept.
 *  Null when the page templates read no field. */
export function pageTemplatePress(document: TypstDocument): PressLayer | null {
   const press = document.press
   if (press === undefined) return null
   const fields = fieldsReadBy(press.fields, pageTemplatePaths(document))
   if (fields.length === 0) return null
   const reduced: PressLayer = {
      fields,
      samples: press.samples.map(sample => reshapedSample(sample, fields)),
      ...(press.activeSample !== undefined ? { activeSample: press.activeSample } : {}),
      ...(press.schema !== undefined ? { schema: press.schema } : {}),
   }
   const named = new Set(reduced.samples.flatMap(sample => namedImagePaths({ ...reduced, images: press.images }, sample.json)))
   const images = (press.images ?? []).filter(image => named.has(image.path))
   return images.length === 0 ? reduced : { ...reduced, images }
}
