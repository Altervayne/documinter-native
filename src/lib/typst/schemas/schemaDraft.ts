/*
 * The draft of a schema as its editor changes it. The fields and the samples sit in a document with no text, so the
 * document's own operations rename, move and retype them, samples included, with every refusal they know. Fields are
 * named by their schema ids here: a path changes under the writer's hands. A refused edit returns the draft itself.
 */

// -- Utils Imports --
import { walkFields } from '../model/dataPath'
import { readJsonObject } from '../model/jsonText'
import { resolveFields } from '../model/pressData'
import { planFieldMove, reparentField } from '../model/pressFieldMoves'
import { addField, addInferredFields, removeField, renameField, renameFieldProblem, updateField } from '../model/pressFieldOperations'
import { uniqueFieldKey } from '../model/pressFieldSeeding'
import { holdsFields, siblingsAt } from '../model/pressFields'
import { pressOf, withPress } from '../model/pressLayer'
import { addSample } from '../model/pressSampleOperations'
import { placedById, placedFields } from './compareSchemas'
import { schemaIdsOf } from './fieldIds'
import { linePatch, newLineSettings } from './writtenNotation'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { ResolvedField } from '../model/pressData'
import type { FieldMovePlan } from '../model/pressFieldMoves'
import type { RenameFieldProblem } from '../model/pressFieldOperations'
import type { FieldPropertiesPatch } from '../model/pressFieldRetype'
import type { DataField, DataPath, DataSample, TypstDocument } from '../model/types'
import type { MapPoint } from './mapLayout'
import type { LineSettings } from './writtenNotation'

// #########
// # TYPES #
// #########

/** What one step of undo restores. */
export interface SchemaDraft {
   document: TypstDocument
   cards:    Record<string, MapPoint>
   /** The cards moved by hand. */
   placed:   string[]
}

/** A field with all a view needs to know of its place. */
export interface DraftRow {
   id:         string
   field:      DataField
   path:       DataPath
   parentId:   string | null
   depth:      number
   index:      number
   /** As the samples settle it while the writer has not said. */
   isRequired: boolean
   /** The name of the list directly around it. */
   listAround: string | null
}

/** A field of the saved version the draft no longer has, and where it would go back. */
export interface RemovedRow {
   field:    DataField
   parentId: string | null
   index:    number
}

export type DraftEdit = (draft: SchemaDraft) => SchemaDraft

// ##########
// # RECORD #
// ##########

export function draftFieldsOf(draft: SchemaDraft): DataField[] {
   return pressOf(draft.document).fields
}

export function draftOf(record: SchemaRecord): SchemaDraft {
   const empty: TypstDocument = { styles: { base: 'plain' }, masters: [], flow: [], assets: record.assets ?? {} }
   const press = {
      fields: record.draft, samples: record.samples,
      ...(record.activeSample === undefined ? {} : { activeSample: record.activeSample }),
      ...(record.images === undefined ? {} : { images: record.images }),
   }
   return { document: withPress(empty, press), cards: record.cards, placed: record.placed }
}

/** The record holding this draft. Only the bytes its sample images name are kept. */
export function recordWithDraft(record: SchemaRecord, draft: SchemaDraft): SchemaRecord {
   const press = pressOf(draft.document)
   const { activeSample: _sample, images: _images, assets: _assets, ...rest } = record
   const images = press.images ?? []
   const assets = Object.fromEntries(Object.entries(draft.document.assets).filter(([key]) => images.some(image => image.asset === key)))
   return {
      ...rest,
      draft: press.fields, samples: press.samples, cards: draft.cards, placed: draft.placed,
      ...(press.activeSample === undefined ? {} : { activeSample: press.activeSample }),
      ...(images.length === 0 ? {} : { images }),
      ...(Object.keys(assets).length === 0 ? {} : { assets }),
   }
}

/** The fields with an id minted for each one that has none: fields read from a sample. The list itself when all do. */
export function withFieldIds(fields: DataField[], newId: () => string): DataField[] {
   const next = fields.map(field => {
      const children = field.fields === undefined ? undefined : withFieldIds(field.fields, newId)
      if (field.schemaFieldId !== undefined && children === field.fields) return field
      return { ...field, schemaFieldId: field.schemaFieldId ?? newId(), ...(children === undefined ? {} : { fields: children }) }
   })
   return next.every((field, index) => field === fields[index]) ? fields : next
}

export function withIdentifiedFields(draft: SchemaDraft, newId: () => string): SchemaDraft {
   return withDraftFields(draft, withFieldIds(draftFieldsOf(draft), newId))
}

export function withDraftFields(draft: SchemaDraft, fields: DataField[]): SchemaDraft {
   const press = pressOf(draft.document)
   return fields === press.fields ? draft : withDocument(draft, withPress(draft.document, { ...press, fields }))
}

export function withDocument(draft: SchemaDraft, document: TypstDocument): SchemaDraft {
   return document === draft.document ? draft : { ...draft, document }
}

// #########
// # READS #
// #########

/** Every field in reading order. */
export function draftRows(draft: SchemaDraft): DraftRow[] {
   const rows: DraftRow[] = []
   function visit(level: readonly ResolvedField[], parent: DraftRow | null): void {
      level.forEach(({ field, path, required, fields }, index) => {
         const listAround = parent === null ? null : parent.field.type === 'array' ? parent.field.key : parent.listAround
         const row = { id: field.schemaFieldId ?? path, field, path, parentId: parent?.id ?? null, depth: parent === null ? 0 : parent.depth + 1, index, isRequired: required, listAround }
         rows.push(row)
         visit(fields ?? [], row)
      })
   }
   visit(resolveFields(pressOf(draft.document)), null)
   return rows
}

export function pathOfField(fields: readonly DataField[], id: string): DataPath | null {
   let found: DataPath | null = null
   walkFields(fields, (field, path) => {
      if (field.schemaFieldId === id) found = path
   })
   return found
}

/** The names a field called anything at `parentId` would clash with, its own left out. */
export function takenNames(fields: readonly DataField[], parentId: string | null, ownId: string): Set<string> {
   const siblings = parentId === null ? fields : siblingsAt(fields, pathOfField(fields, parentId)) ?? []
   return new Set(siblings.filter(sibling => sibling.schemaFieldId !== ownId).map(sibling => sibling.key))
}

/** The fields of the saved version that are gone while the field they sat in still holds fields, each after the
 *  nearest of its old neighbours that is still there. */
export function removedRows(published: readonly DataField[], fields: readonly DataField[]): RemovedRow[] {
   const kept = placedById(placedFields(fields))
   const removed: RemovedRow[] = []
   function visit(level: readonly DataField[], parentId: string | null): void {
      const parent = parentId === null ? null : kept.get(parentId)?.field
      const siblings = parentId === null ? fields : parent !== undefined && parent !== null && holdsFields(parent) && parent.recursive !== true ? parent.fields ?? [] : null
      let index = 0
      for (const field of level) {
         const id = field.schemaFieldId
         if (id === undefined) continue
         const at = siblings?.findIndex(sibling => sibling.schemaFieldId === id) ?? -1
         if (at !== -1) index = at + 1
         else if (siblings !== null && !kept.has(id)) removed.push({ field, parentId, index })
         visit(field.fields ?? [], id)
      }
   }
   visit(published, null)
   return removed
}

// ##########
// # FIELDS #
// ##########

/** Whether the line's mark for an optional field is written: only where it says something else than the samples do. */
function withPresence(document: TypstDocument, path: DataPath, isOptional: boolean): TypstDocument {
   const find = (level: readonly ResolvedField[]): ResolvedField | null => {
      for (const resolved of level) {
         const found = resolved.path === path ? resolved : find(resolved.fields ?? [])
         if (found !== null) return found
      }
      return null
   }
   const isRequired = find(resolveFields(pressOf(document)))?.required ?? true
   return isRequired === !isOptional ? document : updateField(document, path, { required: !isOptional }).document
}

/** An edited line written into its field: what differs between the two readings, and nothing else. Null when a sample
 *  already holds something under the new name. */
export function applyLine(draft: SchemaDraft, id: string, before: LineSettings, after: LineSettings, isNew = false): SchemaDraft | null {
   const path = pathOfField(draftFieldsOf(draft), id)
   if (path === null) return draft
   let document = updateField(draft.document, path, linePatch(before, after)).document
   if (renameFieldProblem(document, path, after.name) === 'sampleConflict') return null
   document = renameField(document, path, after.name).document
   const newPath = pathOfField(pressOf(document).fields, id) ?? path
   if (isNew || before.isOptional !== after.isOptional) document = withPresence(document, newPath, after.isOptional)
   return withDocument(draft, document)
}

/** A line written where there was none. The id is the caller's, so the line keeps it while it is still being typed. */
export function addLine(draft: SchemaDraft, parentId: string | null, index: number, id: string, settings: LineSettings): SchemaDraft {
   const fields = draftFieldsOf(draft)
   const parentPath = parentId === null ? null : pathOfField(fields, parentId)
   if (parentId !== null && parentPath === null) return draft
   const added = withDocument(draft, addField(draft.document, parentPath, index, { key: settings.name, type: 'string', schemaFieldId: id }).document)
   return added === draft ? draft : applyLine(added, id, newLineSettings(settings.name), settings, true) ?? draft
}

/** A field at the end of the root or of another one, its presence left to the samples. */
export function appendRow(draft: SchemaDraft, parentId: string | null, field: DataField): SchemaDraft {
   const fields = draftFieldsOf(draft)
   const parentPath = parentId === null ? null : pathOfField(fields, parentId)
   if (parentId !== null && parentPath === null) return draft
   return withDocument(draft, addField(draft.document, parentPath, siblingsAt(fields, parentPath)?.length ?? 0, field).document)
}

/** A field of text at the end of the root or of another one. */
export function addPlainRow(draft: SchemaDraft, id: string, key: string, parentId: string | null = null): SchemaDraft {
   return appendRow(draft, parentId, { key, type: 'string', schemaFieldId: id })
}

export function patchRow(draft: SchemaDraft, id: string, patch: FieldPropertiesPatch): SchemaDraft {
   const path = pathOfField(draftFieldsOf(draft), id)
   return path === null ? draft : withDocument(draft, updateField(draft.document, path, patch).document)
}

/** Why a field cannot take a name, or null when it can. */
export function rowNameProblem(draft: SchemaDraft, id: string, name: string): RenameFieldProblem | null {
   const path = pathOfField(draftFieldsOf(draft), id)
   return path === null ? 'missingField' : renameFieldProblem(draft.document, path, name)
}

export function renameRow(draft: SchemaDraft, id: string, name: string): SchemaDraft {
   const path = pathOfField(draftFieldsOf(draft), id)
   return path === null ? draft : withDocument(draft, renameField(draft.document, path, name).document)
}

export function removeRow(draft: SchemaDraft, id: string): SchemaDraft {
   const path = pathOfField(draftFieldsOf(draft), id)
   return path === null ? draft : withDocument(draft, removeField(draft.document, path).document)
}

/** The move of a field into another one, or to the root, with why it may not. */
export function planRowMove(draft: SchemaDraft, id: string, parentId: string | null, index: number): FieldMovePlan | null {
   const fields = draftFieldsOf(draft)
   const path = pathOfField(fields, id)
   const parentPath = parentId === null ? null : pathOfField(fields, parentId)
   if (path === null || (parentId !== null && parentPath === null)) return null
   return planFieldMove(draft.document, path, parentPath, index)
}

export function moveRow(draft: SchemaDraft, id: string, parentId: string | null, index: number): SchemaDraft {
   const plan = planRowMove(draft, id, parentId, index)
   return plan === null ? draft : withDocument(draft, reparentField(draft.document, plan.path, plan.parentPath, index).document)
}

/** A removed field back where it was, with its own fields that are not elsewhere by now. A name taken meanwhile gets a
 *  number. */
export function putBack(draft: SchemaDraft, id: string, published: readonly DataField[]): SchemaDraft {
   const fields = draftFieldsOf(draft)
   const row = removedRows(published, fields).find(removed => removed.field.schemaFieldId === id)
   if (row === undefined) return draft
   const present = schemaIdsOf(fields)
   const withoutPresent = (level: readonly DataField[]): DataField[] => level
      .filter(field => field.schemaFieldId === undefined || !present.has(field.schemaFieldId))
      .map(field => (field.fields === undefined ? field : { ...field, fields: withoutPresent(field.fields) }))
   const parentPath = row.parentId === null ? null : pathOfField(fields, row.parentId)
   const siblings = siblingsAt(fields, parentPath) ?? []
   const [field] = withoutPresent([row.field])
   const named = { ...field, key: uniqueFieldKey(siblings, field.key) }
   const put = withDocument(draft, addField(draft.document, parentPath, row.index, named).document)
   if (put !== draft || named.recursive !== true) return put
   // The list it repeated is no longer around it: it comes back as a list of its own.
   const { recursive: _repeats, ...own } = named
   return withDocument(draft, addField(draft.document, parentPath, row.index, { ...own, fields: [] }).document)
}

// ###########
// # SAMPLES #
// ###########

/** The sample added with the fields it holds that the schema lacks. The draft itself when it is no JSON object. */
export function withSampleFields(draft: SchemaDraft, sample: DataSample, newId: () => string): SchemaDraft {
   if (readJsonObject(sample.json) === null) return draft
   const added = addSample(draft.document, sample).document
   return withIdentifiedFields(withDocument(draft, addInferredFields(added, [sample.id]).document), newId)
}
