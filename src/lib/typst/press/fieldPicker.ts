/*
 * The rows of the field picker a chip is chosen from, for what was typed after "{" and where the text sits.
 * Inside a repeat, the item comes first: "This item" in a Repeat's template, "This row" in a repeated table or grid
 * row, with the item's fields by their own key, the item itself for an array of plain values, and its number (the
 * row number of a table, the item number elsewhere). Where the items hold a recursive field (a table that can nest),
 * the field is listed there disabled, and the item number, the outline number and the level sit under Built in. Then every field that prints a value, by its full path; an
 * array is listed but cannot be chosen (it repeats, it never prints as one chip). A typed text that names no field
 * exactly also offers to create a field of that name.
 */

// -- Utils Imports --
import { LEVEL_KEY, OUTLINE_KEY, ROW_NUMBER_KEY, childPath, fieldAt, lastKey, walkFields } from '../model/dataPath'
import { holdsFields, plainItemType } from '../model/pressFields'
import { templateHolderOf } from './repeatChrome'

// -- Type Imports --
import type { DataField, DataFieldType, DataPath, NodeId, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

export type FieldPickerSection = 'row' | 'builtIn' | 'fields'

/** What repeats where the text sits: a table's row range, a grid's repeated row, or a Repeat's template (an item). */
export type FieldScopeKind = 'table' | 'grid' | 'item'

export interface FieldPickerEntry {
   kind:     'field' | 'rowNumber' | 'outline' | 'level' | 'itemValue' | 'array'
   path:     DataPath
   /** What the row shows: the key inside "This row", the full path elsewhere. */
   label:    string
   section:  FieldPickerSection
   /** The type whose icon the row shows. */
   type:     DataFieldType
   disabled: boolean
}

export interface FieldPickerModel {
   entries:  FieldPickerEntry[]
   /** The key a "New field" row would create, or null when none is offered. */
   newKey:   string | null
   /** What the item's section and its number are called. */
   scopeKind: FieldScopeKind
}

// ###########
// # HELPERS #
// ###########

/** How well a label matches the typed text: 2 for a substring, 1 for letters in order (or no text), 0 for none. */
export function matchRank(label: string, query: string): number {
   const needle = query.toLowerCase()
   if (needle === '') return 1
   const haystack = label.toLowerCase()
   if (haystack.includes(needle)) return 2
   let position = 0
   for (const character of haystack) {
      if (character === needle[position]) position += 1
      if (position === needle.length) return 1
   }
   return 0
}

/** A typed name as a data key: spaces become _, anything else a key cannot hold is dropped. */
export function keyFromTypedName(name: string): string {
   return name.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '').replace(/^[0-9-]+/, '')
}

/** The words that name a table's built-in fields in the interface language, for matching what was typed. */
export interface BuiltInLabels {
   rowNumber: string
   outline:   string
   level:     string
}

/** Whether the items of the array at `array` hold a recursive field: the array can be nested into a tree. */
export function holdsRecursiveField(fields: readonly DataField[], array: DataPath): boolean {
   return fieldAt(fields, array)?.fields?.some(child => child.type === 'array' && child.recursive === true) ?? false
}

function rowEntries(fields: readonly DataField[], array: DataPath, query: string, isTree: boolean): FieldPickerEntry[] {
   const field = fieldAt(fields, array)
   if (field === null || field.type !== 'array') return []
   const entries: FieldPickerEntry[] = []
   const itemType = plainItemType(field)
   if (itemType !== null) {
      if (matchRank(field.key, query) > 0) {
         entries.push({ kind: 'itemValue', path: `${array}[]`, label: field.key, section: 'row', type: itemType, disabled: false })
      }
   } else if (holdsFields(field)) {
      walkFields(field.fields ?? [], (child, path) => {
         if (child.type === 'array' && child.recursive === true && isTree) {
            // Shown and refused: it repeats the row under each item, it never prints.
            if (matchRank(path, query) > 0) entries.push({ kind: 'array', path: `${array}[].${path}`, label: path, section: 'row', type: 'array', disabled: true })
            return
         }
         if (child.type === 'object' || child.type === 'array' || path.includes('[]')) return
         const label = path
         if (matchRank(label, query) > 0) entries.push({ kind: 'field', path: `${array}[].${path}`, label, section: 'row', type: child.type, disabled: false })
      })
   }
   const section = isTree ? 'builtIn' : 'row'
   entries.push({ kind: 'rowNumber', path: childPath(array, true, ROW_NUMBER_KEY), label: isTree ? ROW_NUMBER_KEY : '', section, type: 'number', disabled: false })
   if (isTree) {
      entries.push(
         { kind: 'outline', path: childPath(array, true, OUTLINE_KEY), label: 'outline', section, type: 'string', disabled: false },
         { kind: 'level', path: childPath(array, true, LEVEL_KEY), label: 'level', section, type: 'number', disabled: false },
      )
   }
   return entries
}

// ##############
// # PUBLIC API #
// ##############

/** What repeats around a node of a repeat's template: its Repeat (an item) or its grid row; null outside one. */
export function fieldScopeKindAt(document: TypstDocument, nodeId: NodeId): FieldScopeKind | null {
   const holder = templateHolderOf(document, nodeId)
   if (holder === null) return null
   return holder.kind === 'grid' ? 'grid' : 'item'
}

/** The picker's rows for `query`, where the text repeats over `repeated` (null outside every repeat) as `scopeKind`
 *  says. `rowNumberMatches` tells whether the localized label of the item's number matches the typed text. */
export function fieldPickerModel(
   fields:           readonly DataField[],
   query:            string,
   repeated:         DataPath | null,
   rowNumberMatches: boolean,
   scopeKind:        FieldScopeKind = 'table',
   labels?:          BuiltInLabels,
): FieldPickerModel {
   const isTree = scopeKind === 'table' && repeated !== null && holdsRecursiveField(fields, repeated)
   const matchesBuiltIn = (entry: FieldPickerEntry): boolean => {
      if (entry.kind === 'rowNumber') return rowNumberMatches || (isTree && matchRank(ROW_NUMBER_KEY, query) > 0)
      if (entry.kind === 'outline' || entry.kind === 'level') return matchRank(entry.label, query) > 0 || (labels !== undefined && matchRank(labels[entry.kind], query) > 0)
      return true
   }
   const rows = repeated === null ? [] : rowEntries(fields, repeated, query, isTree).filter(matchesBuiltIn)
   const ranked: { entry: FieldPickerEntry; rank: number }[] = []
   walkFields(fields, (field, path) => {
      // A path through an array reads an item: only a row repeating over that array can hold it.
      if (path.includes('[]') || field.type === 'object') return
      const rank = matchRank(path, query)
      if (rank === 0) return
      const isArray = field.type === 'array'
      ranked.push({ entry: { kind: isArray ? 'array' : 'field', path, label: path, section: 'fields', type: field.type, disabled: isArray }, rank })
   })
   const listed = ranked.map((candidate, order) => ({ ...candidate, order }))
      .sort((first, second) => second.rank - first.rank || first.order - second.order)
      .map(candidate => candidate.entry)
   const entries = [...rows, ...listed]
   const typedKey = keyFromTypedName(query)
   const exact = findExactEntry(entries, query) !== null
   return { entries, newKey: query.trim() !== '' && typedKey !== '' && !exact ? typedKey : null, scopeKind }
}

/** The choosable entry the typed text names exactly (its full path or its last key), or null. */
export function findExactEntry(entries: readonly FieldPickerEntry[], query: string): FieldPickerEntry | null {
   if (query === '') return null
   return entries.find(entry => !entry.disabled && entry.kind !== 'rowNumber' && entry.kind !== 'outline' && entry.kind !== 'level' && (entry.path === query || entry.label === query || lastKey(entry.path) === query)) ?? null
}

/** The entries a person can choose, in order: the arrow keys walk these, then the "New field" row. */
export function choosableEntries(model: FieldPickerModel): FieldPickerEntry[] {
   return model.entries.filter(entry => !entry.disabled)
}
