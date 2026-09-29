/*
 * When a press turns into a drag: once the pointer has travelled a few pixels along either axis. Below that the
 * press stays a click, so a click on a grip, a card or a row never moves anything.
 */

// #############
// # CONSTANTS #
// #############

export const DRAG_ACTIVATION_DISTANCE_PX = 5

// ##############
// # PUBLIC API #
// ##############

/** True once the pointer at (`x`, `y`) is far enough from the press at (`startX`, `startY`) to start a drag. */
export function isPastDragActivation(startX: number, startY: number, x: number, y: number): boolean {
   return Math.abs(x - startX) >= DRAG_ACTIVATION_DISTANCE_PX || Math.abs(y - startY) >= DRAG_ACTIVATION_DISTANCE_PX
}
