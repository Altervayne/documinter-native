/*
 * The Position switch of a placed item: Stay on page and Move with text. Either way the item keeps the place the
 * page draws it at. Staying on the page makes it an item of the page template of the page it is on, on the first
 * page's list when that is document page one and on the following pages' list otherwise, its offsets counted from
 * the page's top-left corner. Moving with the text anchors it to the block under its top edge on that page (the
 * re-anchoring rule of a drop), its offsets counted from that block's aligned side.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { NodeId, TypstDocument } from './model/types'
import type { PageSize } from './pageContentArea'
import type { PlacedPosition, PlacedTarget } from './model/placedOperations'
import type { PlacedCanvasTarget } from './placedCanvasTarget'

// -- Utils Imports --
import { anchorReference, offsetsForRect, pageItemReference, reanchorTarget, unrotatedRect } from './placedGeometry'
import { regionOf } from './copyRegions'

// #########
// # TYPES #
// #########

/** Where a Position switch sends an item, and the offsets that keep it where it is drawn. */
export interface PositionPlan {
   target:   PlacedTarget
   position: PlacedPosition
}

// ##############
// # PUBLIC API #
// ##############

/** Stay on page: the item joins the template the page is laid out with, on the pages from that one on. A new
 *  shape dropped on a document page with no block to anchor to joins it by the same rule. */
export function planStayOnPage(item: Pick<PlacedCanvasTarget, 'page' | 'box'>, pageSize: PageSize, masterIdOfPage: NodeId): PositionPlan {
   const reference = pageItemReference('top-left', pageSize)
   return {
      target:   { kind: 'page', masterId: masterIdOfPage, pages: item.page === 0 ? 'first' : 'following' },
      position: { align: 'top-left', ...offsetsForRect(reference, unrotatedRect(item.box)) },
   }
}

/** Move with text: the item anchors to the block under its top edge on its page. Null when no block starts on that
 *  page, so nothing there can carry it. */
export function planMoveWithText(drawnDocument: TypstDocument, item: PlacedCanvasTarget, regions: readonly ClickRegion[]): PositionPlan | null {
   const rect = unrotatedRect(item.box)
   const anchorId = reanchorTarget(drawnDocument, item.page, rect.y, regions)
   if (anchorId === null) return null
   const anchorBox = regionOf(regions, anchorId, item.page, null)
   const reference = anchorBox === undefined ? null : anchorReference(drawnDocument, anchorId, anchorBox)
   if (reference === null) return null
   return { target: { kind: 'anchor', anchorId }, position: offsetsForRect(reference, rect) }
}
