/*
 * A document's fields matched by path with those of a schema it does not follow yet, and what taking the schema makes of
 * them. Nothing of the author's is replaced: a field both have stays as it is and takes the schema's id, a field only the
 * schema has is added empty, and one with no place is left out. The picker's map and what is written both come from here.
 */

// -- Utils Imports --
import { childPath } from '../model/dataPath'
import { clearMisplacedRecursion } from '../model/pressFields'
import { pressOf, withPress } from '../model/pressLayer'
import { isSameType, placedFields } from './compareSchemas'
import { withoutSchemaIds } from './fieldIds'
import { linkToVersion } from './schemaVersion'

// -- Type Imports --
import type { DataField, DataPath, TypstDocument } from '../model/types'
import type { SchemaVersion } from './schemaVersion'

// #########
// # TYPES #
// #########

/** `same`: both have it, with one type. `kept`: both have it, the author's type stays. `leftOut`: the field it belongs in
 *  has another type in the document, so it has no place and is not counted as added. `own`: only the document has it. */
export type FieldMatchKind = 'same' | 'kept' | 'added' | 'leftOut' | 'own'

export interface FieldMatch {
   kind:    FieldMatchKind
   path:    DataPath
   /** The document's field. Absent on an added one and one left out. */
   mine?:   DataField
   /** The schema's field. Absent on the document's own. */
   theirs?: DataField
}

export interface FieldMatches {
   /** The schema's fields in its order, then the document's own in its order. */
   rows:   FieldMatch[]
   /** The document's fields with the added ones, each field of the schema carrying its id. */
   fields: DataField[]
}

// #########
// # MATCH #
// #########

type MatchRows = Map<DataPath, FieldMatch>

/** The index a field of the schema is added at: after the closest field listed before it, else first. */
function placeAmong(level: readonly DataField[], theirs: readonly DataField[], at: number): number {
   const before = theirs.slice(0, at).findLast(candidate => level.some(field => field.key === candidate.key))
   return before === undefined ? 0 : level.findIndex(field => field.key === before.key) + 1
}

function markLeftOut(rows: MatchRows, fields: readonly DataField[], parentPath: DataPath, parentIsArray: boolean): void {
   for (const field of fields) {
      const path = childPath(parentPath, parentIsArray, field.key)
      rows.set(path, { kind: 'leftOut', path, theirs: field })
      if (field.fields !== undefined) markLeftOut(rows, field.fields, path, field.type === 'array')
   }
}

function markAdded(rows: MatchRows, field: DataField, path: DataPath): void {
   rows.set(path, { kind: 'added', path, theirs: field })
   for (const child of field.fields ?? []) markAdded(rows, child, childPath(path, field.type === 'array', child.key))
}

function mergeLevel(rows: MatchRows, mine: readonly DataField[], theirs: readonly DataField[], parentPath: DataPath | null, parentIsArray: boolean): DataField[] {
   const level = [...mine]
   theirs.forEach((field, at) => {
      const path = childPath(parentPath, parentIsArray, field.key)
      const index = level.findIndex(candidate => candidate.key === field.key)
      if (index === -1) {
         level.splice(placeAmong(level, theirs, at), 0, field)
         markAdded(rows, field, path)
         return
      }
      const current = level[index]
      const matched: DataField = { ...current }
      if (field.schemaFieldId !== undefined) matched.schemaFieldId = field.schemaFieldId
      rows.set(path, { kind: isSameType(current, field) ? 'same' : 'kept', path, mine: current, theirs: field })
      if (field.fields !== undefined) {
         if (current.fields !== undefined && current.type === field.type) matched.fields = mergeLevel(rows, current.fields, field.fields, path, field.type === 'array')
         else markLeftOut(rows, field.fields, path, field.type === 'array')
      }
      level[index] = matched
   })
   return level
}

/** The fields `mine` would become by taking `theirs`, and what happens to each. Ids of a schema followed before go
 *  first. */
export function matchFields(mine: readonly DataField[], theirs: readonly DataField[]): FieldMatches {
   const own = withoutSchemaIds([...mine])
   const matched: MatchRows = new Map()
   const { fields } = clearMisplacedRecursion(mergeLevel(matched, own, theirs, null, false))
   const rows = [...matched.values()]
   for (const { field, path } of placedFields(own)) {
      if (matched.get(path)?.mine === undefined) rows.push({ kind: 'own', path, mine: field })
   }
   return { rows, fields }
}

/** How much a schema and a document share, from 0 to 1, against the size of both: a small schema whose fields are all
 *  here does not win by its size. */
export function matchFit({ rows }: FieldMatches): number {
   const mine = rows.filter(row => row.mine !== undefined).length
   const theirs = rows.filter(row => row.theirs !== undefined).length
   return mine + theirs === 0 ? 0 : 2 * rows.filter(row => row.kind === 'same').length / (mine + theirs)
}

/** The document with a schema's missing fields added, no sample value with them, following that version. The fields of a
 *  schema followed before all stay, as the document's own. */
export function takeSchema(document: TypstDocument, schema: SchemaVersion): TypstDocument {
   const press = pressOf(document)
   return withPress(document, { ...press, fields: matchFields(press.fields, schema.fields).fields, schema: linkToVersion(schema) })
}
