/*
 * What changed between two versions of a schema, matched by the hidden ids. A field's name, place, type and settings are
 * compared apart, so a field both renamed and moved gives two changes. The order of siblings is no change. The settings
 * a new type cannot carry go with the type and are no change of their own.
 */

// -- Utils Imports --
import { walkFields } from '../model/dataPath'
import { formatsForField, printedType } from '../model/pressFields'

// -- Type Imports --
import type { FieldPropertiesPatch } from '../model/pressFieldRetype'
import type { DataField, DataPath } from '../model/types'

// #########
// # TYPES #
// #########

export type SchemaChangeKind = 'added' | 'renamed' | 'moved' | 'retyped' | 'settings' | 'removed'

export interface PlacedField {
   field:      DataField
   path:       DataPath
   /** The schema id of the field it sits in. Null at the root, and in a field that has none: `parentPath` tells them
    *  apart. */
   parentId:   string | null
   parentPath: DataPath | null
}

export interface SchemaChange {
   fieldId: string
   kind:    SchemaChangeKind
   /** Absent on an added field. */
   before?: PlacedField
   /** Absent on a removed field. */
   after?:  PlacedField
}

export type FieldShapePatch = Required<Pick<FieldPropertiesPatch, 'type'>> & Pick<FieldPropertiesPatch, 'itemType' | 'recursive'>

/** Every setting a field has, one it lacks as undefined, so the patch clears it. */
export type FieldSettingsPatch = Pick<FieldPropertiesPatch, 'label' | 'format' | 'required' | 'digits' | 'currency' | 'note'>

// #########
// # READS #
// #########

/** Every field with its place, parents before their fields. */
export function placedFields(fields: readonly DataField[]): PlacedField[] {
   const placed: PlacedField[] = []
   const ids = new Map<DataPath, string | null>()
   walkFields(fields, (field, path, parentPath) => {
      ids.set(path, field.schemaFieldId ?? null)
      placed.push({ field, path, parentId: parentPath === null ? null : ids.get(parentPath) ?? null, parentPath })
   })
   return placed
}

/** The placed fields that carry a schema id, by it. */
export function placedById(placed: readonly PlacedField[]): Map<string, PlacedField> {
   return new Map(placed.flatMap(entry => (entry.field.schemaFieldId === undefined ? [] : [[entry.field.schemaFieldId, entry] as const])))
}

/** Whether two fields sit in the same field, or both at the root. */
export function isSamePlace(first: PlacedField, second: PlacedField): boolean {
   if (first.parentPath === null || second.parentPath === null) return first.parentPath === second.parentPath
   return first.parentId !== null && first.parentId === second.parentId
}

export function shapePatchOf(field: DataField): FieldShapePatch {
   return { type: field.type, itemType: field.itemType, recursive: field.recursive }
}

export function isSameType(first: DataField, second: DataField): boolean {
   return first.type === second.type && first.itemType === second.itemType && first.recursive === second.recursive
}

/** The settings of `field` that a field of the type of `shape` can carry. */
export function settingsOf(field: DataField, shape: DataField = field): FieldSettingsPatch {
   const format = field.format !== undefined && formatsForField(shape).includes(field.format) ? field.format : undefined
   return {
      label:    field.label === '' ? undefined : field.label,
      format,
      required: field.required,
      digits:   printedType(shape) === 'number' ? field.digits : undefined,
      currency: format === 'money' ? field.currency : undefined,
      note:     field.note === '' ? undefined : field.note,
   }
}

export function areSameSettings(first: FieldSettingsPatch, second: FieldSettingsPatch): boolean {
   return (Object.keys(first) as (keyof FieldSettingsPatch)[]).every(key => first[key] === second[key])
}

// ###########
// # COMPARE #
// ###########

const KIND_ORDER: readonly SchemaChangeKind[] = ['added', 'renamed', 'moved', 'retyped', 'settings', 'removed']

/** The changes from one version's fields to another's, grouped by kind and in field order within one. */
export function compareSchemas(before: readonly DataField[], after: readonly DataField[]): SchemaChange[] {
   const earlier = placedById(placedFields(before))
   const later = placedById(placedFields(after))
   const changes: SchemaChange[] = []
   for (const [fieldId, now] of later) {
      const was = earlier.get(fieldId)
      if (was === undefined) {
         changes.push({ fieldId, kind: 'added', after: now })
         continue
      }
      const record = (kind: SchemaChangeKind): void => { changes.push({ fieldId, kind, before: was, after: now }) }
      if (was.field.key !== now.field.key) record('renamed')
      if (!isSamePlace(was, now)) record('moved')
      if (!isSameType(was.field, now.field)) record('retyped')
      if (!areSameSettings(settingsOf(was.field, now.field), settingsOf(now.field))) record('settings')
   }
   for (const [fieldId, was] of earlier) {
      if (!later.has(fieldId)) changes.push({ fieldId, kind: 'removed', before: was })
   }
   return KIND_ORDER.flatMap(kind => changes.filter(change => change.kind === kind))
}
