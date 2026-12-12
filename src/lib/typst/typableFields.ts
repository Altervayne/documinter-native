/*
 * Which text of a Typst document is typed on the page itself: a paragraph, a heading, a callout, a quote's passage
 * and source, and the items of a list or a checklist, in the main flow outside a grid cell, a placed item or a
 * Repeat; and a slot wherever it sits, in content mode. The rest keeps its editor window: a click selects it, Enter
 * opens the window. Framework free.
 */

// -- Utils Imports --
import { canEditContent } from './editPermissions'
import { findNode } from './model/nodeIndex'
import { isSlot } from './model/slotSetting'

// -- Type Imports --
import type { ListItem } from '../../types'
import type { CanvasMode } from './editPermissions'
import type { TextFieldRef } from './model/textEdits'
import type { BlockNode, LeafType, NodeId, TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

const TYPABLE_LEAF_TYPES: ReadonlySet<LeafType> = new Set<LeafType>(['p', 'h2', 'h3', 'h4', 'callout', 'quote', 'list', 'checklist'])

// Text inside one of these is typed in its window: a grid cell, a placed item and a Repeat's template.
const WINDOW_HOLDER_KINDS: ReadonlySet<string> = new Set(['grid', 'placed', 'repeat'])

// ###########
// # HELPERS #
// ###########

function itemIdsOf(items: readonly ListItem[]): string[] {
   return items.flatMap(item => [item.id, ...itemIdsOf(item.children)])
}

/** The text leaf at `nodeId` when it is typed on the page in `mode`, else null. */
function typableLeaf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): BlockNode | null {
   if (mode !== 'content') return null
   const location = findNode(document, nodeId)
   if (location === null) return null
   const { node } = location
   if (node.kind !== 'block' || !TYPABLE_LEAF_TYPES.has(node.type) || !canEditContent(document, nodeId, mode)) return null
   if (isSlot(node)) return node
   if (location.region !== 'flow') return null
   const isHeld = location.ancestors.some(id => WINDOW_HOLDER_KINDS.has(findNode(document, id)?.node.kind ?? ''))
   return isHeld ? null : node
}

function sameField(first: TextFieldRef, second: TextFieldRef): boolean {
   return first.kind === second.kind && (first.kind !== 'listItem' || (second.kind === 'listItem' && first.itemId === second.itemId))
}

// ##############
// # PUBLIC API #
// ##############

/** The fields of a node typed on the page, in reading order; none when the node is not typed on the page. A list's
 *  items come depth first, as they print. */
export function typableFieldsOf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): TextFieldRef[] {
   const leaf = typableLeaf(document, nodeId, mode)
   if (leaf === null) return []
   if (leaf.type === 'list' || leaf.type === 'checklist') return itemIdsOf(leaf.items ?? []).map(itemId => ({ kind: 'listItem', itemId }))
   if (leaf.type === 'quote') return [{ kind: 'richText' }, { kind: 'attribution' }]
   return [{ kind: 'richText' }]
}

export function isTypableNode(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return typableFieldsOf(document, nodeId, mode).length > 0
}

export function isTypableField(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, mode: CanvasMode): boolean {
   return typableFieldsOf(document, nodeId, mode).some(candidate => sameField(candidate, field))
}

/** The field the end of a node's printed text belongs to, where typing into the selected node starts: a list's last
 *  item, a quote's source when it has one, else its passage. Null when the node is not typed on the page, or is a
 *  list with no item. */
export function endFieldOf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): TextFieldRef | null {
   const fields = typableFieldsOf(document, nodeId, mode)
   const node = findNode(document, nodeId)?.node
   if (node?.kind === 'block' && node.type === 'quote' && (node.richAttribution ?? []).every(run => run.text === '')) return fields[0] ?? null
   return fields.at(-1) ?? null
}
