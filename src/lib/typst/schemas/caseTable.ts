/*
 * What the samples of a schema answer for each field: the cells of the table of cases, how many samples fill a field,
 * and which values do not fit it. A field in a list is read from every item, the items inside items included. Nothing
 * here says a word: values are printed by the caller's function, counts are left as numbers.
 */

// -- Utils Imports --
import { isJsonObject, readJsonObject } from '../model/jsonText'
import { matchesType } from '../model/pressData'
import { plainItemType } from '../model/pressFields'
import { pressOf } from '../model/pressLayer'
import { addSample, setSampleValue } from '../model/pressSampleOperations'

// -- Type Imports --
import type { JsonValue } from '../model/jsonText'
import type { DataField, DataFieldType, DataSample, TypstDocument } from '../model/types'
import type { DraftRow } from './schemaDraft'

export type CaseCell =
   /** The sample has nothing that asks for the field: an object, or a field of a list without items. */
   | { kind: 'none' }
   | { kind: 'empty' }
   /** A value the field's type does not hold, as typed. */
   | { kind: 'wrong'; value: JsonValue }
   /** The items of a list of objects. */
   | { kind: 'items'; count: number }
   /** A list repeating the one around it: how many of those items hold some of their own. */
   | { kind: 'within'; count: number }
   /** `end` closes a range of numbers or dates. `filled` of `total` is set only where some items leave it empty. */
   | { kind: 'value'; value: JsonValue; text: string; end: string | null; isLongest: boolean; partial: { filled: number; total: number } | null }

export interface Presence {
   /** The samples that ask for the field. */
   asked:   number
   /** Their indexes among the samples where it is empty. */
   without: number[]
   wrong:   number
}

/** How a value of a field prints. */
export type PrintCase = (field: DataField, value: JsonValue) => string

export function isEmptyValue(value: JsonValue | undefined): value is undefined | null | '' {
   return value === undefined || value === null || value === ''
}

/** Whether a field of this type would hold the value without a mark. An empty value fits every type. */
export function fitsType(value: JsonValue | undefined, type: DataFieldType): boolean {
   return isEmptyValue(value) || matchesType(value, type)
}

function fitsField(field: DataField, value: JsonValue | undefined): boolean {
   if (!fitsType(value, field.type)) return false
   const itemType = plainItemType(field)
   return itemType === null || !Array.isArray(value) || value.every(item => matchesType(item, itemType))
}

function memberOf(value: JsonValue | undefined, key: string): JsonValue | undefined {
   return value !== undefined && isJsonObject(value) && Object.hasOwn(value, key) ? value[key] : undefined
}

/** The fields from the root down to this one. */
function chainOf(rows: ReadonlyMap<string, DraftRow>, row: DraftRow): DraftRow[] {
   const parent = row.parentId === null ? undefined : rows.get(row.parentId)
   return parent === undefined ? [row] : [...chainOf(rows, parent), row]
}

/** The keys leading from an item of a list to the lists that repeat it, through objects only. */
function repeatingKeys(fields: readonly DataField[]): string[][] {
   return fields.flatMap(field => {
      if (field.recursive === true) return [[field.key]]
      return field.type === 'object' ? repeatingKeys(field.fields ?? []).map(keys => [field.key, ...keys]) : []
   })
}

function itemsOf(list: JsonValue | undefined, repeats: readonly string[][]): JsonValue[] {
   if (!Array.isArray(list)) return []
   return list.flatMap(item => [item, ...repeats.flatMap(keys => itemsOf(keys.reduce(memberOf, item as JsonValue | undefined), repeats))])
}

export interface CaseValues {
   isInList: boolean
   /** One, or one for each item of the lists around the field. */
   values:   (JsonValue | undefined)[]
}

/** The values a sample holds where the field stands. `row` may be a field the draft no longer has. */
export function valuesIn(rows: ReadonlyMap<string, DraftRow>, row: DraftRow, root: JsonValue | null): CaseValues {
   let holders: (JsonValue | undefined)[] = [root ?? undefined]
   let isInList = false
   for (const { field } of chainOf(rows, row).slice(0, -1)) {
      const held = holders.map(holder => memberOf(holder, field.key))
      if (field.type !== 'array') {
         holders = held
         continue
      }
      isInList = true
      const repeats = repeatingKeys(field.fields ?? [])
      holders = held.flatMap(list => itemsOf(list, repeats))
   }
   return { isInList, values: holders.map(holder => memberOf(holder, row.field.key)) }
}

export function readCell(rows: ReadonlyMap<string, DraftRow>, row: DraftRow, root: JsonValue | null, print: PrintCase): CaseCell {
   const { field } = row
   if (field.type === 'object') return { kind: 'none' }
   const { isInList, values } = valuesIn(rows, row, root)
   const wrong = values.find(value => !fitsField(field, value))
   if (wrong !== undefined && wrong !== null) return { kind: 'wrong', value: wrong }
   const lengths = values.map(value => (Array.isArray(value) ? value.length : 0))
   if (field.recursive === true) return values.length === 0 ? { kind: 'none' } : { kind: 'within', count: lengths.filter(length => length > 0).length }
   if (field.type === 'array' && plainItemType(field) === null) return { kind: 'items', count: lengths.reduce((sum, length) => sum + length, 0) }
   if (isInList && values.length === 0) return { kind: 'none' }
   const filled = values.filter((value): value is JsonValue => !isEmptyValue(value) && !(Array.isArray(value) && value.length === 0))
   if (filled.length === 0) return { kind: 'empty' }
   const partial = filled.length < values.length ? { filled: filled.length, total: values.length } : null
   const shown = (value: JsonValue, end: string | null = null, isLongest = false): CaseCell => ({ kind: 'value', value, text: print(field, value), end, isLongest, partial })
   if (filled.length === 1) return shown(filled[0])
   if (field.type === 'number' || field.type === 'date') {
      const sorted = [...filled].sort((first, second) => (typeof first === 'number' && typeof second === 'number' ? first - second : String(first).localeCompare(String(second))))
      const high = print(field, sorted[sorted.length - 1])
      return shown(sorted[0], high === print(field, sorted[0]) ? null : high)
   }
   return shown(filled.reduce((longest, value) => (print(field, value).length > print(field, longest).length ? value : longest)), null, true)
}

export function presenceOf(cells: readonly CaseCell[]): Presence {
   return {
      asked:   cells.filter(cell => cell.kind !== 'none').length,
      without: cells.flatMap((cell, index) => (cell.kind === 'empty' ? [index] : [])),
      wrong:   cells.filter(cell => cell.kind === 'wrong').length,
   }
}

export function needsLook({ without, wrong }: Presence): boolean {
   return without.length > 0 || wrong > 0
}

/** The two counts of the sentence over the table: fields only empty somewhere, and fields with a value that does not
 *  fit. */
export function caseAnswer(presences: readonly Presence[]): { gaps: number; misfits: number } {
   const misfits = presences.filter(presence => presence.wrong > 0).length
   return { gaps: presences.filter(needsLook).length - misfits, misfits }
}

/** A value written into a sample under its keys. A sample that is not there yet is added, and an object missing on the
 *  way is made. */
export function writeCase(document: TypstDocument, sample: DataSample, keys: readonly string[], valueText: string): TypstDocument {
   const isHeld = pressOf(document).samples.some(({ id }) => id === sample.id)
   const held = isHeld ? document : addSample(document, sample).document
   const json = pressOf(held).samples.find(({ id }) => id === sample.id)?.json ?? '{}'
   let node: JsonValue | undefined = readJsonObject(json)?.value
   let depth = 0
   while (depth < keys.length - 1) {
      const next = memberOf(node, keys[depth])
      if (next === undefined || !isJsonObject(next)) break
      node = next
      depth += 1
   }
   const text = keys.slice(depth + 1).reduceRight((inner, key) => `{${JSON.stringify(key)}: ${inner}}`, valueText)
   return setSampleValue(held, sample.id, keys.slice(0, depth + 1), text).document
}
