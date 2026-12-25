/*
 * What a Tin does with schemas: which ones it carries, how a skipped version travels, which ones a merge asks about, and
 * what an incoming document follows when its schema is here already. A schema keeps its id in a Tin, and documents get
 * new ones in a merge, so a skip rides on the entry of its document or template and never in the schema. Whatever is
 * chosen, no document ends up ahead of its schema.
 */

// -- Utils Imports --
import { storedSchema } from './filesystem/schemaFile'
import { clearSchemaIds, schemaIdsOf, withoutSchemaIds } from './typst/schemas/fieldIds'
import { unsavedChanges } from './typst/schemas/saveVersion'

// -- Type Imports --
import type { SchemaRecord } from './schemaRecord'
import type { TinDocument, TinTemplate } from './tinFile'
import type { SchemaLink, TypstDocument } from './typst/model/types'

/** Schema id -> document or template id -> the revision not to mention to it again. */
export type SchemaSkips = ReadonlyMap<string, Record<string, string>>

/** The schemas to take from the Tin over the ones here: schema id -> the revision here that was shown when it was
 *  chosen. Any other schema here is kept. */
export type SchemaTakes = ReadonlyMap<string, string | null>

/** A schema that is here at another saved version than the Tin's. */
export interface TinSchemaQuestion {
   here:     SchemaRecord
   inTin:    SchemaRecord
   /** The one here holds changes no version has: taking the Tin's would lose them. */
   hasDraft: boolean
}

/** What a merge did with the schemas. */
export interface MergedSchemas {
   /** The schemas that were here before, as they are now. */
   here:     SchemaRecord[]
   takenIds: ReadonlySet<string>
   /** How many came from the Tin, new or taken over one here. */
   brought:  number
}

/** A schema chosen to be replaced has a draft or another version by now. Nothing was written. */
export class TinSchemaMovedError extends Error {
   constructor() {
      super('A schema to replace was changed since it was chosen')
      this.name = 'TinSchemaMovedError'
   }
}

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

// ##########
// # CHOICE #
// ##########

/** Whether replacing the schema's fields would lose changes. */
export function hasUnsavedDraft(schema: SchemaRecord): boolean {
   return schema.version === 0 ? schema.draft.length > 0 : unsavedChanges(schema).length > 0
}

/** The schemas a merge asks about, in the Tin's order. `unsavedId` is one whose latest edits could not reach its file. */
export function schemasToAsk(inTin: readonly SchemaRecord[], here: readonly SchemaRecord[], unsavedId: string | null): TinSchemaQuestion[] {
   return inTin.flatMap(schema => {
      const own = here.find(candidate => candidate.id === schema.id)
      // Without a saved version the Tin's has nothing to take.
      if (own === undefined || schema.revision === null || schema.revision === own.revision) return []
      return [{ here: own, inTin: schema, hasDraft: own.id === unsavedId || hasUnsavedDraft(own) }]
   })
}

/** The schema here with the Tin's saved version as its next one, whatever number that had there: a document here at
 *  another revision is then behind it. Its name, samples and card places stay. */
export function withTinVersion(here: SchemaRecord, inTin: SchemaRecord, now: string): SchemaRecord {
   return {
      ...here, updatedAt: now, savedOn: now,
      version: here.version + 1, revision: inTin.revision,
      published: inTin.published, draft: inTin.published,
   }
}

// #########
// # LINKS #
// #########

/** What an incoming document follows once the schemas are merged. */
export function linkedAfterMerge(typst: TypstDocument, { here, takenIds }: MergedSchemas): TypstDocument {
   const taken = here.find(schema => schema.id === typst.press?.schema?.id && takenIds.has(schema.id))
   return taken === undefined ? linkedToSchemaHere(typst, here) : linkedToTaken(typst, taken)
}

/** A document whose schema was taken from the Tin: up to date at the revision taken, with the number it has here. At any
 *  other it is behind, under a number below the schema's. A document's number starts at 1, which is then as low as the
 *  first version of a schema that had none. */
function linkedToTaken(typst: TypstDocument, schema: SchemaRecord): TypstDocument {
   const press = typst.press
   const link = press?.schema
   if (press === undefined || link === undefined) return typst
   const version = link.revision === schema.revision ? schema.version : Math.max(1, Math.min(link.version, schema.version - 1))
   return version === link.version ? typst : { ...typst, press: { ...press, schema: { ...link, version } } }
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
