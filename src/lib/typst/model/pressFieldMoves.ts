/*
 * Moving a field in the tree: to another place among its siblings, or into another object or array of objects,
 * or out to the root. A move to another parent changes the field's path, so it works like a rename: every chip,
 * condition, row binding and repeat reading the field or anything under it is rewritten, and its value moves in
 * every sample, in one step. Crossing into or out of an array's items turns one value into one per item: it is
 * refused while anything reads the field, and allowed otherwise, each item then taking the value (into) or each
 * sample keeping the first item's value (out). A move is planned before it runs, so a drag can say at every
 * pointer move where the field would land and why it cannot. A recursive field holds no fields, so nothing lands in
 * it; moved out of every array of objects it loses its flag, and so does one under a moved field, counted.
 */

// -- Utils Imports --
import { arrayAncestors, canonicalPath, childPath, fieldAt, isPathAtOrUnder, lastKey, parentOf, parseDataPath, replacePathPrefix } from './dataPath'
import { mapDocumentPaths, pathUsages, withStoppedNesting } from './pressCascade'
import { clearMisplacedRecursion, holdsFields, replaceSiblings, siblingsAt, updateFieldAt } from './pressFields'
import { pressOf, unchanged, withPress } from './pressLayer'
import { moveSampleValue, sampleHoldsKey } from './sampleReshape'

// -- Type Imports --
import type { FieldUsage } from './pressCascade'
import type { DataPath, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Crossing an array's item scope: into its items, or out of them. */
export type ItemScopeCrossing = 'into' | 'out'

/** Why a field cannot go where it is dropped, in the order a writer wants to hear it. */
export type MoveFieldProblem =
   | { kind: 'missingField' }
   /** The target is not the root, an object or an array of objects, or the index is out of range. */
   | { kind: 'invalidTarget' }
   /** An object into itself or into one of its own fields. */
   | { kind: 'self' }
   | { kind: 'takenKey' }
   /** A sample already holds the key where the field would land. */
   | { kind: 'sampleConflict' }
   /** Into or out of the items of `array` while `uses` read the field or what sits under it. */
   | { kind: 'itemScope'; crossing: ItemScopeCrossing; array: DataPath; uses: FieldUsage[] }

export interface FieldMovePlan {
   path:       DataPath
   /** The field's path after the move. */
   newPath:    DataPath
   parentPath: DataPath | null
   /** The drop's index, counted as planFieldMove counts it: what reparentField takes. */
   dropIndex:  number
   /** Its place among its new siblings once it is there. */
   index:      number
   /** The drop leaves the field where it is. */
   isNoop:     boolean
   crossing:   ItemScopeCrossing | null
   problem:    MoveFieldProblem | null
}

// ###########
// # HELPERS #
// ###########

function parentPathOf(path: DataPath): DataPath | null {
   return parentOf(path)?.path ?? null
}

/** The array whose items a path reads one of, the innermost, or null at the root. */
function itemScopeOf(path: DataPath): DataPath | null {
   const arrays = arrayAncestors(path)
   return arrays.length === 0 ? null : arrays[arrays.length - 1]
}

/** The keys above a field, an array key stepping into its items. */
function containerSegments(path: DataPath) {
   return (parseDataPath(path) ?? []).slice(0, -1)
}

// ########
// # PLAN #
// ########

/** Where the field at `path` lands when dropped at `index` among the children of `parentPath` (null: the root),
 *  counting its current siblings as they are before it leaves, and whether it may. Cheap enough to run at every
 *  pointer move, samples aside: they are read only for a move to another parent. */
export function planFieldMove(document: TypstDocument, givenPath: DataPath, givenParent: DataPath | null, index: number): FieldMovePlan {
   const press = pressOf(document)
   const path = canonicalPath(press.fields, givenPath)
   const parentPath = givenParent === null ? null : canonicalPath(press.fields, givenParent)
   const field = fieldAt(press.fields, path)
   const key = lastKey(path)
   const sourceParent = parentPathOf(path)
   const target = parentPath === null ? null : fieldAt(press.fields, parentPath)
   const newPath = childPath(parentPath, target?.type === 'array', key)
   const plan: FieldMovePlan = { path, newPath, parentPath, dropIndex: index, index, isNoop: false, crossing: null, problem: null }
   if (field === null) return { ...plan, problem: { kind: 'missingField' } }
   const siblings = siblingsAt(press.fields, parentPath)
   if (siblings === null || !Number.isInteger(index) || index < 0 || index > siblings.length) return { ...plan, problem: { kind: 'invalidTarget' } }
   if (parentPath === sourceParent) {
      const from = siblings.findIndex(sibling => sibling.key === key)
      const finalIndex = index > from ? index - 1 : index
      return { ...plan, newPath: path, index: finalIndex, isNoop: finalIndex === from }
   }
   if (parentPath !== null && isPathAtOrUnder(parentPath, path)) return { ...plan, problem: { kind: 'self' } }
   if (siblings.some(sibling => sibling.key === key)) return { ...plan, problem: { kind: 'takenKey' } }
   const segments = containerSegments(newPath)
   if (press.samples.some(sample => sampleHoldsKey(sample.json, segments, key))) return { ...plan, problem: { kind: 'sampleConflict' } }
   const fromScope = itemScopeOf(path)
   const toScope = itemScopeOf(newPath)
   if (fromScope === toScope) return plan
   const crossing: ItemScopeCrossing = toScope !== null && (fromScope === null || isPathAtOrUnder(toScope, fromScope)) ? 'into' : 'out'
   const uses = pathUsages(document, candidate => isPathAtOrUnder(candidate, path))
   const array = crossing === 'into' ? toScope : fromScope
   if (uses.length > 0 && array !== null) return { ...plan, crossing, problem: { kind: 'itemScope', crossing, array, uses } }
   return { ...plan, crossing }
}

/** Why the field cannot land there, or null when it can (a drop that leaves it in place included). */
export function moveFieldProblem(document: TypstDocument, path: DataPath, parentPath: DataPath | null, index: number): MoveFieldProblem | null {
   return planFieldMove(document, path, parentPath, index).problem
}

// ########
// # MOVE #
// ########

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

/** Moves a field to `index` among the children of `parentPath` (null: the root), counted as planFieldMove
 *  counts it. Among its own siblings it is a reorder; to another parent every path under it is rewritten and
 *  its value moves in every sample. Refused for a problem planFieldMove names. Undo: structural. */
export function reparentField(document: TypstDocument, givenPath: DataPath, givenParent: DataPath | null, index: number): OperationResult {
   const plan = planFieldMove(document, givenPath, givenParent, index)
   if (plan.problem !== null || plan.isNoop) return unchanged(document)
   const { path, parentPath } = plan
   if (parentPath === parentPathOf(path)) return moveField(document, path, plan.index)
   const press = pressOf(document)
   const field = fieldAt(press.fields, path)
   const without = updateFieldAt(press.fields, path, () => null)
   if (field === null || without === null) return unchanged(document)
   const siblings = siblingsAt(without, parentPath)
   const target = parentPath === null ? null : fieldAt(without, parentPath)
   if (siblings === null || (target !== null && !holdsFields(target))) return unchanged(document)
   const placed = replaceSiblings(without, parentPath, [...siblings.slice(0, plan.index), field, ...siblings.slice(plan.index)])
   if (placed === null) return unchanged(document)
   const { fields, cleared } = clearMisplacedRecursion(placed)
   const from = containerSegments(path)
   const to = containerSegments(plan.newPath)
   const key = lastKey(path)
   const samples = press.samples.map(sample => {
      const json = moveSampleValue(sample.json, from, key, to)
      return json === sample.json ? sample : { ...sample, json }
   })
   const moved = mapDocumentPaths(document, candidate => replacePathPrefix(candidate, path, plan.newPath))
   const result: OperationResult = { document: withPress(moved.document, { ...press, fields, samples }), touched: moved.touched }
   if (cleared.length > 0) result.clearedRecursive = cleared.length
   return withStoppedNesting(document, result)
}
