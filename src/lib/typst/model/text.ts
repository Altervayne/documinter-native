/*
 * What the binder reads from a Typst document without opening it: the search text of every text it holds
 * (masters, cells, slots and the title included), the level-1 headings standing in for section titles, a
 * card preview of the first leaves grouped under their headings, and whether the document holds anything
 * worth warning about before it is discarded.
 */

// -- Utils Imports --
import { blockText } from '../../documentPreview'
import { walkDocument, walkNodes } from './nodeIndex'
import { leafAsBlock } from './leafBlock'

// -- Type Imports --
import type { Block, InlineContent, PreviewSection } from '../../../types'
import type { BlockNode, FlowNode, TypstDocument } from './types'

const PREVIEW_BLOCK_COUNT = 8

const TEXT_LEAF_TYPES: ReadonlySet<string> = new Set(['p', 'h2', 'h3', 'h4', 'callout'])

function inlineText(content: InlineContent | undefined): string {
   return content ? content.map(run => run.text).join('') : ''
}

/** A leaf as a Block with no image bytes, for text extraction and the card preview. */
function leafWithoutBytes(leaf: BlockNode): Block {
   return leafAsBlock(leaf, {})
}

function nodeText(node: FlowNode): string {
   switch (node.kind) {
      case 'block': return blockText(leafWithoutBytes(node))
      case 'title': return node.text
      case 'slot':  return inlineText(node.richText)
      case 'raw':   return node.source
      default:      return ''
   }
}

/** Every text the document holds, flattened for full-text search. */
export function typstSearchText(document: TypstDocument): string {
   const parts: string[] = []
   walkDocument(document, location => parts.push(nodeText(location.node)))
   return parts.filter(Boolean).join(' ')
}

/** The text of every level-1 heading of the main flow, in reading order. */
export function typstHeadingTitles(document: TypstDocument): string[] {
   const titles: string[] = []
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', location => {
      const { node } = location
      if (node.kind === 'block' && node.type === 'h2') titles.push(inlineText(node.richText))
   })
   return titles
}

/** The first leaves of the main flow (grid cells included), grouped under the level-1 heading above them;
 *  leaves before the first heading form an untitled group. Image bytes are left out. */
export function typstPreviewSections(document: TypstDocument): PreviewSection[] {
   const sections: PreviewSection[] = []
   let current: PreviewSection | null = null
   let count = 0
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', location => {
      const { node } = location
      if (count >= PREVIEW_BLOCK_COUNT || node.kind !== 'block') return
      if (node.type === 'h2') {
         current = { title: inlineText(node.richText), blocks: [] }
         sections.push(current)
         return
      }
      if (current === null) {
         current = { title: '', blocks: [] }
         sections.push(current)
      }
      current.blocks.push(leafWithoutBytes(node))
      count += 1
   })
   return sections
}

function isBlankNode(node: FlowNode): boolean {
   switch (node.kind) {
      case 'title': return node.text.trim() === ''
      case 'block': return TEXT_LEAF_TYPES.has(node.type) && inlineText(node.richText).trim() === ''
      default:      return false
   }
}

/** True when nothing in the document is worth warning about before it is discarded: every node, masters
 *  included, is an empty title or an empty text leaf. */
export function isEmptyTypstDocument(document: TypstDocument): boolean {
   let isEmpty = true
   walkDocument(document, location => {
      if (!isBlankNode(location.node)) isEmpty = false
   })
   return isEmpty
}
