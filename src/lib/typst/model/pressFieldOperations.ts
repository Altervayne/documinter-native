/*
 * Pure operations on the Press fields. Each returns the next document and the nodes whose content changed,
 * or the input itself when nothing changes or the edit would break a rule (a taken key, a format the type
 * cannot print, an object turned into a value while something reads under it). A rename rewrites the path in
 * every chip, rule and row binding and the key in every sample, in one step; a delete removes the field's
 * chips and repeats in one step and leaves the sample data alone, since it is the developer's. A rule reading a
 * deleted or retyped field keeps its comparison, flagged incomplete on read, which then reads as missing data.
 */

// -- Utils Imports --
import { childPath, fieldAt, isDataKey, isPathAtOrUnder, lastKey, parentOf, parseDataPath, replacePathPrefix } from './dataPath'
import { readJsonObject, renameJsonKeys } from './jsonText'
import { mapDocumentPaths, pathUsages } from './pressCascade'
import { formatsForField, holdsFields, isContainerType, isFieldShapeValid, printedType, replaceSiblings, siblingsAt, updateFieldAt } from './pressFields'
import { inferFields, mergeFields } from './pressInference'
import { pressOf, unchanged, withPress } from './pressLayer'

// -- Type Imports --
import type { JsonObject } from './jsonText'
import type { FieldUsage } from './pressCascade'
import type { FieldMerge, InferredFields } from './pressInference'
import type { DataField, DataPath, DataSample, OperationResult, SampleId, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** The field properties a patch may set; a key given as undefined clears that property. */
export type FieldPropertiesPatch = Partial<Pick<DataField, 'type' | 'itemType' | 'label' | 'format' | 'required' | 'digits' | 'currency' | 'note'>>

export type RenameFieldProblem = 'missingField' | 'invalidKey' | 'takenKey' | 'sampleConflict'

// ###########
// # HELPERS #
// ###########

function parentPathOf(path: DataPath): DataPath | null {
   return parentOf(path)?.path ?? null
}

/** Every place the field or anything under it is written in the tree. */
export function fieldUsages(document: TypstDocument, path: DataPath): FieldUsage[] {
   return pathUsages(document, candidate => isPathAtOrUnder(candidate, path))
}

type OptionalFieldKey = 'label' | 'format' | 'required' | 'digits' | 'currency' | 'note'

function withProperty<Key extends OptionalFieldKey>(field: DataField, key: Key, value: DataField[Key] | undefined): DataField {
   const next = { ...field }
   if (value === undefined || value === '') delete next[key]
   else next[key] = value
   return next
}

function sameField(first: DataField, second: DataField): boolean {
   const keys = new Set([...Object.keys(first), ...Object.keys(second)]) as Set<keyof DataField>
   return [...keys].every(key => Object.is(first[key], second[key]))
}

// ##########
// # FIELDS #
// ##########

/** Declares a field under an object or an array (`parentPath`), or at the root (null), at `index` among its
 *  siblings. It needs no sample to exist. Undo: structural. */
export function addField(document: TypstDocument, parentPath: DataPath | null, index: number, field: DataField): OperationResult {
   const press = pressOf(document)
   const siblings = siblingsAt(press.fields, parentPath)
   if (siblings === null || !isFieldShapeValid(field)) return unchanged(document)
   if (!Number.isInteger(index) || index < 0 || index > siblings.length) return unchanged(document)
   if (siblings.some(sibling => sibling.key === field.key)) return unchanged(document)
   const fields = replaceSiblings(press.fields, parentPath, [...siblings.slice(0, index), field, ...siblings.slice(index)])
   if (fields === null) return unchanged(document)
   return { document: withPress(document, { ...press, fields }), touched: [] }
}

/** Sets field properties. A value type may change to another freely, and so may the item type of an array of
 *  plain values (a format it cannot print, and decimals or a currency that no longer apply, are dropped; rules
 *  comparing the old type are flagged incomplete); a change to or from an object, an array or an array of
 *  objects is refused while the field has child fields or anything reads it. An array made from another type
 *  holds objects unless the patch names its item type. Undo: coalesces per field and property. */
export function updateField(document: TypstDocument, path: DataPath, patch: FieldPropertiesPatch): OperationResult {
   const press = pressOf(document)
   const current = fieldAt(press.fields, path)
   if (current === null) return unchanged(document)
   let next = current
   const type = patch.type ?? current.type
   const itemType = type !== 'array' ? undefined : patch.itemType ?? current.itemType ?? 'object'
   if (type !== current.type || itemType !== current.itemType) {
      const shape = { type, itemType }
      const reshaped = isContainerType(type) !== isContainerType(current.type) || holdsFields(shape) !== holdsFields(current) || (type !== current.type && isContainerType(type))
      if (reshaped && ((current.fields?.length ?? 0) > 0 || fieldUsages(document, path).length > 0)) return unchanged(document)
      next = { ...next, type }
      if (itemType === undefined) delete next.itemType
      else next.itemType = itemType
      if (holdsFields(shape)) next.fields = holdsFields(current) ? current.fields ?? [] : []
      else delete next.fields
   }
   for (const key of ['label', 'format', 'required', 'digits', 'currency', 'note'] as const) {
      if (key in patch) next = withProperty(next, key, patch[key])
   }
   if (printedType(next) !== printedType(current)) {
      if (next.format !== undefined && !formatsForField(next).includes(next.format)) delete next.format
      if (printedType(next) !== 'number') delete next.digits
   }
   if (next.format !== 'money') delete next.currency
   if (sameField(current, next) || !isFieldShapeValid(next)) return unchanged(document)
   const fields = updateFieldAt(press.fields, path, () => next)
   if (fields === null) return unchanged(document)
   return { document: withPress(document, { ...press, fields }), touched: [] }
}

/** Why a field cannot take a new key, or null when it can. */
export function renameFieldProblem(document: TypstDocument, path: DataPath, key: string): RenameFieldProblem | null {
   const press = pressOf(document)
   const field = fieldAt(press.fields, path)
   if (field === null) return 'missingField'
   if (!isDataKey(key)) return 'invalidKey'
   if (key === field.key) return null
   const siblings = siblingsAt(press.fields, parentPathOf(path)) ?? []
   if (siblings.some(sibling => sibling.key === key)) return 'takenKey'
   const parentKeys = (parseDataPath(path) ?? []).slice(0, -1)
   const conflict = press.samples.some(sample => renameJsonKeys(sample.json, parentKeys, field.key, key).status === 'conflict')
   return conflict ? 'sampleConflict' : null
}

/** Gives a field a new key: its path changes in every chip, condition and row binding, and the key is
 *  renamed in every sample (only the key's bytes change). Refused for a problem renameFieldProblem names.
 *  Undo: structural. */
export function renameField(document: TypstDocument, path: DataPath, key: string): OperationResult {
   const press = pressOf(document)
   const field = fieldAt(press.fields, path)
   if (field === null || key === field.key || renameFieldProblem(document, path, key) !== null) return unchanged(document)
   const parent = parentOf(path)
   const newPath = childPath(parent?.path ?? null, parent?.isArray ?? false, key)
   const parentKeys = (parseDataPath(path) ?? []).slice(0, -1)
   const samples = press.samples.map((sample): DataSample => {
      const outcome = renameJsonKeys(sample.json, parentKeys, field.key, key)
      return outcome.status === 'renamed' && outcome.count > 0 ? { ...sample, json: outcome.text } : sample
   })
   const fields = updateFieldAt(press.fields, path, current => ({ ...current, key }))
   if (fields === null) return unchanged(document)
   const renamed = mapDocumentPaths(document, candidate => replacePathPrefix(candidate, path, newPath))
   return { document: withPress(renamed.document, { ...press, fields, samples }), touched: renamed.touched }
}

/** Moves a field to `index` among its siblings. Undo: structural. */
export function moveField(document: TypstDocument, path: DataPath, index: number): OperationResult {
   const press = pressOf(document)
   const parentPath = parentPathOf(path)
   const siblings = siblingsAt(press.fields, parentPath)
   if (siblings === null) return unchanged(document)
   const from = siblings.findIndex(sibling => sibling.key === lastKey(path))
   if (from === -1 || !Number.isInteger(index) || index < 0 || index >= siblings.length || index === from) return unchanged(document)
   const reordered = siblings.slice()
   const [moved] = reordered.splice(from, 1)
   reordered.splice(index, 0, moved)
   const fields = replaceSiblings(press.fields, parentPath, reordered)
   if (fields === null) return unchanged(document)
   return { document: withPress(document, { ...press, fields }), touched: [] }
}

/** Deletes a field with the fields under it, every chip reading it or under it, and every repeat over it
 *  (fieldUsages counts them first, rules included). Rules reading it stay, flagged incomplete. The samples
 *  keep their data. Undo: structural. */
export function removeField(document: TypstDocument, path: DataPath): OperationResult {
   const press = pressOf(document)
   const fields = updateFieldAt(press.fields, path, () => null)
   if (fields === null) return unchanged(document)
   const cleared = mapDocumentPaths(document, candidate => isPathAtOrUnder(candidate, path) ? null : candidate)
   return { document: withPress(cleared.document, { ...press, fields }), touched: cleared.touched }
}

// #############
// # INFERENCE #
// #############

function chosenSampleObjects(document: TypstDocument, sampleIds: readonly SampleId[] | undefined): JsonObject[] {
   return pressOf(document).samples
      .filter(sample => sampleIds === undefined || sampleIds.includes(sample.id))
      .map(sample => readJsonObject(sample.json)?.value)
      .filter((value): value is JsonObject => value !== undefined)
}

/** What reading the fields from the samples would add, and what it would skip or leave in conflict. */
export function planInferredFields(document: TypstDocument, sampleIds?: readonly SampleId[]): { inferred: InferredFields; merge: FieldMerge } {
   const inferred = inferFields(chosenSampleObjects(document, sampleIds))
   return { inferred, merge: mergeFields(pressOf(document).fields, inferred.fields) }
}

/** Adds the fields the samples hold that the document does not declare yet (all samples, or the listed
 *  ones). Existing fields are kept as the typographer left them. Undo: structural. */
export function addInferredFields(document: TypstDocument, sampleIds?: readonly SampleId[]): OperationResult {
   const press = pressOf(document)
   const { merge } = planInferredFields(document, sampleIds)
   if (merge.fields === press.fields) return unchanged(document)
   return { document: withPress(document, { ...press, fields: merge.fields }), touched: [] }
}
