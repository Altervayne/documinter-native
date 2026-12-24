/*
 * The write of a schema from a document's fields. The case is decided again on the schemas on disk at the moment of
 * writing, inside the store's queue for an existing one, so nothing changed since the writer read it is overwritten.
 */

// -- Utils Imports --
import { SchemaNameTakenError, newSchemaRecord } from './schemaRecord'
import { savedSchemaRecord } from './typst/schemas/savedSchemaRecord'
import { isSaveable, saveCaseOf } from './typst/schemas/saveFromDocument'

// -- Type Imports --
import type { BinderBackend } from './binderBackend'
import type { SchemaRecord } from './schemaRecord'
import type { SaveCase } from './typst/schemas/saveFromDocument'
import type { TypstDocument } from './typst/model/types'

export interface SchemaFromDocument {
   document:    TypstDocument
   name:        string
   withSamples: boolean
   sameIds:     ReadonlySet<string>
   /** The case the writer was shown and asked to save. */
   shown:       SaveCase
}

/** `stale`: what was shown no longer holds, and nothing was written. */
export type SchemaFromDocumentResult =
   | { status: 'saved'; schema: SchemaRecord }
   | { status: 'stale' }
   | { status: 'nameTaken' }

export type SchemaWriteBackend = Pick<BinderBackend, 'listSchemas' | 'createSchema' | 'updateSchema'>

export async function writeSchemaFromDocument(
   backend: SchemaWriteBackend,
   { document, name, withSamples, sameIds, shown }: SchemaFromDocument,
   newId: () => string = () => crypto.randomUUID(),
): Promise<SchemaFromDocumentResult> {
   const holds = (found: SaveCase): boolean =>
      isSaveable(found) && found.kind === shown.kind && found.target?.id === shown.target?.id && found.target?.revision === shown.target?.revision
   const decided = saveCaseOf(document, name, await backend.listSchemas(), sameIds, newId)
   if (!holds(decided)) return { status: 'stale' }

   const saved = (record: SchemaRecord, fields: SaveCase['fields']): SchemaRecord => {
      const now = new Date().toISOString()
      return savedSchemaRecord(record, { fields, samplesFrom: withSamples ? document : null, revision: newId(), now, newId })
   }
   if (decided.target === null) {
      try {
         const record = newSchemaRecord(newId(), name.trim(), new Date().toISOString())
         return { status: 'saved', schema: await backend.createSchema(saved(record, decided.fields)) }
      } catch (error) {
         if (error instanceof SchemaNameTakenError) return { status: 'nameTaken' }
         throw error
      }
   }

   let isStale = false
   const result = await backend.updateSchema(decided.target.id, current => {
      const again = saveCaseOf(document, name, [current], sameIds, newId)
      isStale = !holds(again)
      return isStale ? current : saved(current, again.fields)
   })
   if (result.status === 'unreadable') throw new Error(result.reason)
   if (result.status !== 'saved' || isStale) return { status: 'stale' }
   return { status: 'saved', schema: result.schema }
}
