/*
 * Saving a document's fields into a schema: which case holds for the typed name, the fields that would be written, and
 * the document linked to the version that was. Read from the document and the schemas as they are, so the dialog and
 * the write decide alike. A schema and a document that both changed are never merged: saving stops.
 */

// -- Utils Imports --
import { childPath } from '../model/dataPath'
import { pressOf, withPress } from '../model/pressLayer'
import { isSameSchemaName } from '../../schemaRecord'
import { compareSchemas, placedFields } from './compareSchemas'
import { clearSchemaIds, schemaIdsOf, withoutSchemaIds } from './fieldIds'
import { sameFieldPairs, withRenumberedIds } from './saveVersion'
import { withFieldIds } from './schemaDraft'
import { linkToVersion } from './schemaVersion'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { SchemaChange } from './compareSchemas'
import type { SameFieldPair } from './saveVersion'
import type { DataField, DataPath, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** `new`: the name is free. `next`: the schema the document follows. `matched`: another one, its fields matched by
 *  path. The others save nothing: `unversioned` has no version to follow, `behind` and `drafted` would lose what one
 *  side changed. */
export type SaveCaseKind = 'unnamed' | 'new' | 'unversioned' | 'behind' | 'drafted' | 'nothing' | 'next' | 'matched'

export interface SaveCase {
   kind:    SaveCaseKind
   /** The schema of the typed name. */
   target:  SchemaRecord | null
   /** Whether the document follows it. */
   isOwn:   boolean
   /** What would be written, every field with its id. */
   fields:  DataField[]
   /** Against the target's saved version, the answers to `pairs` applied. */
   changes: SchemaChange[]
   /** The removed fields that may be added ones under a new name. */
   pairs:   SameFieldPair[]
}

export function isSaveable({ kind }: Pick<SaveCase, 'kind'>): boolean {
   return kind === 'new' || kind === 'next' || kind === 'matched'
}

// ##########
// # FIELDS #
// ##########

/** The fields with each id of the field of `published` at the same path, and none of their own. */
function matchedByPath(mine: DataField[], published: readonly DataField[]): DataField[] {
   const ids = new Map(placedFields(published).map(({ field, path }) => [path, field.schemaFieldId]))
   function visit(level: DataField[], parentPath: DataPath | null, parentIsArray: boolean): DataField[] {
      return level.map(field => {
         const path = childPath(parentPath, parentIsArray, field.key)
         const id = ids.get(path)
         return {
            ...field,
            ...(id === undefined ? {} : { schemaFieldId: id }),
            ...(field.fields === undefined ? {} : { fields: visit(field.fields, path, field.type === 'array') }),
         }
      })
   }
   return visit(withoutSchemaIds(mine), null, false)
}

// ########
// # CASE #
// ########

/** The case of saving `document`'s fields under `name`. `sameIds` are the removed fields answered to be the added one
 *  of their pair. */
export function saveCaseOf(document: TypstDocument, name: string, schemas: readonly SchemaRecord[], sameIds: ReadonlySet<string>, newId: () => string): SaveCase {
   const press = pressOf(document)
   const target = schemas.find(schema => isSameSchemaName(schema.name, name)) ?? null
   const isOwn = target !== null && press.schema?.id === target.id
   const bare = { target, isOwn, fields: [], changes: [], pairs: [] }
   if (name.trim() === '' || press.fields.length === 0) return { ...bare, kind: 'unnamed' }
   if (target === null) return { ...bare, kind: 'new', fields: withFieldIds(withoutSchemaIds(press.fields), newId) }
   if (target.version === 0) return { ...bare, kind: 'unversioned' }
   if (isOwn && press.schema?.revision !== target.revision) return { ...bare, kind: 'behind' }
   if (compareSchemas(target.published, target.draft).length > 0) return { ...bare, kind: 'drafted' }

   const candidate = withFieldIds(isOwn ? press.fields : matchedByPath(press.fields, target.published), newId)
   const pairs = sameFieldPairs(target.published, candidate)
   const renumbered = new Map(pairs.filter(({ removed }) => sameIds.has(removed.id)).map(({ removed, added }) => [added.id, removed.id]))
   const fields = withRenumberedIds(candidate, renumbered)
   const changes = compareSchemas(target.published, fields)
   return { ...bare, kind: changes.length === 0 ? 'nothing' : isOwn ? 'next' : 'matched', fields, changes, pairs }
}

// ########
// # LINK #
// ########

/** The document following the version just saved from its fields. Ids go by path, so what was edited while the schema
 *  was written stays; a field that already has one of the version's keeps it through a new name. */
export function linkToSaved(document: TypstDocument, schema: SchemaRecord): TypstDocument {
   const press = pressOf(document)
   if (schema.revision === null || press.fields.length === 0) return document
   const known = schemaIdsOf(schema.published)
   const taken = new Set([...schemaIdsOf(press.fields)].filter(id => known.has(id)))
   const ids = new Map(placedFields(schema.published).map(({ field, path }) => [path, field.schemaFieldId]))
   function visit(level: DataField[], parentPath: DataPath | null, parentIsArray: boolean): DataField[] {
      return level.map(field => {
         const path = childPath(parentPath, parentIsArray, field.key)
         let id = field.schemaFieldId !== undefined && known.has(field.schemaFieldId) ? field.schemaFieldId : undefined
         const atPath = ids.get(path)
         if (id === undefined && atPath !== undefined && !taken.has(atPath)) {
            id = atPath
            taken.add(atPath)
         }
         const { schemaFieldId: _previous, ...rest } = field
         return {
            ...rest,
            ...(id === undefined ? {} : { schemaFieldId: id }),
            ...(field.fields === undefined ? {} : { fields: visit(field.fields, path, field.type === 'array') }),
         }
      })
   }
   const { fields } = clearSchemaIds(visit(press.fields, null, false), id => known.has(id))
   const link = linkToVersion({ id: schema.id, name: schema.name, version: schema.version, revision: schema.revision, fields: schema.published })
   return withPress(document, { ...press, fields, schema: link })
}
