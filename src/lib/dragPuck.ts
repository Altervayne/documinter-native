/*
 * Where the drag puck's pill sits beside the pointer. Beside: right of the dot and centered on it, covering a stretch
 * of a drop line on the page rather than the blocks above and below it. Above: off the dot's top-right, so the words
 * on both sides of a caret stay readable. Either one turns to the pointer's left when it would run past the window's
 * right edge.
 */

// #########
// # TYPES #
// #########

export type DragPuckPlacement = 'beside' | 'above'

// #############
// # CONSTANTS #
// #############

// How far right of the pointer the pill starts, per placement.
const PILL_OFFSET_PX: Record<DragPuckPlacement, number> = { beside: 13, above: 11 }

// The room the pill keeps from the window's right edge before it turns to the left.
const EDGE_MARGIN_PX = 8

// ##############
// # PUBLIC API #
// ##############

/** True when a pill `pillWidth` wide, placed right of a pointer at `pointerX`, would come closer than the margin to
 *  the right edge of a window `viewportWidth` wide, so it goes to the pointer's left instead. */
export function isPuckFlipped(pointerX: number, pillWidth: number, viewportWidth: number, placement: DragPuckPlacement): boolean {
   return pointerX + PILL_OFFSET_PX[placement] + pillWidth > viewportWidth - EDGE_MARGIN_PX
}
