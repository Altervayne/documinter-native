/*
 * What the canvas lets a gesture do to a node, in content mode or template mode. The one place the rules live,
 * so the handles, the toolbar, the Delete key, Structure and the Block panel cannot disagree; the node
 * operations themselves stay lock-agnostic.
 *
 * Template content (anything in a master) is built in template mode, where locks do not apply and the flow is
 * inert. In content mode the page template is filled, not built: nothing of it is deleted, a slot block is always
 * typeable, header and footer content outside a placed frame is read-only, and the lock of the placed frame
 * around a node is a guard rail. Locked selects only; Position locked lets its text be typed and its image
 * replaced but not the frame moved; Free also moves, resizes and rotates it. A Focused document never moves,
 * resizes or rotates a page item, whatever its lock.
 */

// -- Utils Imports --
import { densityOf } from './model/density'
import { findNode } from './model/nodeIndex'
import { isSlot } from './model/slotSetting'

// -- Type Imports --
import type { NodeId, ParentRef, PlacedLock, TypstDocument } from './model/types'

export type CanvasMode = 'content' | 'template'

/** Where a new node from the catalog goes: the main flow, or the page template being edited. */
export type InsertionTarget = { kind: 'flow' } | { kind: 'template'; masterId: NodeId }

// ###########
// # HELPERS #
// ###########

function isTemplateContent(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   return location !== null && location.region !== 'flow'
}

function isImageLeaf(document: TypstDocument, nodeId: NodeId): boolean {
   const node = findNode(document, nodeId)?.node
   return node?.kind === 'block' && node.type === 'image'
}

/** The page template a node belongs to, null for the main flow and what it holds. */
function masterOfNode(document: TypstDocument, nodeId: NodeId): NodeId | null {
   const location = findNode(document, nodeId)
   return location === null || location.region === 'flow' ? null : location.ancestors[0] ?? null
}

/** The page template a list belongs to, null for the main flow and what it holds. */
export function masterOfList(document: TypstDocument, parent: ParentRef): NodeId | null {
   switch (parent.kind) {
      case 'flow':         return null
      case 'masterRegion': return parent.masterId
      case 'cell':         return masterOfNode(document, parent.gridId)
      case 'body':         return masterOfNode(document, parent.nodeId)
   }
}

/** Whether content mode allows transforming the node's frame, and template mode any template node. */
function canTransform(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   const location = findNode(document, nodeId)
   if (location === null) return false
   if (location.region !== 'flow' && densityOf(document) === 'focused') return false
   if (mode === 'template') return location.region !== 'flow'
   if (location.region === 'flow') return true
   return movableTargetOf(document, nodeId) !== null && effectiveLock(document, nodeId) === null
}

// ##############
// # PUBLIC API #
// ##############

/** The placed frame a drag or a handle moves for a node: the node itself when placed, else its nearest placed
 *  ancestor, else null (a flow leaf keeps its width handles only). */
export function movableTargetOf(document: TypstDocument, nodeId: NodeId): NodeId | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   if (location.node.kind === 'placed') return nodeId
   for (const id of [...location.ancestors].reverse()) {
      if (findNode(document, id)?.node.kind === 'placed') return id
   }
   return null
}

/** The lock that holds a node: the lock of its nearest placed frame, the node itself included. Null when free. */
export function effectiveLock(document: TypstDocument, nodeId: NodeId): PlacedLock | null {
   const target = movableTargetOf(document, nodeId)
   if (target === null) return null
   const node = findNode(document, target)?.node
   return node?.kind === 'placed' ? node.lock ?? null : null
}

/** Whether a node is header or footer content outside a placed frame, a slot aside: page template content that
 *  reads as part of the page and is typed in template mode only. */
export function isBandContent(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   if (location === null || location.region === 'flow' || isSlot(location.node)) return false
   return movableTargetOf(document, nodeId) === null
}

/** Restacking a page item (Arrange, Alt+Up and Alt+Down) and switching a placed item between the page and the
 *  text (the Position switch): neither is offered in Focused, which has no route to where a page item sits. */
export function canPlaceItems(document: TypstDocument): boolean {
   return densityOf(document) !== 'focused'
}

/** Moving: a placed frame by drag or nudge, a flow node by reordering. */
export function canMove(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return canTransform(document, nodeId, mode)
}

/** Moving a node by its grip into a list, a grid cell or a body: in content mode from the main flow to the main
 *  flow, at any depth; in template mode within the page template the node belongs to. */
export function canMoveInto(document: TypstDocument, nodeId: NodeId, parent: ParentRef, mode: CanvasMode): boolean {
   if (!canMove(document, nodeId, mode)) return false
   const nodeMaster = masterOfNode(document, nodeId)
   const listMaster = masterOfList(document, parent)
   return mode === 'template' ? nodeMaster !== null && listMaster === nodeMaster : nodeMaster === null && listMaster === null
}

/** Resizing: a placed frame by its handles, a flow leaf by its width handles. */
export function canResize(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return canTransform(document, nodeId, mode)
}

/** Rotating: placed frames only. */
export function canRotate(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return movableTargetOf(document, nodeId) !== null && canTransform(document, nodeId, mode)
}

/** Typing into a node's text. In content mode a slot is always typeable, whatever its frame's lock, and header
 *  and footer content outside a placed frame never is. */
export function canEditContent(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   const location = findNode(document, nodeId)
   if (location === null) return false
   if (mode === 'template') return location.region !== 'flow'
   if (location.region === 'flow' || isSlot(location.node)) return true
   return !isBandContent(document, nodeId) && effectiveLock(document, nodeId) !== 'locked'
}

/** Replacing an image leaf's picture. */
export function canReplaceImage(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return isImageLeaf(document, nodeId) && canEditContent(document, nodeId, mode)
}

/** Deleting a node: flow nodes in content mode, template nodes in template mode. */
export function canDelete(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   const location = findNode(document, nodeId)
   if (location === null) return false
   return mode === 'template' ? isTemplateContent(document, nodeId) : location.region === 'flow'
}

/** Where a catalog card goes: the template being edited in template mode, else the main flow. */
export function insertionTarget(mode: CanvasMode, templateMasterId: NodeId | null): InsertionTarget {
   return mode === 'template' && templateMasterId !== null ? { kind: 'template', masterId: templateMasterId } : { kind: 'flow' }
}
