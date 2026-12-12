/*
 * The model side of text typed on the page: a printed field's text and its address in the model, from the node id
 * and the field key its geometry carries (textLeafTable.ts), and the key back from the address. A list item travels
 * under its path in the list and is addressed by its id. Framework free.
 */

// -- Utils Imports --
import { findNode } from './model/nodeIndex'
import { leafFieldKey, leafFieldOf } from './textLeafTable'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../types'
import type { TextFieldRef } from './model/textEdits'
import type { NodeId, TypstDocument } from './model/types'

// ###########
// # HELPERS #
// ###########

function flattened(content: InlineContent | undefined): string {
   return (content ?? []).map(run => run.text).join('')
}

function itemAt(items: readonly ListItem[], path: readonly number[]): ListItem | null {
   let item: ListItem | undefined
   let level = items
   for (const index of path) {
      item = level[index]
      if (item === undefined) return null
      level = item.children
   }
   return item ?? null
}

function pathOfItem(items: readonly ListItem[], itemId: string): number[] | null {
   for (const [index, item] of items.entries()) {
      if (item.id === itemId) return [index]
      const below = pathOfItem(item.children, itemId)
      if (below !== null) return [index, ...below]
   }
   return null
}

// ##############
// # PUBLIC API #
// ##############

/** The model field a geometry field key names, with its flattened text, or null for a field the model lacks. */
export function modelFieldOf(document: TypstDocument, nodeId: NodeId, key: string): { ref: TextFieldRef; text: string } | null {
   const node = findNode(document, nodeId)?.node
   const field = leafFieldOf(key)
   if (node === undefined || field === null) return null
   if (node.kind === 'title') return field.kind === 'body' ? { ref: { kind: 'title' }, text: flattened(node.richText) } : null
   if (node.kind !== 'block') return null
   switch (field.kind) {
      case 'body':        return { ref: { kind: 'richText' }, text: flattened(node.richText) }
      case 'attribution': return { ref: { kind: 'attribution' }, text: flattened(node.richAttribution) }
      case 'item': {
         const item = itemAt(node.items ?? [], field.path)
         return item === null ? null : { ref: { kind: 'listItem', itemId: item.id }, text: flattened(item.richText) }
      }
      case 'cell': {
         if (field.header) return { ref: { kind: 'tableHeader', column: field.column }, text: flattened(node.richHeaders?.[field.column]) }
         return { ref: { kind: 'tableCell', row: field.row, column: field.column }, text: flattened(node.richRows?.[field.row]?.[field.column]) }
      }
   }
}

/** The key the geometry of a model field travels under, or null for a field printed under no key of its own. */
export function geometryKeyOf(document: TypstDocument, nodeId: NodeId, ref: TextFieldRef): string | null {
   switch (ref.kind) {
      case 'richText':
      case 'title':       return leafFieldKey({ kind: 'body' })
      case 'attribution': return leafFieldKey({ kind: 'attribution' })
      case 'listItem': {
         const node = findNode(document, nodeId)?.node
         const path = node?.kind === 'block' ? pathOfItem(node.items ?? [], ref.itemId) : null
         return path === null ? null : leafFieldKey({ kind: 'item', path })
      }
      case 'tableHeader': return leafFieldKey({ kind: 'cell', row: 0, column: ref.column, header: true })
      case 'tableCell':   return leafFieldKey({ kind: 'cell', row: ref.row, column: ref.column, header: false })
      case 'caption':     return null
   }
}
