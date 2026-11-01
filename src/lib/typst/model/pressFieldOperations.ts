/*
 * Pure operations on the Press fields. Each returns the next document and the nodes whose content changed,
 * or the input itself when nothing changes or the edit would break a rule (a taken key, a format the type
 * cannot print). A rename rewrites the path in every chip, rule and row binding and the key in every sample, in
 * one step, and the field's remembered table layout follows; a delete removes the field's chips, repeats and table
 * layout in one step and leaves the sample data alone, since it is the developer's; a change of shape takes its
 * cascade with it (pressFieldRetype.ts). A rule reading a deleted or retyped field keeps its comparison, flagged
 * incomplete on read, which then reads as missing data.
 * A path given in its long form through a recursive field is read in its canonical form; a field may only be added
 * carrying a recursive flag where the flag may stand, and a delete counts the recursive flags it takes with it.
 */

// -- Utils Imports --
import { canonicalPath, childPath, fieldAt, isDataKey, isPathAtOrUnder, lastKey, parentOf, replacePathPrefix } from './dataPath'
import { readJsonObject, renameJsonKeys } from './jsonText'
import { mapDocumentPaths, pathUsages, withStoppedNesting } from './pressCascade'
import { clearMisplacedRecursion, isFieldShapeValid, recursivePaths, replaceSiblings, siblingsAt, updateFieldAt } from './pressFields'
import { applyRetype, fieldShape, patchedField } from './pressFieldRetype'
import { inferFields, mergeFields } from './pressInference'
import { pressOf, unchanged, withPress } from './pressLayer'
import { sampleSegments } from './sampleReshape'
import { tablesAfterRemoval, tablesAfterRename, withTables } from './sampleTables'

// -- Type Imports --
import type { JsonObject } from './jsonText'
import type { FieldUsage } from './pressCascade'
import type { FieldPropertiesPatch } from './pressFieldRetype'
import type { FieldMerge, InferredFields } from './pressInference'
import type { DataField, DataPath, DataSample, OperationResult, SampleId, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export type { FieldPropertiesPatch } from './pressFieldRetype'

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
   if (fields === null || clearMisplacedRecursion(fields).cleared.length > 0) return unchanged(document)
   return { document: withPress(document, { ...press, fields }), touched: [] }
}

/** Sets field properties. A type change within one shape (one value, a list of values, an object, a list of
 *  objects) drops what the new type cannot print, and rules comparing the old type are flagged incomplete; a
 *  change of shape is applied with its cascade (retypeConsequences names it). An array made from another type
 *  holds objects unless the patch names its item type. Undo: coalesces per field and property, or structural
 *  for a change of shape and for setting or clearing the recursive flag ("Same as the enclosing array"), which is
 *  refused where the flag may not stand. */
export function updateField(document: TypstDocument, given: DataPath, patch: FieldPropertiesPatch): OperationResult {
   const press = pressOf(document)
   const path = canonicalPath(press.fields, given)
   const current = fieldAt(press.fields, path)
   if (current === null) return unchanged(document)
   const next = patchedField(current, patch)
   if (sameField(current, next) || !isFieldShapeValid(next)) return unchanged(document)
   const fields = updateFieldAt(press.fields, path, () => next)
   if (fields === null) return unchanged(document)
   // The flag only stands where recursion can: an array of objects inside the items of an array of objects.
   if (next.recursive === true && current.recursive !== true && clearMisplacedRecursion(fields).cleared.length > 0) return unchanged(document)
   if (fieldShape(next) !== fieldShape(current) || (next.recursive === true) !== (current.recursive === true)) return applyRetype(document, path, next)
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
   const parentKeys = sampleSegments(press.fields, path)
   const conflict = press.samples.some(sample => renameJsonKeys(sample.json, parentKeys, field.key, key).status === 'conflict')
   return conflict ? 'sampleConflict' : null
}

/** Gives a field a new key: its path changes in every chip, condition and row binding, and the key is
 *  renamed in every sample (only the key's bytes change), at every depth of a tree. Refused for a problem renameFieldProblem names.
 *  Undo: structural. */
export function renameField(document: TypstDocument, given: DataPath, key: string): OperationResult {
   const press = pressOf(document)
   const path = canonicalPath(press.fields, given)
   const field = fieldAt(press.fields, path)
   if (field === null || key === field.key || renameFieldProblem(document, path, key) !== null) return unchanged(document)
   const parent = parentOf(path)
   const newPath = childPath(parent?.path ?? null, parent?.isArray ?? false, key)
   const parentKeys = sampleSegments(press.fields, path)
   const samples = press.samples.map((sample): DataSample => {
      const outcome = renameJsonKeys(sample.json, parentKeys, field.key, key)
      return outcome.status === 'renamed' && outcome.count > 0 ? { ...sample, json: outcome.text } : sample
   })
   const fields = updateFieldAt(press.fields, path, current => ({ ...current, key }))
   if (fields === null) return unchanged(document)
   const renamed = mapDocumentPaths(document, candidate => replacePathPrefix(candidate, path, newPath))
   const sampleTables = tablesAfterRename(press.sampleTables, path, newPath, field.key, key)
   return { document: withPress(renamed.document, withTables({ ...press, fields, samples }, sampleTables)), touched: renamed.touched }
}

/** Deletes a field with the fields under it, every chip reading it or under it, and every repeat over it
 *  (fieldUsages counts them first, rules included). Rules reading it stay, flagged incomplete. The samples
 *  keep their data. The recursive fields under it go with it, counted, and so do the trees nesting through it. Undo:
 *  structural. */
export function removeField(document: TypstDocument, given: DataPath): OperationResult {
   const press = pressOf(document)
   const path = canonicalPath(press.fields, given)
   const fields = updateFieldAt(press.fields, path, () => null)
   if (fields === null) return unchanged(document)
   const cleared = mapDocumentPaths(document, candidate => isPathAtOrUnder(candidate, path) ? null : candidate)
   const sampleTables = tablesAfterRemoval(press.sampleTables, path, lastKey(path))
   const result: OperationResult = { document: withPress(cleared.document, withTables({ ...press, fields }, sampleTables)), touched: cleared.touched }
   const flagged = recursivePaths(press.fields).filter(flaggedPath => flaggedPath !== path && isPathAtOrUnder(flaggedPath, path)).length
   if (flagged > 0) result.clearedRecursive = flagged
   return withStoppedNesting(document, result)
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
