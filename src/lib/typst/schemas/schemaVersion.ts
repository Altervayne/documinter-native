// -- Type Imports --
import type { DataField, SchemaLink } from '../model/types'

/** One saved version of a schema, as a document takes it. */
export interface SchemaVersion extends Omit<SchemaLink, 'base'> {
   /** Every field with its `schemaFieldId`. */
   fields: DataField[]
}

/** The link of a document that has just taken this version. */
export function linkToVersion(schema: SchemaVersion): SchemaLink {
   return { id: schema.id, name: schema.name, version: schema.version, revision: schema.revision, base: schema.fields }
}
