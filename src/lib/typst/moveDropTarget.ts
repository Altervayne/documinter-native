/*
 * Where a block moved by its grip lands on the page: inside the innermost grid cell or body under the pointer that
 * it may enter (a Repeat's copy lands in its template, the room between copies at the template's end), else in the
 * nearest gap of a list: the main flow in content mode, the header or footer band the block sits in in template
 * mode. The same cells, bodies and lines a catalog card drop shows, so a block landing in
 * a cell takes the place of the cell's lone empty paragraph as a card does. A block never enters itself or a body
 * inside it, a page break never enters a body, and the edit permissions of the mode decide every list it reaches.
 */

// -- Utils Imports --
import { bodyAtPointer, bodyDropTarget } from './catalogDropTarget'
import { canMoveInto, type CanvasMode } from './editPermissions'
import { findNode } from './model/nodeIndex'
import { sameParent } from './model/operations'
import { isTopLevelOnly } from './model/repeatPlacement'
import { moveIndexOf } from './nodeMoves'
import { nodesFitParent, resolveParent } from './model/treeUpdate'

// -- Type Imports --
import type { BodyDropTarget, BodyParent, DropBody } from './catalogDropTarget'
import type { InsertionGap } from './insertionGap'
import type { FlowNode, NodeId, ParentRef, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** A gap of a list the block may land in outside any body: the list, and the gap with its line. */
export interface ListGap {
   parent: ParentRef
   gap:    InsertionGap
}

/** A resolved move: a gap of the flow or of a band, or a position in a cell or a body. */
export type MoveDropTarget = { kind: 'list'; parent: ParentRef; gap: InsertionGap } | BodyDropTarget

/** What the model's move takes for a target: the list, the index counted after the block left its old place, and
 *  the lone empty node the block takes the place of. */
export interface MoveDestination {
   parent:   ParentRef
   index:    number
   replaces: NodeId | null
}

// ###########
// # HELPERS #
// ###########

function containerOf(parent: BodyParent): NodeId {
   return parent.kind === 'cell' ? parent.gridId : parent.nodeId
}

/** Whether `parent` hangs under the node itself, at any depth. */
function isInsideNode(document: TypstDocument, parent: BodyParent, nodeId: NodeId): boolean {
   const containerId = containerOf(parent)
   if (containerId === nodeId) return true
   return findNode(document, containerId)?.ancestors.includes(nodeId) ?? false
}

// ##############
// # PUBLIC API #
// ##############

/** Whether the model lets the node sit in a body's list: a template holds no page break, title, page number or
 *  repeat. */
function fitsBody(document: TypstDocument, node: FlowNode, body: DropBody): boolean {
   if (body.inTemplate !== true) return true
   const context = resolveParent(document, body.parent)
   return context !== null && nodesFitParent(document, [node], context)
}

/** The bodies a node may be moved into in `mode`, of those drawn on the page. */
export function bodiesNodeEnters(document: TypstDocument, nodeId: NodeId, mode: CanvasMode, bodies: readonly DropBody[]): DropBody[] {
   const node = findNode(document, nodeId)?.node
   if (node === undefined || isTopLevelOnly(node) || node.kind === 'placed') return []
   return bodies.filter(body => !isInsideNode(document, body.parent, nodeId) && canMoveInto(document, nodeId, body.parent, mode) && fitsBody(document, node, body))
}

/** The move a block released at the pointer makes: into the innermost body under it that it may enter, else into
 *  `listGap` when it may land there; null when it may land nowhere. */
export function resolveMoveDrop(
   document: TypstDocument,
   nodeId:   NodeId,
   mode:     CanvasMode,
   pointerX: number,
   pointerY: number,
   bodies:   readonly DropBody[],
   listGap:  ListGap | null,
): MoveDropTarget | null {
   const body = bodyAtPointer(bodiesNodeEnters(document, nodeId, mode, bodies), pointerX, pointerY)
   if (body !== null) return bodyDropTarget(body, pointerY, pointerX)
   if (listGap === null || !canMoveInto(document, nodeId, listGap.parent, mode)) return null
   return { kind: 'list', parent: listGap.parent, gap: listGap.gap }
}

/** Where the model moves the block for a target. A gap's index counts the block where it is now; the move counts
 *  after it left. */
export function moveDestination(document: TypstDocument, nodeId: NodeId, target: MoveDropTarget): MoveDestination {
   const parent = target.kind === 'list' ? target.parent : target.body.parent
   const listIndex = target.kind === 'list' ? target.gap.index : target.index
   const replaces = target.kind === 'body' && target.replaces !== nodeId ? target.replaces : null
   return { parent, index: moveIndexOf(document, nodeId, parent, listIndex), replaces }
}

/** True when a target leaves the block where it is: one of the two gaps touching it in its own list. A drop there
 *  changes nothing, so it draws no line and makes no undo step. */
export function isStayingMove(document: TypstDocument, nodeId: NodeId, target: MoveDropTarget): boolean {
   const location = findNode(document, nodeId)
   if (location === null) return false
   const { parent, index, replaces } = moveDestination(document, nodeId, target)
   return replaces === null && sameParent(location.parent, parent) && index === location.index
}
