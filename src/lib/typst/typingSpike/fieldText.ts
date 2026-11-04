/*
 * The model side of the typing spike: a printed field's text and its address in the model, from the node id and the
 * field key the geometry carries, and the splice between two versions of one field's text.
 */

// -- Utils Imports --
import { findNode } from '../model/nodeIndex'
import { rebaseOffset } from '../model/textEdits'
import { leafFieldOf } from '../textLeafTable'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../../types'
import type { TextFieldRef, TextSplice } from '../model/textEdits'
import type { NodeId, TypstDocument } from '../model/types'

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

/** The model field a geometry field names, with its flattened text, or null for a field typing cannot reach. */
export function modelField(document: TypstDocument, nodeId: NodeId, key: string): { ref: TextFieldRef; text: string } | null {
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

/** The one splice turning `before` into `after` (their common start and end kept), or null when they are equal. */
export function spliceBetween(before: string, after: string): TextSplice | null {
   if (before === after) return null
   let start = 0
   while (start < before.length && start < after.length && before[start] === after[start]) start += 1
   let end = 0
   while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1
   return { offset: start, deleteLength: before.length - start - end, insert: after.slice(start, after.length - end) }
}

/** Where an offset of one version of a field's text stands in another, rebased through the splice between them. */
export function offsetAcross(from: string, to: string, offset: number): number {
   const splice = spliceBetween(from, to)
   return splice === null ? offset : rebaseOffset(offset, splice)
}
