/*
 * The Data panel's field list: every field in order, stepped in under the object or array holding it. A folded
 * container hides what it holds; a search shows the fields whose path holds the searched text, with the
 * containers above them, whatever is folded. A recursive field is one row with nothing under it: the shape of its
 * items is listed once, under the enclosing array.
 */

// -- Utils Imports --
import { childPath } from '../model/dataPath'
import { holdsFields, isContainerType } from '../model/pressFields'

// -- Type Imports --
import type { DataField, DataPath } from '../model/types'

export interface DataFieldRow {
   field:        DataField
   path:         DataPath
   parentPath:   DataPath | null
   depth:        number
   /** Its place among its siblings. */
   index:        number
   /** An object or an array that lists fields under it: a recursive field lists none, its shape is the enclosing array's. */
   isContainer:  boolean
}

function collect(fields: readonly DataField[], parentPath: DataPath | null, parentIsArray: boolean, depth: number, into: DataFieldRow[]): void {
   fields.forEach((field, index) => {
      const path = childPath(parentPath, parentIsArray, field.key)
      into.push({ field, path, parentPath, depth, index, isContainer: isContainerType(field.type) && field.recursive !== true })
      if (field.fields !== undefined) collect(field.fields, path, field.type === 'array', depth + 1, into)
   })
}

function isUnder(row: DataFieldRow, ancestor: DataFieldRow): boolean {
   return row.path.startsWith(`${ancestor.path}.`) || row.path.startsWith(`${ancestor.path}[].`)
}

export function dataFieldRows(fields: readonly DataField[], collapsed: ReadonlySet<DataPath>, search: string): DataFieldRow[] {
   const all: DataFieldRow[] = []
   collect(fields, null, false, 0, all)
   const needle = search.trim().toLowerCase()
   if (needle !== '') {
      const matching = all.filter(row => row.path.toLowerCase().includes(needle))
      return all.filter(row => matching.some(match => match === row || isUnder(match, row)))
   }
   const folded = all.filter(row => collapsed.has(row.path))
   return all.filter(row => !folded.some(container => isUnder(row, container)))
}

/** How many fields hold a value of their own (every field but an object or an array of objects). */
export function valueFieldCount(fields: readonly DataField[]): number {
   const all: DataFieldRow[] = []
   collect(fields, null, false, 0, all)
   return all.filter(row => !holdsFields(row.field)).length
}

/** How many fields there are, containers included. */
export function fieldCount(fields: readonly DataField[]): number {
   const all: DataFieldRow[] = []
   collect(fields, null, false, 0, all)
   return all.length
}
