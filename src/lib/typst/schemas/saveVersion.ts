/*
 * What saving a version of a schema shows, asks and writes. A field gone and one of its type new in the same place may
 * be one field renamed the long way: that is asked, and a yes gives the new field the hidden id of the old one, so the
 * documents printing it follow.
 */

// -- Utils Imports --
import { compareSchemas, isSamePlace, isSameType } from './compareSchemas'
import { schemaIdsOf } from './fieldIds'
import { holdsFields } from '../model/pressFields'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { PlacedField, SchemaChange } from './compareSchemas'
import type { DataField } from '../model/types'

export interface SameFieldPair {
   removed: PlacedField & { id: string }
   added:   PlacedField & { id: string }
}

/** The changes no version holds yet. A schema without a version has none to compare with. */
export function unsavedChanges(record: Pick<SchemaRecord, 'version' | 'published' | 'draft'>): SchemaChange[] {
   return record.version === 0 ? [] : compareSchemas(record.published, record.draft)
}

/** The removed fields that may be an added one under a new name: the same type in the same place, holding no fields. */
export function sameFieldPairs(before: readonly DataField[], after: readonly DataField[]): SameFieldPair[] {
   const changes = compareSchemas(before, after)
   const added = changes.flatMap(change => (change.kind === 'added' && change.after !== undefined ? [{ ...change.after, id: change.fieldId }] : []))
   return changes.flatMap(change => {
      if (change.kind !== 'removed' || change.before === undefined || holdsFields(change.before.field)) return []
      const removed = { ...change.before, id: change.fieldId }
      const index = added.findIndex(candidate => isSamePlace(candidate, removed) && isSameType(candidate.field, removed.field))
      return index === -1 ? [] : [{ removed, added: added.splice(index, 1)[0] }]
   })
}

/** The fields with each id of `renumbered` replaced. A list already holding the new id keeps both fields as they are. */
export function withRenumberedIds(fields: DataField[], renumbered: ReadonlyMap<string, string>): DataField[] {
   if (renumbered.size === 0) return fields
   const present = schemaIdsOf(fields)
   function visit(level: DataField[]): DataField[] {
      const next = level.map(field => {
         const id = field.schemaFieldId === undefined ? undefined : renumbered.get(field.schemaFieldId)
         const children = field.fields === undefined ? undefined : visit(field.fields)
         if ((id === undefined || present.has(id)) && children === field.fields) return field
         return { ...field, ...(id === undefined || present.has(id) ? {} : { schemaFieldId: id }), ...(children === undefined ? {} : { fields: children }) }
      })
      return next.every((field, index) => field === level[index]) ? level : next
   }
   return visit(fields)
}

/** The record with its draft saved as the next version. */
export function withNextVersion(record: SchemaRecord, revision: string, now: string): SchemaRecord {
   return { ...record, version: record.version + 1, revision, savedOn: now, published: record.draft }
}
