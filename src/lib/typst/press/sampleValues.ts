/*
 * A sample's values as the Press chrome reads and writes them: the value a field shows in the Data panel and
 * the picker (the first item's for an item field), the item count of an array, the form of the Sample data
 * window laid out in field order, and the JSON text a typed value is written back as. Writing goes through
 * setSampleValue, so only the bytes of the value that changed move in the developer's text.
 */

// -- Utils Imports --
import { itemValueArray, parseDataPath, reservedFieldOf } from '../model/dataPath'
import { isJsonObject, readJsonText } from '../model/jsonText'
import { validateSample } from '../model/pressData'
import { formatFieldValue } from '../model/pressFormat'
import { seedValue } from '../model/pressFieldSeeding'
import { holdsFields, plainItemType, printingFieldAt } from '../model/pressFields'

// -- Type Imports --
import type { JsonStep, JsonValue } from '../model/jsonText'
import type { PressLocale } from '../model/pressFormat'
import type { ArrayItemType, DataField, DataPath, DataSample, PressLayer } from '../model/types'

// #########
// # TYPES #
// #########

/** One line of the Sample data form, in field order. `steps` locate the value in the sample's JSON. */
export type SampleFormEntry =
   | { kind: 'group'; key: string; depth: number; fieldPath: DataPath }
   | { kind: 'value'; field: DataField; fieldPath: DataPath; steps: JsonStep[]; value: JsonValue | undefined; depth: number }
   | { kind: 'grid'; field: DataField; fieldPath: DataPath; steps: JsonStep[]; columns: DataField[]; items: JsonValue[]; depth: number }

// ###########
// # READING #
// ###########

/** The root value of a sample's text, or null when it is not a JSON object. */
export function sampleRoot(json: string): JsonValue | null {
   const read = readJsonText(json)
   return read.ok && isJsonObject(read.value) ? read.value : null
}

export function activeSampleOf(press: PressLayer | undefined): DataSample | null {
   return press?.samples.find(sample => sample.id === press.activeSample) ?? null
}

/** The raw value a path reads in a sample: from the root, or from the first item of every array it steps into
 *  ('lines[].sub_lines[].qty' reads the first sub-line of the first line). */
export function firstValueAt(root: JsonValue | null, path: DataPath): JsonValue | undefined {
   if (root === null || !isJsonObject(root)) return undefined
   if (reservedFieldOf(path) !== null) return undefined
   const segments = parseDataPath(path)
   if (segments === null) return undefined
   let value: JsonValue | undefined = root
   for (const segment of segments) {
      value = isJsonObject(value) && Object.hasOwn(value, segment.key) ? value[segment.key] : undefined
      if (segment.array) value = Array.isArray(value) ? value[0] : undefined
      if (value === undefined) return undefined
   }
   return value
}

/** How the value at a field path prints in the active sample (the first item's for an item field), or '' when
 *  it prints nothing. */
export function displayValueAt(press: PressLayer, locale: PressLocale, path: DataPath): string {
   const sample = activeSampleOf(press)
   if (sample === null) return ''
   const field = printingFieldAt(press.fields, path)
   if (field === null) return ''
   const value = firstValueAt(sampleRoot(sample.json), path)
   const printing: DataField = itemValueArray(path) !== null ? { ...field, type: plainItemType(field) ?? field.type } : field
   if (itemValueArray(path) !== null) delete printing.itemType
   return formatFieldValue(printing, value, locale) ?? ''
}

/** How many items an array holds in a sample, 0 when it holds none or is missing. An array inside the items of
 *  another is counted in the first item of each. */
export function itemCountAt(json: string, arrayPath: DataPath): number {
   const value = firstValueAt(sampleRoot(json), arrayPath)
   return Array.isArray(value) ? value.length : 0
}

/** The shape of a tree in a sample: the array at `arrayPath` (read through first items, as itemCountAt reads it)
 *  with the items under `childKey` in each item, at every depth. */
export interface TreeStats {
   /** Every item, at every depth. */
   items:  number
   /** How many levels hold an item: 1 when no item holds children, 0 for no item. */
   levels: number
   /** The items sitting deeper than the given level (level 1 is the array's own items). */
   deeper: number
}

export function treeStats(root: JsonValue | null, arrayPath: DataPath, childKey: string, level: number): TreeStats {
   const stats: TreeStats = { items: 0, levels: 0, deeper: 0 }
   const top = firstValueAt(root, arrayPath)
   let items: readonly JsonValue[] = Array.isArray(top) ? top : []
   while (items.length > 0) {
      stats.levels += 1
      stats.items += items.length
      if (stats.levels > level) stats.deeper += items.length
      items = items.flatMap(item => {
         const children = isJsonObject(item) && Object.hasOwn(item, childKey) ? item[childKey] : undefined
         return Array.isArray(children) ? children : []
      })
   }
   return stats
}

/** The first array at the root of the fields, whose item count names a sample in the lists ("18 items"). */
export function countedArrayOf(fields: readonly DataField[]): DataPath | null {
   return fields.find(field => field.type === 'array')?.key ?? null
}

/** How many required values a sample lacks. */
export function missingValueCount(press: PressLayer, json: string): number {
   return validateSample(press, json).filter(problem => problem.kind === 'missing').length
}

// ########
// # FORM #
// ########

/** The columns of an array of objects' grid: its plain fields (an object or an array in an item is not a cell). */
export function gridColumnsOf(field: Pick<DataField, 'fields'>): DataField[] {
   return (field.fields ?? []).filter(child => child.type !== 'object' && child.type !== 'array')
}

function formEntries(fields: readonly DataField[], parentPath: DataPath | null, parentIsArray: boolean, steps: JsonStep[], root: JsonValue, depth: number, into: SampleFormEntry[]): void {
   for (const field of fields) {
      const fieldPath = parentPath === null ? field.key : `${parentPath}${parentIsArray ? '[]' : ''}.${field.key}`
      const here = [...steps, field.key]
      const value = valueAtSteps(root, here)
      if (field.type === 'object') {
         into.push({ kind: 'group', key: field.key, depth, fieldPath })
         formEntries(field.fields ?? [], fieldPath, false, here, root, depth + 1, into)
      } else if (field.type === 'array' && holdsFields(field)) {
         into.push({ kind: 'grid', field, fieldPath, steps: here, columns: gridColumnsOf(field), items: Array.isArray(value) ? value : [], depth })
      } else {
         into.push({ kind: 'value', field, fieldPath, steps: here, value, depth })
      }
   }
}

/** The form of a sample: its fields in order, objects as headers over their fields, an array of objects as one
 *  grid (one row per item, one column per plain item field), every other field as one input. */
export function sampleForm(press: PressLayer, json: string): SampleFormEntry[] {
   const root = sampleRoot(json) ?? {}
   const entries: SampleFormEntry[] = []
   formEntries(press.fields, null, false, [], root, 0, entries)
   return entries
}

export function valueAtSteps(root: JsonValue | null, steps: readonly JsonStep[]): JsonValue | undefined {
   let current: JsonValue | undefined = root ?? undefined
   for (const step of steps) {
      if (typeof step === 'number') current = Array.isArray(current) ? current[step] : undefined
      else current = isJsonObject(current) && Object.hasOwn(current, step) ? current[step] : undefined
      if (current === undefined) return undefined
   }
   return current
}

/** The steps of a value path a problem names ('items[3].qty'), or null. */
export function stepsOfValuePath(path: string): JsonStep[] | null {
   const steps: JsonStep[] = []
   for (const part of path.split('.')) {
      const match = /^([^[\]]+)((\[\d+\])*)$/.exec(part)
      if (match === null) return null
      steps.push(match[1])
      for (const index of match[2].match(/\d+/g) ?? []) steps.push(Number(index))
   }
   return steps
}

/** A stable key of a value's location, for an input's id and a problem's link to it. */
export function stepsKey(steps: readonly JsonStep[]): string {
   return steps.map(step => typeof step === 'number' ? `[${step}]` : `.${step}`).join('')
}

/** The id of the input of a value in the Sample data window, which a problem line focuses. */
export function sampleInputId(sampleId: string, steps: readonly JsonStep[]): string {
   return `sample-${sampleId}-${stepsKey(steps)}`
}

// ###########
// # WRITING #
// ###########

/** The JSON text of a typed string. */
export function stringValueText(text: string): string {
   return JSON.stringify(text)
}

/** The JSON text of an array of plain values from its tokens: numbers read as numbers, booleans as booleans,
 *  any token that does not read as the item type kept as text so nothing typed is lost. */
export function tokensValueText(tokens: readonly string[], itemType: ArrayItemType): string {
   return JSON.stringify(tokens.map((token): JsonValue => {
      if (itemType === 'number' && token.trim() !== '' && Number.isFinite(Number(token.replace(',', '.')))) return Number(token.replace(',', '.'))
      if (itemType === 'boolean' && (token === 'true' || token === 'false')) return token === 'true'
      return token
   }))
}

/** The tokens an array value shows as, each item as text. */
export function tokensOf(value: JsonValue | undefined): string[] {
   if (!Array.isArray(value)) return []
   return value.map(item => typeof item === 'string' ? item : JSON.stringify(item))
}

/** The text an input shows for a value that is not of its field's type ("two" in a number field). */
export function rawValueText(value: JsonValue | undefined): string | undefined {
   if (value === undefined || value === null) return undefined
   return typeof value === 'string' ? value : JSON.stringify(value)
}

/** The whole array text of an array of objects with one more item, each column at the value a new field of
 *  its type starts with. */
export function arrayWithItemText(items: readonly JsonValue[], columns: readonly DataField[], today: string): string {
   const item: Record<string, JsonValue> = {}
   for (const column of columns) item[column.key] = seedValue(column, today)
   return JSON.stringify([...items, item])
}

export function arrayWithoutItemText(items: readonly JsonValue[], index: number): string {
   return JSON.stringify(items.filter((_, candidate) => candidate !== index))
}

export function arrayWithMovedItemText(items: readonly JsonValue[], from: number, to: number): string {
   const next = items.slice()
   const [moved] = next.splice(from, 1)
   next.splice(to, 0, moved)
   return JSON.stringify(next)
}

/** Where a value can be written: at `steps` when its parent exists, else at the first missing object on the
 *  way, holding the rest of the path (a sample lacking "client" gets `"client": {"name": ...}`). Null when an
 *  array item on the way is missing, which only the grid adds. */
export function writableLocation(root: JsonValue | null, steps: readonly JsonStep[], valueText: string): { steps: JsonStep[]; valueText: string } | null {
   for (let depth = 1; depth < steps.length; depth += 1) {
      if (valueAtSteps(root, steps.slice(0, depth)) !== undefined) continue
      const rest = steps.slice(depth)
      if (typeof steps[depth - 1] === 'number' || rest.some(step => typeof step === 'number')) return null
      const nested = rest.reduceRight<string>((inner, key) => `{${JSON.stringify(key)}: ${inner}}`, valueText)
      return { steps: steps.slice(0, depth), valueText: nested }
   }
   return { steps: [...steps], valueText }
}
