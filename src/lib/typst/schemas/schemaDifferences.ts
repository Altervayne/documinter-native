// -- Utils Imports --
import { isSamePlace, isSameType, placedById, placedFields } from './compareSchemas'

// -- Type Imports --
import type { PlacedField } from './compareSchemas'
import type { TypstDocument } from '../model/types'

export interface SchemaDifference {
   fieldId: string
   kind:    'renamed' | 'moved' | 'retyped'
   /** The field in the version last taken. */
   theirs:  PlacedField
   mine:    PlacedField
}

/** Where a document's fields differ from the version it last took, in name, place or type, read from the document alone.
 *  Its own fields, the ones it no longer holds and the settings do not count. */
export function schemaDifferences(document: TypstDocument): SchemaDifference[] {
   const press = document.press
   if (press?.schema === undefined) return []
   const base = placedById(placedFields(press.schema.base))
   const differences: SchemaDifference[] = []
   for (const [fieldId, mine] of placedById(placedFields(press.fields))) {
      const theirs = base.get(fieldId)
      if (theirs === undefined) continue
      if (theirs.field.key !== mine.field.key) differences.push({ fieldId, kind: 'renamed', theirs, mine })
      if (!isSamePlace(theirs, mine)) differences.push({ fieldId, kind: 'moved', theirs, mine })
      if (!isSameType(theirs.field, mine.field)) differences.push({ fieldId, kind: 'retyped', theirs, mine })
   }
   return differences
}
