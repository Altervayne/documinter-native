/*
 * What the picker says: the kinds of a merge, the fate of a field, and what its button does; and the id its rows go by.
 */

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { arrayAncestors, lastKey } from '../../lib/typst/model/dataPath'
import { imageValueLabel, isImageDataUri } from '../../lib/typst/model/dataValues'
import { holdsFields } from '../../lib/typst/model/pressFields'
import { displayValueAt } from '../../lib/typst/press/sampleValues'
import { fieldTypeLabel, formatLabel } from '../SchemaEditor/fieldWords'

// -- Type Imports --
import type { Lang, T } from '../../lib/i18n'
import type { DataField, PressLayer } from '../../lib/typst/model/types'
import type { FieldMatchKind } from '../../lib/typst/schemas/matchFields'
import type { PreviewRow, SchemaPreview } from '../../lib/typst/schemas/previewSchema'
import type { PickerChoice } from '../../lib/typst/schemas/pickerChoices'

// #########
// # KINDS #
// #########

/** In the order of the counts over the map. */
export const MERGE_KINDS: readonly FieldMatchKind[] = ['added', 'same', 'kept', 'own', 'leftOut']
/** In the order of the list: what changes first. */
export const LISTED_KINDS: readonly FieldMatchKind[] = ['added', 'kept', 'leftOut', 'own', 'same']

export function kindCountLabel(kind: FieldMatchKind, count: number, t: T): string {
   switch (kind) {
      case 'added':   return fillCounted(count, t.schemaPickAddedOne, t.schemaPickAdded)
      case 'same':    return fillCounted(count, t.schemaPickSameOne, t.schemaPickSame)
      case 'kept':    return fillCounted(count, t.schemaPickKeptOne, t.schemaPickKept)
      case 'own':     return fillCounted(count, t.schemaPickOwnOne, t.schemaPickOwn)
      case 'leftOut': return fillCounted(count, t.schemaPickLeftOutOne, t.schemaPickLeftOut)
   }
}

export function kindTitle(kind: FieldMatchKind, t: T): string {
   switch (kind) {
      case 'added':   return t.schemaPickListAdded
      case 'same':    return t.schemaPickListSame
      case 'kept':    return t.schemaPickListKept
      case 'own':     return t.schemaPickListOwn
      case 'leftOut': return t.schemaPickListLeftOut
   }
}

// ##########
// # FIELDS #
// ##########

/** The type alone, without its format. */
function typeName({ type, itemType }: DataField, t: T): string {
   return fieldTypeLabel({ type, itemType }, t)
}

/** The words that find a field by its type. A list answers to both names it goes by. */
export function typeWordsOf(field: DataField, t: T): string[] {
   const { type, format } = field
   return [
      type, fieldTypeLabel({ type }, t),
      ...(type === 'array' ? ['list', 'liste'] : []),
      ...(format === undefined || format === 'text' || format === 'number' ? [] : [format, formatLabel(format, t)]),
   ]
}

/** What a row of the map says at its right: the value the document prints, or the type of a field it does not have. */
export function rowValue({ kind, field, theirs, path }: PreviewRow, press: PressLayer | null, lang: Lang, t: T): string {
   if (kind === 'kept' && theirs !== undefined) return fillShown(t.schemaPickNotType, { mine: typeName(field, t), theirs: typeName(theirs, t) })
   if (field.recursive === true) return fillShown(t.schemaMapSameAs, { name: lastKey(arrayAncestors(path).at(-1) ?? path) })
   if (holdsFields(field)) return ''
   if (press === null || (kind !== 'same' && kind !== 'own')) return fieldTypeLabel(field, t)
   const value = displayValueAt(press, lang, path)
   return field.type === 'image' && isImageDataUri(value) ? imageValueLabel(value) : value
}

export function listDetail({ kind, field, theirs }: PreviewRow, t: T): string {
   if (kind !== 'kept' || theirs === undefined) return fieldTypeLabel(field, t)
   return fillShown(t.schemaPickListTypes, { mine: typeName(field, t), theirs: typeName(theirs, t) })
}

/** What happens to a field, as a sentence with a `{path}` place. */
export function fateText(row: PreviewRow, { rows, leftOutIds }: SchemaPreview, schemaName: string, t: T): string {
   const { kind, field, theirs, path } = row
   const type = fieldTypeLabel(field, t)
   switch (kind) {
      case 'added': {
         const inside = rows.filter(other => other.path !== path && (other.path.startsWith(`${path}.`) || other.path.startsWith(`${path}[].`))).length
         return inside === 0 ? fillShown(t.schemaPickFateAdded, { type }) : fillCounted(inside, t.schemaPickFateAddedWithOne, t.schemaPickFateAddedWith)
      }
      case 'same': return t.schemaPickFateSame
      case 'own':  return fillShown(t.schemaPickFateOwn, { name: schemaName })
      case 'leftOut': {
         let above = rows.find(other => other.id === row.parentId)
         while (above?.kind === 'leftOut') above = rows.find(other => other.id === above?.parentId)
         return above !== undefined && leftOutIds.has(above.id) ? t.schemaPickFateLeftOut : t.schemaPickFateLeftOutType
      }
      case 'kept': return fillShown(t.schemaPickFateKept, { mine: typeName(field, t), theirs: theirs === undefined ? '' : typeName(theirs, t), name: schemaName })
      case null:   return field.note === undefined || field.note === '' ? fillShown(t.schemaPickFatePlain, { type }) : fillShown(t.schemaPickFateNote, { type, note: field.note })
   }
}

// ##############
// # THE BUTTON #
// ##############

export function versionFacts({ schema, fieldCount }: Pick<PickerChoice, 'schema' | 'fieldCount'>, t: T): string {
   return `${fillShown(t.schemaVersionOf, { version: schema.version })}, ${fillCounted(fieldCount, t.schemaFieldCountOne, t.schemaFieldCount)}`
}

export interface PickerVerb {
   label:      string
   /** What the document will be after it. */
   sentence:   string
   isDisabled: boolean
}

/** What the button does with the schema shown. `followed` is the schema the document follows now, if any. */
export function pickerVerb(choice: PickerChoice | undefined, isNew: boolean, followed: { id: string; name: string } | undefined, t: T): PickerVerb {
   if (choice === undefined) return { label: isNew ? t.schemaPickUseNone : t.schemaPickAddNone, sentence: '', isDisabled: true }
   const { schema: { id, name, version }, fieldCount, matches } = choice
   if (isNew) {
      const fields = fillCounted(fieldCount, t.schemaFieldCountOne, t.schemaFieldCount)
      return { label: fillShown(t.schemaPickUse, { name }), sentence: fillShown(t.schemaPickWillStart, { fields, name }), isDisabled: false }
   }
   if (id === followed?.id) return { label: t.schemaPickAlready, sentence: '', isDisabled: true }
   const count = matches === null ? fieldCount : matches.rows.filter(({ kind }) => kind === 'added').length
   const [one, many] = followed === undefined ? [t.schemaPickAddOne, t.schemaPickAdd] : [t.schemaPickAddSwitchOne, t.schemaPickAddSwitch]
   return {
      label:      count === 0 ? fillShown(t.schemaPickFollow, { name }) : fillCounted(count, one, many),
      sentence:   followed === undefined ? fillShown(t.schemaPickWillFollow, { name, version }) : fillShown(t.schemaPickWillSwitch, { name, version, old: followed.name }),
      isDisabled: false,
   }
}

/** The element id of a row, for the map that points at it. */
export function lookId(id: string): string {
   return `schema-look-${id}`
}
