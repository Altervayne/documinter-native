/*
 * The name a placed item goes by in the chrome, and the operations that set it. A placed item takes an optional
 * label (editor only, never emitted) so it can be found in Structure and in every list that names nodes. One name:
 * while the item holds a lone text block with the Fill-in slot setting on, the slot's label is the item's name, so
 * turning the setting on moves the item's label into the slot and turning it off hands the slot's label back.
 */

// -- Utils Imports --
import { findNode } from './nodeIndex'
import { unchanged } from './pressLayer'
import { isSlotEligible, setSlot, slotOf } from './slotSetting'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { BlockNode, FlowNode, NodeId, OperationResult, PlacedNode, SlotSetting, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

/** A label as it is stored: trimmed, undefined when nothing is left. */
function storedLabel(label: string): string | undefined {
   const trimmed = label.trim()
   return trimmed === '' ? undefined : trimmed
}

/** The item with its label right after its id, so a saved file reads the name first. */
function withLabel(node: PlacedNode, label: string | undefined): PlacedNode {
   const { kind, id, label: _previous, ...rest } = node
   return label === undefined ? { kind, id, ...rest } : { kind, id, label, ...rest }
}

/** The document with the placed item `id` given `label`, or none. */
function relabel(document: TypstDocument, id: NodeId, label: string | undefined): TypstDocument {
   return updateNodeById(document, id, node => (node.kind === 'placed' ? withLabel(node, label) : node))
}

/** The placed item holding `nodeId` as its only node, null when there is none. */
function holderOf(document: TypstDocument, nodeId: NodeId): PlacedNode | null {
   const location = findNode(document, nodeId)
   if (location === null || location.parent.kind !== 'body') return null
   const holder = findNode(document, location.parent.nodeId)?.node
   return holder?.kind === 'placed' && holder.body.length === 1 ? holder : null
}

// ##############
// # PUBLIC API #
// ##############

/** The text block a placed item holds alone, null for any other node. */
export function loneTextBlockOf(node: FlowNode): BlockNode | null {
   if (node.kind !== 'placed' || node.body.length !== 1) return null
   const lone = node.body[0]
   return isSlotEligible(lone) ? lone : null
}

/** The slot setting of a placed item's lone block: while it is on, its label is the item's name. */
export function loneSlotOf(node: FlowNode): SlotSetting | null {
   return node.kind === 'placed' && node.body.length === 1 ? slotOf(node.body[0]) ?? null : null
}

/** The name a placed item has been given: its lone slot block's label, else its own label; '' when it has none and
 *  for any other node. */
export function placedOwnName(node: FlowNode): string {
   if (node.kind !== 'placed') return ''
   const slot = loneSlotOf(node)
   if (slot !== null) return slot.label.trim()
   return node.label ?? ''
}

/** Sets a placed item's label, trimmed; an empty one clears it. Refused on any other node. */
export function setPlacedLabel(document: TypstDocument, id: NodeId, label: string): OperationResult {
   const node = findNode(document, id)?.node
   if (node === undefined || node.kind !== 'placed') return unchanged(document)
   const stored = storedLabel(label)
   if (stored === node.label) return unchanged(document)
   return { document: relabel(document, id, stored), touched: [id] }
}

/** Turns a text block into a slot or back (setSlot), keeping one name for the placed item holding it alone: on, the
 *  item's label becomes the slot's label and leaves the item; off, the slot's label becomes the item's label. */
export function setSlotKeepingName(document: TypstDocument, nodeId: NodeId, slot: SlotSetting | null): OperationResult {
   const before = findNode(document, nodeId)?.node
   const holder = holderOf(document, nodeId)
   if (before === undefined || holder === null || (slotOf(before) !== undefined) === (slot !== null)) return setSlot(document, nodeId, slot)
   if (slot !== null) {
      const named = holder.label === undefined ? slot : { ...slot, label: holder.label }
      const result = setSlot(document, nodeId, named)
      if (result.touched.length === 0 || holder.label === undefined) return result
      return { document: relabel(result.document, holder.id, undefined), touched: [...result.touched, holder.id] }
   }
   const result = setSlot(document, nodeId, null)
   const label = storedLabel(slotOf(before)?.label ?? '')
   if (result.touched.length === 0 || label === holder.label) return result
   return { document: relabel(result.document, holder.id, label), touched: [...result.touched, holder.id] }
}
