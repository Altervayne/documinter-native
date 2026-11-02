/*
 * What the position footer writes back. X and Y are typed as page positions, from the paper's left and top edges,
 * while a placed item stores offsets from its reference (a page corner or its anchor's corner): the offset moves by
 * the distance between the typed and the drawn position, in its own unit, counted from the offsets the frame was
 * drawn with, so a model already ahead of the page never moves it twice. A positive dx always moves right and dy
 * down, whatever the alignment. A flow block's width is a percent of its column, typed here as a length.
 */

// -- Type Imports --
import type { Length, PlacedNode } from './model/types'
import type { PlacedGeometry } from './model/placedOperations'
import type { PageRect } from './pageContentArea'

// -- Utils Imports --
import { shiftedLength } from './model/placedOperations'
import { lengthToPt, PT_PER_MM } from './pageContentArea'

// #########
// # TYPES #
// #########

/** A placed item's unrotated frame as the page draws it, in page points, and the offsets it was drawn with. */
export interface DrawnPlacedFrame {
   frame: PageRect
   dx:    Length
   dy:    Length
}

// #############
// # CONSTANTS #
// #############

// The width a flow block takes, as the Block panel's Width field does.
const MIN_FLOW_WIDTH_PERCENT = 10
const MAX_FLOW_WIDTH_PERCENT = 100

// ##############
// # PUBLIC API #
// ##############

/** The offsets that put the frame's left edge at `xMm` and its top edge at `yMm` from the paper's edges; an axis
 *  left out is not returned. `fractions` are the frame's fractions that sit on its reference (placedFractions): a
 *  size changed since the page was drawn moves an edge that is not the anchored one, which the offset makes up. */
export function placedOffsetsForPagePosition(
   node:      PlacedNode,
   fractions: readonly [number, number],
   drawn:     DrawnPlacedFrame,
   target:    { xMm?: number; yMm?: number },
): Pick<PlacedGeometry, 'dx' | 'dy'> {
   const [fractionX, fractionY] = fractions
   const widthPt = node.width === undefined ? drawn.frame.width : lengthToPt(node.width)
   const heightPt = node.height === undefined ? drawn.frame.height : lengthToPt(node.height)
   const geometry: Pick<PlacedGeometry, 'dx' | 'dy'> = {}
   if (target.xMm !== undefined) {
      geometry.dx = shiftedLength(drawn.dx, target.xMm * PT_PER_MM - drawn.frame.x + fractionX * (widthPt - drawn.frame.width))
   }
   if (target.yMm !== undefined) {
      geometry.dy = shiftedLength(drawn.dy, target.yMm * PT_PER_MM - drawn.frame.y + fractionY * (heightPt - drawn.frame.height))
   }
   return geometry
}

/** The column percent a flow block `widthMm` wide takes, to the tenth, within the Width field's range. */
export function flowWidthPercentForMm(widthMm: number, columnPt: number): number {
   if (columnPt <= 0) return MAX_FLOW_WIDTH_PERCENT
   const percent = Math.round(widthMm * PT_PER_MM / columnPt * 1000) / 10
   return Math.min(MAX_FLOW_WIDTH_PERCENT, Math.max(MIN_FLOW_WIDTH_PERCENT, percent))
}

/** The width range of a flow block in a column `columnPt` wide, in millimetres. */
export function flowWidthRangeMm(columnPt: number): { minMm: number; maxMm: number } {
   const columnMm = columnPt / PT_PER_MM
   return { minMm: columnMm * MIN_FLOW_WIDTH_PERCENT / 100, maxMm: columnMm * MAX_FLOW_WIDTH_PERCENT / 100 }
}
