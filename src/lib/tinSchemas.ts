/*
 * What a Tin does with schemas: which ones it carries, how a skipped version travels, and what an incoming document
 * follows when its schema is here already. A schema keeps its id in a Tin, and documents get new ones in a merge, so a
 * skip rides on the entry of its document or template and never in the schema.
 */

// -- Utils Imports --
import { storedSchema } from './filesystem/schemaFile'
import { clearSchemaIds, schemaIdsOf, withoutSchemaIds } from './typst/schemas/fieldIds'

// -- Type Imports --
import type { SchemaRecord } from './schemaRecord'
import type { TinDocument, TinTemplate } from './tinFile'
import type { SchemaLink, TypstDocument } from './typst/model/types'

/** Schema id -> document or template id -> the revision not to mention to it again. */
export type SchemaSkips = ReadonlyMap<string, Record<string, string>>

/** The schema a document or template follows, or null. */
export function followedSchema(item: TinDocument | TinTemplate): SchemaLink | null {
   return 'kind' in item && item.kind === 'typst' ? item.typst.press?.schema ?? null : null
}

export function toTinSchema(schema: SchemaRecord): SchemaRecord {
   return { ...storedSchema(schema), skipped: {} }
}

/** The item carrying the version its schema is not to mention to it, when there is one. `itemId` is its id here. */
export function withSkippedRevision<Item extends TinDocument | TinTemplate>(item: Item, itemId: string, schemas: readonly SchemaRecord[]): Item {
   const link = followedSchema(item)
   const skippedRevision = link === null ? undefined : schemas.find(schema => schema.id === link.id)?.skipped[itemId]
   return skippedRevision === undefined ? item : { ...item, skippedRevision }
}

/** The skips of imported items, each under the id its item gets here. */
export function importedSkips(items: readonly { id: string; item: TinDocument | TinTemplate }[]): SchemaSkips {
   const skips = new Map<string, Record<string, string>>()
   for (const { id, item } of items) {
      const link = followedSchema(item)
      if (link === null || item.skippedRevision === undefined) continue
      skips.set(link.id, { ...skips.get(link.id), [id]: item.skippedRevision })
   }
   return skips
}

/**
 * What an incoming document follows when the Binder keeps its own schemas. At our revision or at a lower version its
 * link stays. Otherwise it would be ahead of the schema here, so it takes our version as its base, its fields untouched
 * but for the ids our version does not hold. A schema here with no saved version has nothing to follow: the link goes.
 */
export function linkedToSchemaHere(typst: TypstDocument, here: readonly SchemaRecord[]): TypstDocument {
   const press = typst.press
   const link = press?.schema
   const schema = here.find(candidate => candidate.id === link?.id)
   if (press === undefined || link === undefined || schema === undefined) return typst
   if (link.revision === schema.revision || link.version < schema.version) return typst
   if (schema.revision === null) {
      const { schema: _link, ...rest } = press
      return { ...typst, press: { ...rest, fields: withoutSchemaIds(press.fields) } }
   }
   const held = schemaIdsOf(schema.published)
   return {
      ...typst,
      press: {
         ...press,
         fields: clearSchemaIds(press.fields, id => held.has(id)).fields,
         schema: { id: schema.id, name: schema.name, version: schema.version, revision: schema.revision, base: schema.published },
      },
   }
}
