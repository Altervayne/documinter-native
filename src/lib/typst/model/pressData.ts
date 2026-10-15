/*
 * What the Press derives from its fields and samples: the data file the compiler reads, whether each field
 * is required, the JSON Schema handed to the developer, and the problems of a sample against the fields.
 * Nothing here is stored. A field left without a typographer's required flag is required when every sample
 * holding its parent gives it a value, and required when no sample holds its parent yet (a field added by
 * hand before any data exists). A null value counts as no value, so an optional field accepts null.
 */

// -- Utils Imports --
import { childPath, parseDataPath } from './dataPath'
import { isJsonObject, readJsonObject, readJsonText, setOwn } from './jsonText'
import { COLOR_SCHEMA_PATTERN, IMAGE_SCHEMA_PATTERN, isHexColor, safeImagePath } from './dataValues'
import { effectiveFormat, holdsFields, plainItemType } from './pressFields'
import { heldImagePaths } from './sampleImages'

// -- Type Imports --
import type { JsonObject, JsonValue } from './jsonText'
import type { ArrayItemType, DataField, DataFieldType, DataPath, PressLayer } from './types'

// #########
// # TYPES #
// #########

export interface ResolvedField {
   field:    DataField
   path:     DataPath
   required: boolean
   /** object and array only. */
   fields?:  ResolvedField[]
}

export type JsonKind = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array'

export type SampleProblem =
   | { kind: 'invalidJson'; line: number; column: number }
   /** Objects and arrays nested deeper than the compiler reads (jsonText.ts JSON_MAX_DEPTH). */
   | { kind: 'tooDeep' }
   | { kind: 'notAnObject' }
   /** `path` names the value with item indices ('items[3].qty'); `fieldPath` names the field. */
   | { kind: 'missing'; path: string; fieldPath: DataPath }
   | { kind: 'type'; path: string; fieldPath: DataPath; expected: DataFieldType | ArrayItemType; found: JsonKind; value?: string | number | boolean | null }
   /** An Image value naming a well-formed path no sample image holds (`file`): the page prints the fallback, a
    *  compile of the exported folder with this sample stops. */
   | { kind: 'unknownImage'; path: string; fieldPath: DataPath; file: string }

// #############
// # CONSTANTS #
// #############

const JSON_SCHEMA_DIALECT = 'https://json-schema.org/draft/2020-12/schema'
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// ###########
// # SAMPLES #
// ###########

/** The root object of every sample that reads, in order. */
function sampleObjects(press: PressLayer): JsonObject[] {
   const objects: JsonObject[] = []
   for (const sample of press.samples) {
      const read = readJsonObject(sample.json)
      if (read !== null) objects.push(read.value)
   }
   return objects
}

/** The text of the data file the page and the default export read: the active sample verbatim, or an empty
 *  object when no sample is active. */
export function activeSampleJson(press: PressLayer | undefined): string {
   const sample = press?.samples.find(candidate => candidate.id === press.activeSample)
   return sample?.json ?? '{}'
}

/** Whether a value counts as present for a condition: not missing, null, false, "", [] or {}. */
export function isPresentValue(value: JsonValue | undefined): boolean {
   if (value === undefined || value === null || value === false || value === '') return false
   if (Array.isArray(value)) return value.length > 0
   if (typeof value === 'object') return Object.keys(value).length > 0
   return true
}

/** The value at a path read from the root, or undefined when the path is missing or steps into an array. */
export function valueAtPath(data: JsonObject, path: DataPath): JsonValue | undefined {
   const segments = parseDataPath(path)
   if (segments === null || segments.some(segment => segment.array)) return undefined
   let current: JsonValue | undefined = data
   for (const segment of segments) {
      if (!isJsonObject(current) || !Object.hasOwn(current, segment.key)) return undefined
      current = current[segment.key]
   }
   return current
}

export function isIsoDate(value: string): boolean {
   const match = ISO_DATE_PATTERN.exec(value)
   if (match === null) return false
   const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
   const date = new Date(Date.UTC(year, month - 1, day))
   return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

// ############
// # REQUIRED #
// ############

function ownValue(object: JsonObject, key: string): JsonValue | undefined {
   return Object.hasOwn(object, key) ? object[key] : undefined
}

function resolveLevel(fields: readonly DataField[], parents: readonly JsonObject[], parentPath: DataPath | null, parentIsArray: boolean): ResolvedField[] {
   return fields.map(field => {
      const path = childPath(parentPath, parentIsArray, field.key)
      const values = parents.map(parent => ownValue(parent, field.key))
      const required = field.required ?? (parents.length === 0 || values.every(value => value !== undefined && value !== null))
      const resolved: ResolvedField = { field, path, required }
      if (field.type === 'object') {
         resolved.fields = resolveLevel(field.fields ?? [], values.filter(isJsonObject), path, false)
      } else if (field.type === 'array' && holdsFields(field)) {
         const items = values.flatMap(value => Array.isArray(value) ? value.filter(isJsonObject) : [])
         resolved.fields = resolveLevel(field.fields ?? [], items, path, true)
      }
      return resolved
   })
}

/** The fields with their required flag settled against the samples. */
export function resolveFields(press: PressLayer): ResolvedField[] {
   return resolveLevel(press.fields, sampleObjects(press), null, false)
}

// ##########
// # SCHEMA #
// ##########

function formatDescription(field: DataField): string | null {
   const decimals = field.digits === undefined ? null : `${field.digits} decimal${field.digits === 1 ? '' : 's'}`
   switch (effectiveFormat(field)) {
      case 'amount':  return `An amount, printed with ${decimals ?? '2 decimals'}.`
      case 'money':   return `Money in major units${field.currency ? ` (${field.currency})` : ''}, printed with ${decimals ?? '2 decimals'} and the currency sign.`
      case 'percent': return 'A percentage: 20 prints as 20%.'
      case 'date':
      case 'shortDate':
      case 'isoDate': return 'A calendar date, YYYY-MM-DD.'
      case 'number':  return decimals === null ? null : `A number, printed with ${decimals}.`
      default:        return typeDescription(field)
   }
}

/** What a Color or an Image value holds, for the developer. */
function typeDescription(field: DataField): string | null {
   switch (plainItemType(field) ?? field.type) {
      case 'color': return 'A hex color: #2f6b4f, 2f6b4f, #abc, or with opacity #2f6b4f80. Anything else prints the template\'s color.'
      case 'image': return 'A path to an image file, relative to the .typ file (samples/logo.png). An empty or unusable path prints the template\'s image; a path to a file that is missing stops the compile.'
      default:      return null
   }
}

function objectSchema(fields: readonly ResolvedField[]): JsonObject {
   const properties: JsonObject = {}
   for (const resolved of fields) setOwn(properties, resolved.field.key, fieldSchema(resolved))
   const schema: JsonObject = { type: 'object', properties }
   const required = fields.filter(resolved => resolved.required).map(resolved => resolved.field.key)
   if (required.length > 0) schema.required = required
   return schema
}

function plainSchema(type: Exclude<DataFieldType, 'object' | 'array'>): JsonObject {
   switch (type) {
      case 'string':  return { type: 'string' }
      case 'number':  return { type: 'number' }
      case 'date':    return { type: 'string', format: 'date' }
      case 'boolean': return { type: 'boolean' }
      case 'color':   return { type: 'string', pattern: COLOR_SCHEMA_PATTERN }
      case 'image':   return { type: 'string', pattern: IMAGE_SCHEMA_PATTERN }
   }
}

function fieldSchema(resolved: ResolvedField): JsonObject {
   const { field } = resolved
   const schema: JsonObject = {}
   if (field.label !== undefined && field.label !== '') schema.title = field.label
   const description = [field.note?.trim(), formatDescription(field)].filter(Boolean).join(' ')
   if (description !== '') schema.description = description
   let base: JsonObject
   switch (field.type) {
      case 'object': base = objectSchema(resolved.fields ?? []); break
      case 'array': {
         const itemType = plainItemType(field)
         base = { type: 'array', items: itemType === null ? objectSchema(resolved.fields ?? []) : plainSchema(itemType) }
         break
      }
      default: base = plainSchema(field.type)
   }
   if (!resolved.required) base.type = [base.type, 'null']
   return { ...schema, ...base }
}

/** The data contract as a JSON Schema (2020-12), in standard keywords only: a field's label is its title,
 *  its note and format its description; an optional field also accepts null. */
export function jsonSchema(press: PressLayer, title?: string): JsonObject {
   const schema: JsonObject = { $schema: JSON_SCHEMA_DIALECT }
   if (title !== undefined && title.trim() !== '') schema.title = title.trim()
   return { ...schema, ...objectSchema(resolveFields(press)) }
}

// ##############
// # VALIDATION #
// ##############

function kindOf(value: JsonValue): JsonKind {
   if (value === null) return 'null'
   if (Array.isArray(value)) return 'array'
   return typeof value as JsonKind
}

function matchesType(value: JsonValue, type: DataFieldType | ArrayItemType): boolean {
   switch (type) {
      case 'string':  return typeof value === 'string'
      case 'number':  return typeof value === 'number'
      case 'date':    return typeof value === 'string' && isIsoDate(value)
      case 'boolean': return typeof value === 'boolean'
      case 'color':   return isHexColor(value)
      case 'image':   return safeImagePath(value) !== null
      case 'object':  return isJsonObject(value)
      case 'array':   return Array.isArray(value)
   }
}

/** An unknown image problem for an Image value of the right form naming no image in `held`, else nothing. */
function checkImage(value: JsonValue, path: string, fieldPath: DataPath, held: ReadonlySet<string>, problems: SampleProblem[]): void {
   const file = safeImagePath(value)
   if (file !== null && !held.has(file)) problems.push({ kind: 'unknownImage', path, fieldPath, file })
}

function checkObject(fields: readonly ResolvedField[], object: JsonObject, valuePath: string | null, held: ReadonlySet<string>, problems: SampleProblem[]): void {
   for (const resolved of fields) {
      const { field } = resolved
      const path = valuePath === null ? field.key : `${valuePath}.${field.key}`
      const value = ownValue(object, field.key)
      if (value === undefined || value === null) {
         if (value === undefined && resolved.required) problems.push({ kind: 'missing', path, fieldPath: resolved.path })
         else if (value === null && resolved.required) problems.push({ kind: 'type', path, fieldPath: resolved.path, expected: field.type, found: 'null', value: null })
         continue
      }
      if (!matchesType(value, field.type)) {
         const problem: Extract<SampleProblem, { kind: 'type' }> = { kind: 'type', path, fieldPath: resolved.path, expected: field.type, found: kindOf(value) }
         if (value === null || typeof value !== 'object') problem.value = value
         problems.push(problem)
         continue
      }
      if (field.type === 'image') checkImage(value, path, resolved.path, held, problems)
      if (field.type === 'object') checkObject(resolved.fields ?? [], value as JsonObject, path, held, problems)
      if (field.type === 'array') {
         const itemType = field.itemType ?? 'object'
         const items = value as JsonValue[]
         items.forEach((item, index) => {
            const itemPath = `${path}[${index}]`
            if (itemType === 'object' && isJsonObject(item)) {
               checkObject(resolved.fields ?? [], item, itemPath, held, problems)
            } else if (!matchesType(item, itemType)) {
               const problem: Extract<SampleProblem, { kind: 'type' }> = { kind: 'type', path: itemPath, fieldPath: resolved.path, expected: itemType, found: kindOf(item) }
               if (item === null || typeof item !== 'object') problem.value = item
               problems.push(problem)
            } else if (itemType === 'image') {
               checkImage(item, itemPath, resolved.path, held, problems)
            }
         })
      }
   }
}

/** The problems of a sample's JSON text against the fields, in field order, an Image value naming no sample image
 *  among them. Empty = it matches. */
export function validateSample(press: PressLayer, json: string): SampleProblem[] {
   const read = readJsonText(json)
   if (!read.ok) return [read.reason === 'tooDeep' ? { kind: 'tooDeep' } : { kind: 'invalidJson', line: read.line, column: read.column }]
   if (!isJsonObject(read.value)) return [{ kind: 'notAnObject' }]
   const problems: SampleProblem[] = []
   checkObject(resolveFields(press), read.value, null, heldImagePaths(press), problems)
   return problems
}

function collectUnknownKeys(fields: readonly DataField[], objects: readonly JsonObject[], parentPath: DataPath | null, parentIsArray: boolean, unknown: Set<DataPath>): void {
   for (const object of objects) {
      for (const key of Object.keys(object)) {
         const field = fields.find(candidate => candidate.key === key)
         if (field === undefined) {
            unknown.add(childPath(parentPath, parentIsArray, key))
            continue
         }
         const value = object[key]
         const path = childPath(parentPath, parentIsArray, key)
         if (field.type === 'object' && isJsonObject(value)) collectUnknownKeys(field.fields ?? [], [value], path, false, unknown)
         if (field.type === 'array' && holdsFields(field) && Array.isArray(value)) collectUnknownKeys(field.fields ?? [], value.filter(isJsonObject), path, true, unknown)
      }
   }
}

/** The keys a sample holds that no field declares, as field paths ('items[].note'), each once, in the
 *  sample's order. Empty for text that is not a JSON object. */
export function unknownSampleKeys(press: PressLayer, json: string): DataPath[] {
   const read = readJsonObject(json)
   if (read === null) return []
   const unknown = new Set<DataPath>()
   collectUnknownKeys(press.fields, [read.value], null, false, unknown)
   return [...unknown]
}
