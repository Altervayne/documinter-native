/*
 * The placed item the page's frame handles act on: the selected node's movable frame (the node itself, or the
 * placed item it sits in), on the page it was clicked on, measured from the compile the page shows. Its geometry
 * is read off the drawn document, the one those boxes came from, so a model already ahead of the page cannot
 * shift it.
 */

// -- Type Imports --
import type { ClickRegion, OrientedFrame } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { BlockNode, ImageFit, NodeId, PlacedNode, TypstDocument } from './model/types'
import type { PlacedReference } from './placedGeometry'

// -- Utils Imports --
import { canMove, movableTargetOf, type CanvasMode } from './editPermissions'
import { findNode } from './model/nodeIndex'
import { anchorOf } from './model/placedAnchors'
import { imageFrameAspect, isImageFrame } from './model/placedOperations'
import { drawnReference, placedLayoutBox } from './placedGeometry'
import { regionOf } from './copyRegions'

// #########
// # TYPES #
// #########

export interface PlacedCanvasTarget {
   id:        NodeId
   /** The item as the page draws it. */
   drawn:     PlacedNode
   page:      number
   region:    ClickRegion
   /** Its layout frame on the page, turned about its center. */
   box:       OrientedFrame
   /** The point its offsets count from on that page. */
   reference: PlacedReference
   /** The node it moves with, null for a page item or an item anchored to nothing. */
   anchorId:  NodeId | null
   /** An image frame whose image has a file: its corners keep its shape unless Shift is held. */
   isImage:     boolean
   /** An image frame whose image has no file yet: it resizes like a text frame, its shape its own, until one is
    *  chosen. */
   holdsEmptyImage: boolean
   /** How its image fills it, and its picture's width over height when known; for an image frame only. */
   imageFit:    ImageFit
   imageAspect: number | null
}

// ##############
// # PUBLIC API #
// ##############

/** The movable frame of the selection on the page, or null when the selection has none, may not move in `mode`, or
 *  is not drawn. `selectedPage` picks the instance of an item drawn on several pages; without it, the first.
 *  `selectedCopy` picks the copy of an item in a repeat's template. */
export function placedCanvasTarget(
   document:      TypstDocument,
   drawnDocument: TypstDocument | null,
   selectedId:    NodeId | null,
   selectedPage:  number | null,
   regions:       readonly ClickRegion[],
   mode:          CanvasMode = 'content',
   selectedCopy:  CopyTrail | null = null,
): PlacedCanvasTarget | null {
   if (selectedId === null || drawnDocument === null) return null
   const id = movableTargetOf(document, selectedId)
   if (id === null || !canMove(document, id, mode)) return null
   const drawn = findNode(drawnDocument, id)?.node
   if (drawn === undefined || drawn.kind !== 'placed') return null
   const region = regionOf(regions, id, selectedPage, selectedCopy) ?? regionOf(regions, id, null, selectedCopy)
   if (region === undefined) return null
   const box = placedLayoutBox(drawn, region)
   const reference = drawnReference(drawnDocument, id, box)
   if (reference === null) return null
   const image = isImageFrame(drawn) ? drawn.body[0] as BlockNode : null
   const isImage = image !== null && image.asset !== undefined
   return {
      id, drawn, page: region.page, region, box, reference, anchorId: anchorOf(drawnDocument, id),
      isImage, holdsEmptyImage: image !== null && !isImage, imageFit: image?.fit ?? 'cover', imageAspect: imageFrameAspect(drawnDocument, drawn),
   }
}
