/*
 * Turn into: a text leaf takes another text kind and keeps its text. A list's items become lines of one text, depth
 * first; a text becomes a list of one item per line. Each kind keeps only its own keys: a callout gets the info
 * style it starts with, a quote's source and a list's markers go when the kind does. A slot keeps its kind. A caret
 * keeps its line and its place in it across the turn.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { updateLeaf } from './operations'
import { contentLength, sliceContent } from './textEdits'
import { findNode } from './nodeIndex'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../../types'
import type { LeafPatch } from './operations'
import type { TextFieldRef } from './textEdits'
import type { BlockNode, NodeId, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export type TurnIntoKind = 'paragraph' | 'heading' | 'quote' | 'callout' | 'list'

/** A caret in a text field of a leaf. */
export interface LeafCaret {
   field:  TextFieldRef
   offset: number
}

// #############
// # CONSTANTS #
// #############

export const TURN_INTO_KINDS: readonly TurnIntoKind[] = ['paragraph', 'heading', 'quote', 'callout', 'list']

const TYPE_OF: Record<TurnIntoKind, BlockNode['type']> = { paragraph: 'p', heading: 'h2', quote: 'quote', callout: 'callout', list: 'list' }

const LINE_BREAK = '\n'

// ###########
// # HELPERS #
// ###########

/** The kind a leaf turns from, or null for a leaf Turn into does not offer. */
export function turnIntoKindOf(leaf: BlockNode): TurnIntoKind | null {
   switch (leaf.type) {
      case 'p':       return 'paragraph'
      case 'h2':
      case 'h3':
      case 'h4':      return 'heading'
      case 'quote':   return 'quote'
      case 'callout': return 'callout'
      case 'list':    return 'list'
      default:        return null
   }
}

function itemsInOrder(items: readonly ListItem[]): ListItem[] {
   return items.flatMap(item => [item, ...itemsInOrder(item.children)])
}

/** A list's items as one text, a line per item. */
function textOfItems(items: readonly ListItem[]): InlineContent {
   return mergeRuns(itemsInOrder(items).flatMap((item, index) => [...(index === 0 ? [] : [{ text: LINE_BREAK }]), ...(item.richText ?? [])]))
}

/** A text as list items, one per line. */
function itemsOfText(content: InlineContent, newId: () => string): ListItem[] {
   const text = content.map(run => run.text).join('')
   const items: ListItem[] = []
   let start = 0
   for (let index = 0; index <= text.length; index += 1) {
      if (index < text.length && text[index] !== LINE_BREAK) continue
      items.push({ id: newId(), richText: sliceContent(content, start, index), children: [] })
      start = index + 1
   }
   return items
}

function patchFor(leaf: BlockNode, kind: TurnIntoKind, newId: () => string): LeafPatch {
   const type = TYPE_OF[kind]
   const isList = leaf.type === 'list'
   const text = isList ? textOfItems(leaf.items ?? []) : leaf.richText ?? []
   const patch: LeafPatch = { type }
   if (kind === 'list') Object.assign(patch, { items: itemsOfText(text, newId), richText: undefined })
   else Object.assign(patch, { richText: contentLength(text) === 0 ? [] : text, ...(isList ? { items: undefined, listMarker: undefined } : {}) })
   if (kind === 'callout') Object.assign(patch, { style: leaf.style ?? 'info' })
   else if (leaf.type === 'callout') Object.assign(patch, { style: undefined, calloutColor: undefined })
   return patch
}

// ##############
// # PUBLIC API #
// ##############

/** Turns a text leaf into another text kind, keeping its text. Refused on a slot, on a leaf of no text kind, and on a
 *  leaf already of that kind. */
export function turnLeafInto(document: TypstDocument, nodeId: NodeId, kind: TurnIntoKind, newId: () => string): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node?.kind !== 'block' || node.slot !== undefined) return { document, touched: [] }
   const from = turnIntoKindOf(node)
   if (from === null || from === kind) return { document, touched: [] }
   return updateLeaf(document, nodeId, patchFor(node, kind, newId))
}

/** Where a caret of the leaf before a turn stands in the leaf after it: a list item's place in the text it became,
 *  a line's place in the item it became, the same offset in a text that stays a text. A caret in a quote's source
 *  goes to the end of the text when the source goes. Null when the leaf after the turn holds no field for it. */
export function turnedCaretOf(before: BlockNode, after: BlockNode, caret: LeafCaret): LeafCaret | null {
   const wasList = before.type === 'list'
   const isList = after.type === 'list'
   const afterItems = isList ? itemsInOrder(after.items ?? []) : []
   if (caret.field.kind === 'attribution' && after.type === 'quote') return caret
   const textOffset = caret.field.kind === 'attribution' ? contentLength(before.richText ?? [])
      : wasList ? offsetInItems(before.items ?? [], caret) : caret.offset
   if (textOffset === null) return null
   if (!isList) return { field: { kind: 'richText' }, offset: Math.min(textOffset, contentLength(after.richText ?? [])) }
   let lineStart = 0
   for (const item of afterItems) {
      const lineEnd = lineStart + contentLength(item.richText ?? [])
      if (textOffset <= lineEnd) return { field: { kind: 'listItem', itemId: item.id }, offset: textOffset - lineStart }
      lineStart = lineEnd + LINE_BREAK.length
   }
   const last = afterItems.at(-1)
   return last === undefined ? null : { field: { kind: 'listItem', itemId: last.id }, offset: contentLength(last.richText ?? []) }
}

/** A caret in a list item as an offset in the list's text, a line per item; null for a caret in no item. */
function offsetInItems(items: readonly ListItem[], caret: LeafCaret): number | null {
   if (caret.field.kind !== 'listItem') return null
   const { itemId } = caret.field
   let lineStart = 0
   for (const item of itemsInOrder(items)) {
      if (item.id === itemId) return lineStart + caret.offset
      lineStart += contentLength(item.richText ?? []) + LINE_BREAK.length
   }
   return null
}
