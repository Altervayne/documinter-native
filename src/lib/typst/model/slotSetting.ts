/*
 * The fill-in slot setting of a text leaf: which leaves can carry it, reading it off a node, and turning a leaf
 * into a slot and back. A slot is a paragraph, a heading or a callout like any other, with its own formatting; the
 * setting only adds a label, a placeholder and an overflow rule for the fixed-size frame around it, and what filling a
 * template allows.
 */

// -- Utils Imports --
import { findNode } from './nodeIndex'
import { isInTemplate } from './repeatPlacement'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { BlockNode, FlowNode, LeafType, NodeId, OperationResult, PlacedNode, SlotSetting, TypstDocument } from './types'

/** The leaf types that can be a slot: those holding one rich text. */
export const SLOT_LEAF_TYPES: ReadonlySet<LeafType> = new Set<LeafType>(['p', 'h2', 'h3', 'h4', 'callout'])

/** Whether a node is a text leaf that can carry the slot setting. */
export function isSlotEligible(node: FlowNode): node is BlockNode {
   return node.kind === 'block' && SLOT_LEAF_TYPES.has(node.type)
}

/** A node's slot setting, undefined when it is not a slot. */
export function slotOf(node: FlowNode): SlotSetting | undefined {
   return node.kind === 'block' ? node.slot : undefined
}

export function isSlot(node: FlowNode): node is BlockNode & { slot: SlotSetting } {
   return node.kind === 'block' && node.slot !== undefined
}

function sameSlot(first: SlotSetting | undefined, second: SlotSetting | undefined): boolean {
   if (first === undefined || second === undefined) return first === second
   return first.label === second.label && first.placeholder === second.placeholder && first.overflow === second.overflow
}

/** Whether a node can be made a slot where it sits: a text leaf outside a repeat's template. A slot is filled once,
 *  by the person filling the template, so it has no meaning in what prints once per item. */
export function canBeSlot(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   return location !== null && isSlotEligible(location.node) && !isInTemplate(document, location.ancestors)
}

/** Sets a text leaf's slot setting, or turns the slot back into a plain leaf (null). Its text and formatting stay
 *  as they are. Refused on any other node, and turning a leaf into a slot where canBeSlot says no; the input comes
 *  back when nothing changes. */
export function setSlot(document: TypstDocument, nodeId: NodeId, slot: SlotSetting | null): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node === undefined || !isSlotEligible(node) || sameSlot(node.slot, slot ?? undefined)) return { document, touched: [] }
   if (slot !== null && node.slot === undefined && !canBeSlot(document, nodeId)) return { document, touched: [] }
   const { slot: _previous, ...plain } = node
   if (slot === null) return { document: updateNodeById(document, nodeId, () => plain), touched: [nodeId] }
   const stored: SlotSetting = { label: slot.label, placeholder: slot.placeholder, ...slot.overflow === undefined ? {} : { overflow: slot.overflow } }
   const next: BlockNode = { ...plain, slot: stored }
   return { document: updateNodeById(document, nodeId, () => next), touched: [nodeId] }
}

/** The fixed-size placed frame a slot block's overflow rule governs: its nearest placed ancestor, when that frame has
 *  a height. Null anywhere else, where the rule does nothing. */
export function slotFrameOf(document: TypstDocument, nodeId: NodeId): PlacedNode | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   for (const id of [...location.ancestors].reverse()) {
      const ancestor = findNode(document, id)?.node
      if (ancestor?.kind === 'placed') return ancestor.height === undefined ? null : ancestor
   }
   return null
}
