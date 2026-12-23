/*
 * Which nodes hold nothing to print, and so which form keeps their box on the page. The emitter and the canvas
 * both read it: an empty node is written as a blank line or a blank box that still takes space (so the compile
 * gives it a click region), and the canvas draws its placeholder over that region. Emptiness depends on content
 * alone, never on how the node got empty. A structured node (grid, columns, placed) is empty only when nothing
 * sits in it; one holding empty leaves takes its size from theirs.
 */

// -- Type Imports --
import type { Block, BlockType, InlineContent, ListItem } from '../../types'
import type { FlowNode } from './model/types'

// #########
// # TYPES #
// #########

/** The fields of a leaf that say whether it holds anything, shared by the model leaf and its Block form. */
export type LeafContent = Pick<Block, 'richText' | 'richAttribution' | 'items' | 'code' | 'mathLang' | 'latex' | 'typstMath' | 'imageMarkup' | 'graph' | 'diagram' | 'richHeaders' | 'richRows'> & {
   type: BlockType
}

// The placeholder a chip is stored as: a pasted chip that lost its field prints nothing.
const OBJECT_REPLACEMENT_CHARACTER = '\uFFFC'

// ###########
// # HELPERS #
// ###########

/** True when rich text prints nothing: no chip, and no text but whitespace. */
export function isBlankText(runs: InlineContent | undefined): boolean {
   return (runs ?? []).every(run => run.field === undefined && run.text.replaceAll(OBJECT_REPLACEMENT_CHARACTER, '').trim() === '')
}

function isBlankItemTree(items: readonly ListItem[]): boolean {
   return items.every(item => isBlankText(item.richText) && isBlankItemTree(item.children))
}

// ##############
// # PUBLIC API #
// ##############

/** True when a leaf prints nothing. `hasImageFile` says whether an image leaf has bytes to show. */
export function isEmptyLeaf(leaf: LeafContent, hasImageFile: boolean): boolean {
   switch (leaf.type) {
      case 'p':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'callout':   return isBlankText(leaf.richText)
      case 'quote':     return isBlankText(leaf.richText) && isBlankText(leaf.richAttribution)
      case 'list':
      case 'checklist': return isBlankItemTree(leaf.items ?? [])
      case 'code':      return (leaf.code ?? '').trim() === ''
      case 'math':      return (leaf.mathLang === 'typst' ? leaf.typstMath ?? '' : leaf.latex ?? '').trim() === ''
      case 'image':     return !hasImageFile && !leaf.imageMarkup
      case 'table':     return (leaf.richHeaders ?? []).length === 0 && (leaf.richRows ?? []).every(row => row.length === 0)
      case 'graph':     return leaf.graph === undefined
      case 'diagram':   return leaf.diagram === undefined
      case 'hr':
      case 'container': return false
   }
}

/** True when a node prints nothing: a leaf with no content, a raw node with no source, a title with no text,
 *  or a grid, columns, Repeat or placed item with nothing in it. A page break, a table of contents, a page number and a
 *  shape item never are. */
export function isEmptyNode(node: FlowNode): boolean {
   switch (node.kind) {
      case 'block':      return isEmptyLeaf(node, node.asset !== undefined)
      case 'raw':        return node.source.trim() === ''
      case 'title':      return isBlankText(node.richText)
      case 'grid':       return node.cells.every(cell => cell.body.length === 0)
      case 'columns':
      case 'repeat':     return node.body.length === 0
      case 'placed':     return node.shape === undefined && node.body.length === 0
      case 'break':
      case 'contents':
      case 'pageNumber': return false
   }
}
