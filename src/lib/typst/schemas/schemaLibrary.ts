/*
 * What the lists of schemas say of each one: the fields it shows, what a search finds in it, and the documents and
 * templates that follow it with the places that print each field. Read from the index and the templates; no document is
 * opened for it.
 */

// -- Utils Imports --
import { schemaFactsOf } from '../../documentRecord'
import { foldForSearch } from '../../foldForSearch'
import { isTypstTemplate } from '../../libraryTemplate'
import { walkFields } from '../model/dataPath'

// -- Type Imports --
import type { BinderDocumentRecord, DocumentSchemaFacts } from '../../../types'
import type { LibraryTemplate } from '../../libraryTemplate'
import type { SchemaRecord } from '../../schemaRecord'
import type { DataField, DataPath } from '../model/types'

// #########
// # TYPES #
// #########

/** A document or a template following a schema. */
export interface SchemaFollower extends Omit<DocumentSchemaFacts, 'id'> {
   id:    string
   title: string
   kind:  'document' | 'template'
}

/** The most places one document prints a field in, with that document. */
export interface FieldUses {
   count: number
   title: string
}

export interface SchemaMatch {
   schema: SchemaRecord
   /** The fields the search found. Empty when it found the name, or when nothing is searched. */
   found:  { id: string; path: DataPath }[]
}

// ##########
// # SEARCH #
// ##########

/** The fields a list counts: those of the last version, the draft while there is none. */
export function shownFieldsOf(schema: SchemaRecord): DataField[] {
   return schema.version === 0 ? schema.draft : schema.published
}

/** The schemas whose name or a field path holds `query`, letter case and accents ignored. */
export function matchingSchemas(schemas: readonly SchemaRecord[], query: string): SchemaMatch[] {
   const needle = foldForSearch(query.trim())
   return schemas.flatMap((schema): SchemaMatch[] => {
      if (foldForSearch(schema.name).includes(needle)) return [{ schema, found: [] }]
      const found: SchemaMatch['found'] = []
      walkFields(schema.draft, (field, path) => {
         if (foldForSearch(path).includes(needle)) found.push({ id: field.schemaFieldId ?? path, path })
      })
      return found.length === 0 ? [] : [{ schema, found }]
   })
}

// #############
// # FOLLOWERS #
// #############

/** Every document and template following a schema, by the schema's id, by title. */
export function followersBySchema(documents: readonly BinderDocumentRecord[], templates: readonly LibraryTemplate[]): Map<string, SchemaFollower[]> {
   const followers = new Map<string, SchemaFollower[]>()
   const add = (facts: DocumentSchemaFacts | undefined, id: string, title: string, kind: SchemaFollower['kind']): void => {
      if (facts === undefined) return
      const { id: schemaId, ...rest } = facts
      followers.set(schemaId, [...followers.get(schemaId) ?? [], { ...rest, id, title, kind }])
   }
   for (const document of documents) add(document.schema, document.id, document.meta.title, 'document')
   for (const template of templates) if (isTypstTemplate(template)) add(schemaFactsOf(template.typst), template.id, template.name, 'template')
   for (const list of followers.values()) list.sort((first, second) => first.title.localeCompare(second.title))
   return followers
}

/** Whether a schema has a version its follower did not take, and was not told to leave alone. */
export function isBehind({ id, revision }: Pick<SchemaFollower, 'id' | 'revision'>, schema: SchemaRecord): boolean {
   return schema.revision !== null && revision !== schema.revision && schema.skipped[id] !== schema.revision
}

/** Where each field is printed the most, by field id. A field no document prints is not listed. */
export function highestUses(followers: readonly SchemaFollower[]): Map<string, FieldUses> {
   const highest = new Map<string, FieldUses>()
   for (const { uses, title } of followers) {
      for (const [id, count] of Object.entries(uses)) {
         if (count > (highest.get(id)?.count ?? 0)) highest.set(id, { count, title })
      }
   }
   return highest
}
