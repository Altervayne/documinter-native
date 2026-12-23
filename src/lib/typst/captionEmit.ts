/*
 * The caption of an image or a table as Typst source: the stock figure around the picture or the table, whose counter,
 * placement and page breaks are Typst's own. The caption takes the look of the document's caption rules
 * (styles/emitStyles.ts) and is centered on what it names, so a narrow image or table is first given a block of its own
 * width. The text is written as a string literal: nothing in it is read as Typst, and its glyphs keep the spans that
 * map a click to the block.
 */

// -- Type Imports --
import type { TypstImageOptions } from './emitBlock'
import type { FlowNode, LeafBlock } from './model/types'

// -- Utils Imports --
import { isEmptyLeaf } from './emptyNodes'
import { typstStringLiteral } from './inlineTypst'

// #########
// # TYPES #
// #########

export interface FigureCaption {
   text:       string
   /** False for a document printing no numbers and for what repeats on every page: the caption takes no number and
    *  the next one does not move. */
   isNumbered: boolean
   /** The openings of the text looks around the block, which go inside the caption's own. */
   looks:      readonly string[]
}

// #############
// # CONSTANTS #
// #############

// Under the caption of a frame of a set height, or the clip cuts the tails of its last line.
const CAPTION_DESCENT = '0.25em'

// ###########
// # HELPERS #
// ###########

/** The statement giving the caption the looks of its block, empty without any. */
function looksRule(looks: readonly string[]): string {
   return looks.length === 0 ? '' : `show figure.caption: it => [${looks.join('')}#it${']'.repeat(looks.length)}]; `
}

/** The figure call up to its body. */
function figureOpening(kind: 'image' | 'table', caption: FigureCaption): string {
   return `figure(kind: ${kind}, ${caption.isNumbered ? '' : 'numbering: none, '}caption: [#${typstStringLiteral(caption.text)}], `
}

/** `picture` (an expression) and its caption, sized as the image alone is: at its width, at its height, or filling the
 *  frame it is alone in, the caption taking its room off the picture. */
function captionedPicture(picture: string, caption: FigureCaption, sizing: TypstImageOptions): string {
   const opening = figureOpening('image', caption)
   if (sizing.heightPercent !== undefined) {
      const filled = `pad(bottom: ${CAPTION_DESCENT}, ${opening}block(height: 1fr, ${picture})))`
      return sizing.widthPercent !== undefined
         ? filled
         : `layout(area => block(width: measure(${picture}, width: area.width, height: area.height).width, ${filled}))`
   }
   if (sizing.heightPt !== undefined) return `layout(area => block(width: measure(${picture}, width: area.width).width, ${opening}${picture})))`
   const figure = `${opening}${picture})`
   return sizing.widthPercent === undefined || sizing.widthPercent >= 100 ? figure : `block(width: ${sizing.widthPercent}%, ${figure})`
}

// ##############
// # PUBLIC API #
// ##############

/** The caption a block stores, null for none: one of spaces alone is none. */
export function captionTextOf(leaf: Pick<LeafBlock, 'caption'>): string | null {
   const text = (leaf.caption ?? '').trim()
   return text === '' ? null : text
}

/** Whether a node prints a caption: an image or a table with one, but for an empty one, whose blank box has none. */
export function printsCaption(node: FlowNode): boolean {
   if (node.kind !== 'block' || (node.type !== 'image' && node.type !== 'table')) return false
   return captionTextOf(node) !== null && (node.from?.image !== undefined || !isEmptyLeaf(node, node.asset !== undefined))
}

/** The sizing the image call itself takes inside its figure: its share of the width is its block's. */
export function pictureSizing(sizing: TypstImageOptions): TypstImageOptions {
   return sizing.heightPercent === undefined && sizing.widthPercent !== undefined ? { ...sizing, widthPercent: 100 } : sizing
}

/** An image call (no `#`) with its caption, as content. `canBeNone` is for one that can print nothing, whose caption
 *  and number then go with it. */
export function captionedImage(call: string, caption: FigureCaption, sizing: TypstImageOptions, canBeNone: boolean): string {
   const figure = captionedPicture('picture', caption, sizing)
   return `#{ ${looksRule(caption.looks)}let picture = ${call}; ${canBeNone ? `if picture != none { ${figure} }` : figure} }`
}

/** What opens and closes a table with its caption. The figure centers its body, so the table is put back on the side
 *  it is read on. `fillsWidth` is a table sharing out the width it is given; any other is measured, and the caption
 *  keeps to its width. */
export function captionedTable(caption: FigureCaption, fillsWidth: boolean): { open: string; close: string } {
   const rule = looksRule(caption.looks)
   const opening = figureOpening('table', caption)
   if (fillsWidth) return { open: `#context { ${rule}${opening}align(align.alignment.x, [`, close: '])) }' }
   return {
      open:  `#layout(area => { ${rule}let body = [`,
      close: `]; block(width: measure(body, width: area.width).width, ${opening}align(align.alignment.x, body))) })`,
   }
}
