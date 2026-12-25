/*
 * The schemas offered for a document, each compared with it and read for the search. Made once when the picker opens;
 * a search only picks among them. A schema without a saved version is never one: no document can take a draft.
 */

// -- Utils Imports --
import { placedFields } from './compareSchemas'
import { matchFields, matchFit } from './matchFields'
import { savedVersionOf } from './schemaVersion'
import { readSchema } from './searchSchemas'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { DataField } from '../model/types'
import type { FieldMatches } from './matchFields'
import type { SchemaFollower } from './schemaLibrary'
import type { RankedSchema } from './searchSchemas'

export interface PickerChoice extends RankedSchema {
   schema:        SchemaRecord
   fieldCount:    number
   followerCount: number
   /** Null when there is no field to compare with. */
   matches:       FieldMatches | null
   /** The schema's fields the document has already, by id; undefined when nothing is compared. */
   hereIds?:      ReadonlySet<string>
}

/** `mine` are the fields of the document, null for one that is not made yet. */
export function pickerChoices(
   schemas:   readonly SchemaRecord[],
   followers: ReadonlyMap<string, readonly SchemaFollower[]>,
   mine:      readonly DataField[] | null,
   typeWords: (field: DataField) => string[],
): PickerChoice[] {
   return schemas.filter(schema => savedVersionOf(schema) !== null).map(schema => {
      const following = followers.get(schema.id) ?? []
      const matches = mine === null || mine.length === 0 ? null : matchFields(mine, schema.published)
      return {
         schema, matches,
         fieldCount:    placedFields(schema.published).length,
         followerCount: following.length,
         searched:      readSchema(schema, following, typeWords),
         rank:          matches === null ? following.length : matchFit(matches),
         ...(matches === null ? {} : { hereIds: new Set(matches.rows.flatMap(({ kind, theirs }) => (kind === 'same' && theirs?.schemaFieldId !== undefined ? [theirs.schemaFieldId] : []))) }),
      }
   })
}

/** The one to show first: the best that can still be taken. */
export function firstChoice<Choice extends PickerChoice>(results: readonly Choice[], followedId: string | undefined): Choice | undefined {
   return results.find(({ schema }) => schema.id !== followedId) ?? results[0]
}
