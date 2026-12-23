/*
 * Pure operations on repeats: a Repeat (a template printed once per item of an array) and a grid repeating its one
 * row. Each returns the next document and what it touched, or the input itself when nothing changes or the edit is
 * refused (a non-root or undeclared array, a place a repeat may not sit, a template holding what it may not:
 * repeatPlacement.ts). A change that leaves item chips with nothing to read removes them in the same result and
 * counts them (`pruned`), for the caller's toast; item rules are kept and flagged incomplete on read, as on a table
 * row. The per-item rules themselves are written through the rule operations on the `items` target
 * (ruleOperations.ts), complete in the item scope. The refusals say why a node cannot start repeating where it
 * stands, so a menu can show the entry disabled with its reason.
 *
 * Undo: insert, wrap, stop repeating, the array and repeating a grid row are structural
 * (TYPST_STRUCTURE_UNDO_KIND, never coalesced); copies per line, the gap and the spaces above and below are
 * properties (typstPropertyUndoKind of the node and the key).
 */

// -- Utils Imports --
import { fieldAt, isRootRepeatPath } from './dataPath'
import { findNode, isIdInUse } from './nodeIndex'
import { withPruned } from './operations'
import { pressOf, unchanged } from './pressLayer'
import { innermostArray, outOfScopeCountsIn, pruneNodesForScope, pruneOutOfScope, repeatSourcesAround } from './pressScope'
import { canGridRepeat, isInTemplate, isTopLevelOnly, templateMayHold } from './repeatPlacement'
import { flowOpensWithBreak, nodesFitParent, resolveParent, updateNodeById, updateParentList } from './treeUpdate'

// -- Type Imports --
import type { NodeLocation } from './nodeIndex'
import type { DataPath, FlowNode, GridNode, Length, NodeId, OperationResult, RepeatNode, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Why a node cannot start repeating where it is: it sits in a template already, in page template content, it
 *  holds something that repeats (repeats do not nest), or it is a grid of more than one row or with merged cells. */
export type RepeatRefusal = 'insideRepeat' | 'pageTemplate' | 'holdsRepeat' | 'shape'

// #############
// # CONSTANTS #
// #############

const MAX_COPIES_PER_LINE = 4

// ###########
// # HELPERS #
// ###########

/** Whether a path names an array a repeat may read: declared, of type array, read from the root. */
function isRepeatableArray(document: TypstDocument, array: DataPath): boolean {
   return isRootRepeatPath(array) && fieldAt(pressOf(document).fields, array)?.type === 'array'
}

/** The array in scope around a node where it sits. */
function arrayAround(document: TypstDocument, location: NodeLocation): DataPath | null {
   return innermostArray(repeatSourcesAround(document, location.ancestors))
}

/** A node replaced where it sits by its next form, pruned of the chips and bindings it can no longer read there. */
function replacePruned(document: TypstDocument, location: NodeLocation, next: FlowNode): OperationResult {
   const enclosing = arrayAround(document, location)
   const pruned = outOfScopeCountsIn(next, enclosing)
   const written = pruned.chips === 0 && pruned.bindings === 0 ? next : pruneOutOfScope(next, enclosing)
   return withPruned({ document: updateNodeById(document, location.node.id, () => written), touched: [location.node.id] }, pruned)
}

function repeatAt(document: TypstDocument, nodeId: NodeId): RepeatNode | null {
   const node = findNode(document, nodeId)?.node
   return node?.kind === 'repeat' ? node : null
}

function patchRepeat(document: TypstDocument, repeat: RepeatNode, next: RepeatNode): OperationResult {
   return { document: updateNodeById(document, repeat.id, () => next), touched: [repeat.id] }
}

function sameLength(first: Length | undefined, second: Length | null): boolean {
   return first === undefined ? second === null : second !== null && first.unit === second.unit && first.value === second.value
}

function isNonNegative(value: number): boolean {
   return Number.isFinite(value) && value >= 0
}

/** Whether `next` (a Repeat around the node, or the grid repeating its row) fits where the node stands. */
function fitsWhereItStands(document: TypstDocument, location: NodeLocation, next: FlowNode): boolean {
   const context = resolveParent(document, location.parent)
   return context !== null && nodesFitParent(document, [next], context)
}

/** The refusal shared by a wrap and a repeated row: the place a repeat may not start at. */
function placeRefusal(document: TypstDocument, location: NodeLocation): RepeatRefusal | null {
   if (location.region !== 'flow') return 'pageTemplate'
   return isInTemplate(document, location.ancestors) ? 'insideRepeat' : null
}

// ############
// # REFUSALS #
// ############

/** Why a node cannot be wrapped in a Repeat where it stands, null when it can. Null too for what a template never
 *  holds and a placed item (`canEverWrap` says which), whose menus leave the wrap out. */
export function wrapRefusal(document: TypstDocument, nodeId: NodeId): RepeatRefusal | null {
   const location = findNode(document, nodeId)
   if (location === null || !canEverWrap(location.node)) return null
   const place = placeRefusal(document, location)
   if (place !== null) return place
   const probe: RepeatNode = { kind: 'repeat', id: nodeId, body: [location.node] }
   return templateMayHold(location.node) && fitsWhereItStands(document, location, probe) ? null : 'holdsRepeat'
}

/** Whether a node is of a kind a Repeat can ever hold: not a placed item (it moves with its anchor, which a wrap
 *  carries), a title, a page number, a page break or a table of contents. */
export function canEverWrap(node: FlowNode): boolean {
   return node.kind !== 'placed' && node.kind !== 'title' && node.kind !== 'pageNumber' && !isTopLevelOnly(node)
}

/** Why a grid cannot repeat its row where it stands, null when it can (or already does). */
export function gridRepeatRefusal(document: TypstDocument, gridId: NodeId): RepeatRefusal | null {
   const location = findNode(document, gridId)
   if (location === null || location.node.kind !== 'grid') return null
   const grid = location.node
   if (grid.repeat !== undefined) return null
   const place = placeRefusal(document, location)
   if (place !== null) return place
   if (!canGridRepeat(grid)) return 'shape'
   return fitsWhereItStands(document, location, { ...grid, repeat: { array: '' } }) ? null : 'holdsRepeat'
}

// ##########
// # CREATE #
// ##########

/** The Repeat the catalog inserts: no array chosen yet, its template one empty paragraph. */
export function newRepeatNode(newId: () => NodeId): RepeatNode {
   const id = newId()
   return { kind: 'repeat', id, body: [{ kind: 'block', id: newId(), type: 'p', richText: [] }] }
}

/** Wraps a node in a new Repeat standing where it stood, over `array` when given (else the array is chosen later).
 *  Refused for a placed item, for what a template may not hold, and where a repeat may not sit. The flow items
 *  anchored to the node stay in their list, now anchored to the Repeat: they keep their place. Nothing is pruned:
 *  a repeat sits outside every template, so the node reads at least what it read. */
export function wrapInRepeat(document: TypstDocument, nodeId: NodeId, repeatId: NodeId, array?: DataPath): OperationResult {
   const location = findNode(document, nodeId)
   if (location === null || location.node.kind === 'placed' || !templateMayHold(location.node)) return unchanged(document)
   if (array !== undefined && !isRepeatableArray(document, array)) return unchanged(document)
   if (isIdInUse(document, repeatId)) return unchanged(document)
   const repeat: RepeatNode = { kind: 'repeat', id: repeatId, ...(array === undefined ? {} : { array }), body: [location.node] }
   if (!fitsWhereItStands(document, location, repeat)) return unchanged(document)
   const next = updateParentList(document, location.parent, list => list.map(node => (node.id === nodeId ? repeat : node)))
   return { document: next, touched: [repeatId, nodeId] }
}

/** Makes a grid's one row repeat for each item of `array` (or changes the array it repeats over). Refused for a
 *  grid with spans or more than one row, and where a repeat may not sit. */
export function repeatGridRow(document: TypstDocument, gridId: NodeId, array: DataPath): OperationResult {
   const location = findNode(document, gridId)
   if (location === null || location.node.kind !== 'grid') return unchanged(document)
   const grid = location.node
   if (grid.repeat !== undefined) return setRepeatArray(document, gridId, array)
   if (!isRepeatableArray(document, array) || !canGridRepeat(grid)) return unchanged(document)
   const next: GridNode = { ...grid, repeat: { array } }
   if (!fitsWhereItStands(document, location, next)) return unchanged(document)
   return { document: updateNodeById(document, gridId, () => next), touched: [gridId] }
}

// #########
// # ARRAY #
// #########

/** Sets the array a Repeat (or a repeating grid row) prints an item of, or changes it. Item chips reading the old
 *  array leave the template in the same result; item rules stay, flagged on read when they read the old array. */
export function setRepeatArray(document: TypstDocument, nodeId: NodeId, array: DataPath): OperationResult {
   const location = findNode(document, nodeId)
   if (location === null || !isRepeatableArray(document, array)) return unchanged(document)
   const node = location.node
   if (node.kind === 'repeat') return node.array === array ? unchanged(document) : replacePruned(document, location, { ...node, array })
   if (node.kind !== 'grid' || node.repeat === undefined || node.repeat.array === array) return unchanged(document)
   return replacePruned(document, location, { ...node, repeat: { ...node.repeat, array } })
}

/** Stops a repeat. A Repeat is unwrapped in place: its template's nodes stand where it stood, in order, and its own
 *  rules and item rules go with it. A grid stops repeating its row and keeps its cells. Either way the item chips
 *  left with nothing to read are removed and counted. A page break left opening the main flow goes too, as on a
 *  removal. */
export function stopRepeating(document: TypstDocument, nodeId: NodeId): OperationResult {
   const location = findNode(document, nodeId)
   if (location === null) return unchanged(document)
   const node = location.node
   if (node.kind === 'grid') {
      if (node.repeat === undefined) return unchanged(document)
      const { repeat: _stopped, ...rest } = node
      return replacePruned(document, location, rest)
   }
   if (node.kind !== 'repeat') return unchanged(document)
   const landed = pruneNodesForScope(node.body, arrayAround(document, location))
   const context = resolveParent(document, location.parent)
   if (context === null || !nodesFitParent(document, landed.nodes, context)) return unchanged(document)
   let next = updateParentList(document, location.parent, list => list.flatMap(entry => (entry.id === nodeId ? landed.nodes : [entry])))
   const touched = [nodeId, ...landed.nodes.map(entry => entry.id)]
   while (flowOpensWithBreak(next)) {
      touched.push(next.flow[0].id)
      next = { ...next, flow: next.flow.slice(1) }
   }
   return withPruned({ document: next, touched }, landed.pruned)
}

// ##########
// # LAYOUT #
// ##########

/** How many copies of a Repeat sit side by side, 1 (one under the other, stored absent) to 4. */
export function setCopiesPerLine(document: TypstDocument, repeatId: NodeId, count: number): OperationResult {
   const repeat = repeatAt(document, repeatId)
   if (repeat === null || !Number.isInteger(count) || count < 1 || count > MAX_COPIES_PER_LINE) return unchanged(document)
   if ((repeat.columns ?? 1) === count) return unchanged(document)
   const { columns: _previous, ...rest } = repeat
   return patchRepeat(document, repeat, count === 1 ? rest : { ...rest, columns: count })
}

/** The space between a Repeat's copies, both ways, or the flow's block spacing (null). */
export function setCopiesGap(document: TypstDocument, repeatId: NodeId, gap: Length | null): OperationResult {
   const repeat = repeatAt(document, repeatId)
   if (repeat === null || (gap !== null && !isNonNegative(gap.value)) || sameLength(repeat.gap, gap)) return unchanged(document)
   const { gap: _previous, ...rest } = repeat
   return patchRepeat(document, repeat, gap === null ? rest : { ...rest, gap: { ...gap } })
}

/** The space above or below a Repeat, in points as on a leaf, or the flow's own (null). */
export function setRepeatSpace(document: TypstDocument, repeatId: NodeId, side: 'spaceAbovePt' | 'spaceBelowPt', points: number | null): OperationResult {
   const repeat = repeatAt(document, repeatId)
   if (repeat === null || (points !== null && !isNonNegative(points)) || (repeat[side] ?? null) === points) return unchanged(document)
   const { [side]: _previous, ...rest } = repeat
   return patchRepeat(document, repeat, points === null ? rest : { ...rest, [side]: points })
}
