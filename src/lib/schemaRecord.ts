/*
 * A schema of the Binder: a data format documents take a copy of and follow. `draft` is what the editor shows and
 * saves as it goes; `published` is what the last "Save version" froze, the only fields a document ever takes. View,
 * folds, card places and samples are saved with the schema and never make a version.
 */

// -- Utils Imports --
import { foldForSearch } from './foldForSearch'

// -- Type Imports --
import type { AssetHash, DataField, DataSample, PressLayer, SampleId, TypstAsset } from './typst/model/types'

export type SchemaView = 'map' | 'written' | 'cases'

export interface SchemaRecord {
   id:            string
   /** Unique in the Binder (isSameSchemaName). Empty until the writer names it; any number may be unnamed. */
   name:          string
   createdAt:     string
   updatedAt:     string
   /** 0 until the first saved version. */
   version:       number
   /** Minted by each saved version: what tells a document it is behind. Null exactly when `version` is 0. */
   revision:      string | null
   savedOn:       string | null
   published:     DataField[]
   draft:         DataField[]
   samples:       DataSample[]
   activeSample?: SampleId
   /** Never stored empty. */
   images?:       PressLayer['images']
   /** The bytes of `images`, by the key each image names. */
   assets?:       Record<AssetHash, TypstAsset>
   /** Card places by field id, ROOT_CARD_ID for the schema itself. */
   cards:         Record<string, { x: number; y: number }>
   /** The cards moved by hand. */
   placed:        string[]
   folded:        string[]
   view:          SchemaView
   /** Document or template id -> the revision not to mention to it again. */
   skipped:       Record<string, string>
}

export const ROOT_CARD_ID = 'root'

/** What an update did. `changed`: the file was changed outside the app since the record the caller holds, and nothing
 *  was written. `unreadable`: its file is there and no longer reads as a schema; it is left as it is. */
export type SchemaUpdateResult =
   | { status: 'saved'; schema: SchemaRecord }
   | { status: 'changed'; current: SchemaRecord }
   | { status: 'unreadable'; reason: string }
   | { status: 'missing' }

export interface SchemaUpdateOptions {
   /** The record the caller last read or was handed back. Given, an outside change is reported instead of
    *  overwritten; writes made by the app itself in between are no conflict. */
   basedOn?: SchemaRecord
}

/** A schema was given a name another schema of the Binder has. */
export class SchemaNameTakenError extends Error {
   constructor(message = 'A schema with this name already exists in this Binder') {
      super(message)
      this.name = 'SchemaNameTakenError'
   }
}

/** An empty schema, with no saved version. */
export function newSchemaRecord(id: string, name: string, now: string): SchemaRecord {
   return {
      id, name, createdAt: now, updatedAt: now,
      version: 0, revision: null, savedOn: null,
      published: [], draft: [], samples: [],
      cards: {}, placed: [], folded: [], view: 'map', skipped: {},
   }
}

/** Letter case, accents and outer spaces ignored. Two unnamed schemas do not share a name. */
export function isSameSchemaName(first: string, second: string): boolean {
   const folded = foldForSearch(first.trim())
   return folded !== '' && folded === foldForSearch(second.trim())
}

/** `name`, or its first free numbered form ("Invoice 2"). */
export function nextFreeSchemaName(name: string, isTaken: (name: string) => boolean): string {
   if (!isTaken(name)) return name
   for (let suffix = 2; ; suffix++) {
      const candidate = `${name.trim()} ${suffix}`
      if (!isTaken(candidate)) return candidate
   }
}

/** A copy no document follows: its draft, samples and card places under fresh ids, with no saved version. */
export function duplicateSchemaRecord(source: SchemaRecord, name: string, now: string, newId: () => string): SchemaRecord {
   const copy = structuredClone(source)
   const newIds = new Map([[ROOT_CARD_ID, ROOT_CARD_ID]])
   function withFreshIds(fields: DataField[]): DataField[] {
      return fields.map(field => {
         const id = newId()
         if (field.schemaFieldId !== undefined) newIds.set(field.schemaFieldId, id)
         return { ...field, schemaFieldId: id, ...(field.fields === undefined ? {} : { fields: withFreshIds(field.fields) }) }
      })
   }
   const draft = withFreshIds(copy.draft)
   const renamed = (ids: string[]): string[] => ids.flatMap(id => newIds.get(id) ?? [])
   return {
      ...copy,
      ...newSchemaRecord(newId(), name, now),
      draft,
      samples: copy.samples,
      cards:   Object.fromEntries(Object.entries(copy.cards).flatMap(([id, place]) => renamed([id]).map(freshId => [freshId, place]))),
      placed:  renamed(copy.placed),
      folded:  renamed(copy.folded),
      view:    copy.view,
   }
}
