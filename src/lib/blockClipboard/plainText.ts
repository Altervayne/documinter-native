/*
 * The readable form of copied blocks, for other programs and for any text field: their Markdown, as the Markdown
 * export writes a block. An image gives its caption and a diagram gives nothing, so the base64 of a picture and the
 * tables of a drawing never land in someone's text; the transport writes its placeholder for an empty copy.
 */

// -- Utils Imports --
import { serializeBlock } from '../markdown'

// -- Type Imports --
import type { Block } from '../../types'

function blockText(block: Block): string {
   if (block.type === 'image') return block.caption ?? ''
   if (block.type === 'diagram') return ''
   return serializeBlock(block)
}

export function blocksPlainText(blocks: readonly Block[]): string {
   return blocks.map(blockText).filter(text => text.trim() !== '').join('\n\n')
}
