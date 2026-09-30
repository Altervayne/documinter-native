/*
 * Where the selection's floating toolbar sits: above the selected box, or below it when the room above is past the
 * top of the visible canvas. The canvas scrolls under the strips above it (the template banner, the lines banner),
 * so a toolbar hung above a box near that edge would be cut off under them. Pixels; pure.
 */

// #############
// # CONSTANTS #
// #############

/** Pixels between the selected box and its toolbar. */
export const TOOLBAR_GAP_PX = 6

// #########
// # TYPES #
// #########

export type ToolbarSide = 'above' | 'below'

/** The room the toolbar keeps from the selected box on either side, clear of the handles drawn there. */
export interface ToolbarClearance {
   above: number
   below: number
}

// ##############
// # PUBLIC API #
// ##############

/** The side of a box whose top is at `boxTopPx` a toolbar `toolbarHeightPx` tall takes, when the visible canvas
 *  starts at `visibleTopPx` (both in the same coordinates): above, unless its top would be past that edge. */
export function toolbarSide(boxTopPx: number, visibleTopPx: number, toolbarHeightPx: number, clearanceAbovePx: number): ToolbarSide {
   const top = boxTopPx - TOOLBAR_GAP_PX - clearanceAbovePx - toolbarHeightPx
   return top < visibleTopPx ? 'below' : 'above'
}

/** The toolbar's top on the page for `side` of `box`; above, it is the toolbar's bottom edge, the toolbar hung up
 *  from it. */
export function toolbarTop(box: { top: number; height: number }, side: ToolbarSide, clearance: ToolbarClearance): number {
   return side === 'above'
      ? box.top - TOOLBAR_GAP_PX - clearance.above
      : box.top + box.height + TOOLBAR_GAP_PX + clearance.below
}

