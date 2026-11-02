/*
 * What the binder reads from a Typst document without opening it: the search text of every text it holds
 * (masters, cells and the title included), the level-1 headings standing in for section titles, a
 * card preview of the first leaves grouped under their headings, and whether the document holds anything
 * worth warning about before it is discarded. A data chip reads as its label in braces (its path when it
 * has none), never as the object replacement character it is stored as.
 */

// -- Utils Imports --
import { blockText } from '../../documentPreview'
import { fieldAt } from './dataPath'
import { mapInlineContents } from './inlineFields'
import { walkDocument, walkNodes } from './nodeIndex'
import { leafAsBlock } from './leafBlock'

// -- Type Imports --
import type { Block, InlineContent, PreviewSection } from '../../../types'
import type { BlockNode, FlowNode, PressLayer, TypstDocument } from './types'

const PREVIEW_BLOCK_COUNT = 8

const TEXT_LEAF_TYPES: ReadonlySet<string> = new Set(['p', 'h2', 'h3', 'h4', 'callout', 'quote'])

function inlineText(content: InlineContent | undefined): string {
   return content ? content.map(run => run.text).join('') : ''
}

function chipText(path: string, press: PressLayer | undefined): string {
   const label = press === undefined ? undefined : fieldAt(press.fields, path)?.label
   return `{${label || path}}`
}

/** The node with every chip turned into plain text reading its label. */
function withReadableChips(node: FlowNode, press: PressLayer | undefined): FlowNode {
   return mapInlineContents(node, content => content.some(run => run.field !== undefined)
      ? content.map(run => {
         if (run.field === undefined) return run
         const { field, ...marks } = run
         return { ...marks, text: chipText(field, press) }
      })
      : content)
}

/** A leaf as a Block with no image bytes and readable chips, for text extraction and the card preview. */
function leafWithoutBytes(leaf: BlockNode, press: PressLayer | undefined): Block {
   return leafAsBlock(withReadableChips(leaf, press) as BlockNode, {})
}

function nodeText(node: FlowNode, press: PressLayer | undefined): string {
   switch (node.kind) {
      case 'block': return blockText(leafWithoutBytes(node, press))
      case 'title': return inlineText((withReadableChips(node, press) as typeof node).richText)
      case 'raw':   return node.source
      default:      return ''
   }
}

/** Every text the document holds, flattened for full-text search. */
export function typstSearchText(document: TypstDocument): string {
   const parts: string[] = []
   walkDocument(document, location => parts.push(nodeText(location.node, document.press)))
   return parts.filter(Boolean).join(' ')
}

/** The text of every level-1 heading of the main flow, in reading order. */
export function typstHeadingTitles(document: TypstDocument): string[] {
   const titles: string[] = []
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', location => {
      const { node } = location
      if (node.kind === 'block' && node.type === 'h2') titles.push(inlineText((withReadableChips(node, document.press) as BlockNode).richText))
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
         current = { title: inlineText((withReadableChips(node, document.press) as BlockNode).richText), blocks: [] }
         sections.push(current)
         return
      }
      if (current === null) {
         current = { title: '', blocks: [] }
         sections.push(current)
      }
      current.blocks.push(leafWithoutBytes(node, document.press))
      count += 1
   })
   return sections
}

function isBlankNode(node: FlowNode): boolean {
   switch (node.kind) {
      case 'title': return inlineText(node.richText).trim() === ''
      case 'block': return TEXT_LEAF_TYPES.has(node.type) && `${inlineText(node.richText)}${inlineText(node.richAttribution)}`.trim() === ''
      default:      return false
   }
}

/** True when nothing in the document is worth warning about before it is discarded: no data layer, and every
 *  node, masters included, is an empty title or an empty text leaf. */
export function isEmptyTypstDocument(document: TypstDocument): boolean {
   if (document.press !== undefined) return false
   let isEmpty = true
   walkDocument(document, location => {
      if (!isBlankNode(location.node)) isEmpty = false
   })
   return isEmpty
}
