/*
 * Where what a placed frame holds sits inside it: left, centered or right, and top, middle or bottom, as one block.
 * A paragraph inside with an alignment of its own keeps it; one without follows the frame. The vertical part takes
 * effect only in a frame with a height, since a frame without one is as tall as its content; it is kept for when a
 * height comes back. An image frame has none: its fit places its picture. Nor does a shape item, which holds nothing.
 * The top left, Typst's own, is the default and is stored absent.
 */

// -- Utils Imports --
import { findNode } from './nodeIndex'
import { unchanged } from './pressLayer'
import { isImageFrame } from './placedOperations'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { NodeId, OperationResult, PlacedContentAlign, PlacedNode, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Which parts of the alignment move what a frame holds: none, the horizontal part alone, or both. */
export type ContentAlignReach = 'none' | 'horizontal' | 'both'

// #############
// # CONSTANTS #
// #############

const DEFAULT_CONTENT_ALIGN: PlacedContentAlign = { horizontal: 'left', vertical: 'top' }

const HORIZONTALS: ReadonlySet<string> = new Set(['left', 'center', 'right'])
const VERTICALS: ReadonlySet<string> = new Set(['top', 'horizon', 'bottom'])

// ##############
// # PUBLIC API #
// ##############

/** The alignment stored on a frame, or the default. */
export function contentAlignOf(node: PlacedNode): PlacedContentAlign {
   return node.contentAlign ?? DEFAULT_CONTENT_ALIGN
}

/** Which parts of the alignment take effect in a frame: none in an image frame or a shape item, else the
 *  horizontal part, and the vertical part too once the frame has a height. */
export function contentAlignReach(node: PlacedNode): ContentAlignReach {
   if (isImageFrame(node) || node.shape !== undefined) return 'none'
   return node.height === undefined ? 'horizontal' : 'both'
}

/** Sets where what a placed frame holds sits inside it, the top left stored absent. An image frame and a shape item
 *  refuse it. */
export function setPlacedContentAlign(document: TypstDocument, id: NodeId, align: PlacedContentAlign): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'placed' || contentAlignReach(location.node) === 'none') return unchanged(document)
   if (!HORIZONTALS.has(align.horizontal) || !VERTICALS.has(align.vertical)) return unchanged(document)
   const node = location.node
   const current = contentAlignOf(node)
   if (current.horizontal === align.horizontal && current.vertical === align.vertical) return unchanged(document)
   const { contentAlign: _current, ...rest } = node
   const isDefault = align.horizontal === DEFAULT_CONTENT_ALIGN.horizontal && align.vertical === DEFAULT_CONTENT_ALIGN.vertical
   const next: PlacedNode = isDefault ? rest : { ...rest, contentAlign: { horizontal: align.horizontal, vertical: align.vertical } }
   return { document: updateNodeById(document, id, () => next), touched: [id] }
}
