/*
 * The hidden ids that tie a document's fields to the fields of the schema it follows. An id is minted once in the
 * schema and never reused; paths stay what chips, rules and bindings hold.
 */

// -- Utils Imports --
import { childPath, walkFields } from '../model/dataPath'

// -- Type Imports --
import type { DataField, DataPath } from '../model/types'

/** The ids the fields carry, at every depth. */
export function schemaIdsOf(fields: readonly DataField[]): Set<string> {
   const ids = new Set<string>()
   walkFields(fields, field => {
      if (field.schemaFieldId !== undefined) ids.add(field.schemaFieldId)
   })
   return ids
}

/** The fields with each id `keeps` refuses removed, and each id an earlier field already holds. `cleared` lists them in
 *  field order; the list itself comes back when none goes. */
export function clearSchemaIds(fields: DataField[], keeps: (id: string) => boolean): { fields: DataField[]; cleared: { path: DataPath; id: string }[] } {
   const cleared: { path: DataPath; id: string }[] = []
   const seen = new Set<string>()
   function visit(level: DataField[], parentPath: DataPath | null, parentIsArray: boolean): DataField[] {
      const next = level.map(field => {
         const path = childPath(parentPath, parentIsArray, field.key)
         let kept = field
         const id = field.schemaFieldId
         if (id !== undefined && (seen.has(id) || !keeps(id))) {
            cleared.push({ path, id })
            const { schemaFieldId: _cleared, ...rest } = field
            kept = rest
         } else if (id !== undefined) {
            seen.add(id)
         }
         if (kept.fields === undefined) return kept
         const children = visit(kept.fields, path, kept.type === 'array')
         return children === kept.fields ? kept : { ...kept, fields: children }
      })
      return next.every((field, index) => field === level[index]) ? level : next
   }
   return { fields: visit(fields, null, false), cleared }
}

/** The fields without any schema id: a document that stops following its schema, or takes another. */
export function withoutSchemaIds(fields: DataField[]): DataField[] {
   return clearSchemaIds(fields, () => false).fields
}
