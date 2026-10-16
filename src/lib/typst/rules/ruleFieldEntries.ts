/*
 * The rows of the field picker a condition's field is chosen from. Inside a target that reads the items of a
 * repeat, "This row" comes first: the item's fields by their own key, the item itself of an array of plain
 * values, the row number (only where the items are numbered) and, where the items hold a recursive field, the
 * outline number (numbered items only) and the level. Then every field the root can read, objects
 * and arrays included: they take the presence tests, and an array of plain values also contains. No "New field"
 * row: a field is born in the Data panel with its type. Comparing with another field offers only fields of the
 * same type.
 */

// -- Utils Imports --
import { LEVEL_KEY, OUTLINE_KEY, ROW_NUMBER_KEY, childPath, fieldAt, walkFields } from '../model/dataPath'
import { plainItemType, valueTypeAt } from '../model/pressFields'
import { holdsRecursiveField, matchRank } from '../press/fieldPicker'

// -- Type Imports --
import type { DataField, DataFieldType, DataPath } from '../model/types'

// #########
// # TYPES #
// #########

export interface RuleFieldEntry {
   path:    DataPath
   /** The key inside "This row", the full path elsewhere; '' for the row number (named by the interface). */
   label:   string
   type:    DataFieldType
   section: 'row' | 'fields'
   isRowNumber: boolean
   /** The outline number or the level of a tree's items, named by their key ('outline', 'level'). */
   builtIn?: 'outline' | 'level'
}

export interface RuleFieldOptions {
   /** The array whose items the target reads, or null outside every repeat. */
   repeated:  DataPath | null
   /** Whether those items are numbered where the rule is tested (not in a repeat's own filter). */
   numbered:  boolean
   /** Only fields of this type (comparing with another field). */
   onlyType?: DataFieldType
   /** A path left out (the field being compared with). */
   exclude?:  DataPath
   /** Whether the row number label matches the typed text, the label being the interface's. */
   rowNumberMatches: boolean
   /** Whether the interface's words for the outline number and the level match the typed text. */
   outlineMatches?: boolean
   levelMatches?: boolean
}

// ##############
// # PUBLIC API #
// ##############

function rowEntries(fields: readonly DataField[], query: string, options: RuleFieldOptions): RuleFieldEntry[] {
   const array = options.repeated === null ? null : fieldAt(fields, options.repeated)
   if (options.repeated === null || array === null || array.type !== 'array') return []
   const entries: RuleFieldEntry[] = []
   const itemType = plainItemType(array)
   if (itemType !== null) {
      if (matchRank(array.key, query) > 0) entries.push({ path: `${options.repeated}[]`, label: array.key, type: itemType, section: 'row', isRowNumber: false })
   } else {
      walkFields(array.fields ?? [], (child, relative) => {
         if (relative.includes('[]')) return
         if (matchRank(relative, query) > 0) {
            entries.push({ path: `${options.repeated}[].${relative}`, label: relative, type: child.type, section: 'row', isRowNumber: false })
         }
      })
   }
   if (options.numbered && options.rowNumberMatches) {
      entries.push({ path: childPath(options.repeated, true, ROW_NUMBER_KEY), label: '', type: 'number', section: 'row', isRowNumber: true })
   }
   if (holdsRecursiveField(fields, options.repeated)) {
      if (options.numbered && (options.outlineMatches === true || matchRank('outline', query) > 0)) {
         entries.push({ path: childPath(options.repeated, true, OUTLINE_KEY), label: 'outline', type: 'string', section: 'row', isRowNumber: false, builtIn: 'outline' })
      }
      if (options.levelMatches === true || matchRank('level', query) > 0) {
         entries.push({ path: childPath(options.repeated, true, LEVEL_KEY), label: 'level', type: 'number', section: 'row', isRowNumber: false, builtIn: 'level' })
      }
   }
   return entries
}

/** The picker's rows for what was typed, best matches first within each section. */
export function ruleFieldEntries(fields: readonly DataField[], query: string, options: RuleFieldOptions): RuleFieldEntry[] {
   const ranked: { entry: RuleFieldEntry; rank: number; order: number }[] = []
   walkFields(fields, (field, path) => {
      // A path through an array reads an item: only "This row" reads one.
      if (path.includes('[]')) return
      const rank = matchRank(path, query)
      if (rank > 0) ranked.push({ entry: { path, label: path, type: field.type, section: 'fields', isRowNumber: false }, rank, order: ranked.length })
   })
   const listed = ranked.sort((first, second) => second.rank - first.rank || first.order - second.order).map(candidate => candidate.entry)
   const entries = [...rowEntries(fields, query, options), ...listed]
   return entries.filter(entry => {
      if (entry.path === options.exclude) return false
      if (options.onlyType === undefined) return true
      return valueTypeAt(fields, entry.path) === options.onlyType
   })
}
