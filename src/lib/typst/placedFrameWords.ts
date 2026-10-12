/*
 * The Block panel's words about where a placed frame is pinned: the block a flow item is anchored to and on which
 * side, the point of the page a page item's offsets count from, and, while a side of the frame fits its content, which way it grows and what stays put. The pinned point
 * is the one the offsets count from (a page item's alignment, a flow item's anchor side at the top), so a frame
 * pinned by its bottom-right corner grows to the left and upward.
 */

// -- Utils Imports --
import { nodeDisplayName } from './blockKinds'
import { findNode } from './model/nodeIndex'
import { anchorOf, sideOfNode } from './model/placedAnchors'
import { isImageFrame } from './model/placedOperations'

// -- Type Imports --
import type { HorizontalSide } from './model/placedAnchors'
import type { NodeId, PlaceAlign, PlacedNode, TypstDocument } from './model/types'
import type { T } from '../i18n'

// #############
// # CONSTANTS #
// #############

const ANCHOR_NAME_LENGTH = 40

// Row-major: the top, middle and bottom thirds of a frame, each left to right.
const ALIGNS_BY_THIRD: readonly (readonly PlaceAlign[])[] = [
   ['top-left', 'top', 'top-right'],
   ['left', 'center', 'right'],
   ['bottom-left', 'bottom', 'bottom-right'],
]

// ###########
// # HELPERS #
// ###########

/** A fraction of a frame's side (0, 0.5 or 1) as the index of its third: 0 the start, 1 the middle, 2 the end. */
function thirdOf(fraction: number): 0 | 1 | 2 {
   return fraction < 0.25 ? 0 : fraction > 0.75 ? 2 : 1
}

// ##############
// # PUBLIC API #
// ##############

/** One of the nine points of a page or a frame, in words: "top-left corner", "bottom center"... */
export function cornerWord(align: PlaceAlign, t: T): string {
   const words: Record<PlaceAlign, string> = {
      'top-left':    t.typstPlacedCornerLeft,       'top':    t.typstPlacedCornerCenter, 'top-right':    t.typstPlacedCornerRight,
      'left':        t.typstPlacedCornerMiddleLeft, 'center': t.typstPlacedCornerMiddle, 'right':        t.typstPlacedCornerMiddleRight,
      'bottom-left': t.typstPlacedCornerBottomLeft, 'bottom': t.typstPlacedCornerBottom, 'bottom-right': t.typstPlacedCornerBottomRight,
   }
   return words[align]
}

/** The point of the page a page item's offsets count from, in words. */
export function fromPageText(align: PlaceAlign, t: T): string {
   return t.typstPlacedFromPageCorner.replace('{corner}', () => cornerWord(align, t))
}

/** How a frame fitting its content grows, from the point its offsets pin (`fractions` of its width and height), or
 *  null for a frame of a set size. An image frame's height follows its picture, so only its width counts. */
export function growthHint(node: PlacedNode, fractions: readonly [number, number], t: T): string | null {
   const fitsAcross = node.width === undefined
   const fitsDown = node.height === undefined && !isImageFrame(node)
   if (!fitsAcross && !fitsDown) return null
   const across = thirdOf(fractions[0])
   const down = thirdOf(fractions[1])
   const acrossWays = [t.typstPlacedGrowsRight, t.typstPlacedGrowsBothWays, t.typstPlacedGrowsLeft][across]
   const downWays = [t.typstPlacedGrowsDown, t.typstPlacedGrowsUpDown, t.typstPlacedGrowsUp][down]
   let directions: string
   let fixed: string
   if (fitsAcross && fitsDown) {
      directions = t.typstPlacedGrowsBoth.replace('{across}', () => acrossWays).replace('{down}', () => downWays)
      fixed = t.typstPlacedFixedCorner.replace('{corner}', () => cornerWord(ALIGNS_BY_THIRD[down][across], t))
   } else if (fitsAcross) {
      directions = acrossWays
      fixed = [t.typstPlacedFixedLeft, t.typstPlacedFixedCenter, t.typstPlacedFixedRight][across]
   } else {
      directions = downWays
      fixed = [t.typstPlacedFixedTop, t.typstPlacedFixedMiddle, t.typstPlacedFixedBottom][down]
   }
   return t.typstPlacedGrows.replace('{directions}', () => directions).replace('{fixed}', () => fixed)
}

/** The block a flow item is anchored to, by name, and the side of it its offsets count from; null for an item
 *  anchored to nothing. */
export function anchorInfo(document: TypstDocument, placedId: NodeId, t: T): { name: string; side: HorizontalSide } | null {
   const anchorId = anchorOf(document, placedId)
   const anchor = anchorId === null ? undefined : findNode(document, anchorId)?.node
   if (anchor === undefined) return null
   return { name: nodeDisplayName(anchor, t, ANCHOR_NAME_LENGTH), side: sideOfNode(anchor) }
}
