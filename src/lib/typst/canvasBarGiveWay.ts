/*
 * How the Typst canvas's top bar gives way on a narrow pane, as a pure rule the measuring hook feeds with widths.
 * It follows the band's give-way (lib/bandGiveWay.ts), staged the same way:
 *   0  everything drawn in full
 *   1  the labels fold to icons (Compile, the mode, Snap), the compile status to its dot and the sample picker to
 *      a shorter name; every tooltip keeps the full words
 *   2+ the trailing items that still do not fit move, one more per level, into a "More" menu at the end of the bar:
 *      the compile status first, then the zoom, Snap, the sample picker
 *      and last the density level, which sits right after Compile
 * Compile and the mode never move. A bar too narrow even for the last level scrolls sideways, so nothing overlaps.
 */

// #########
// # TYPES #
// #########

/** The bar items that can move into the More menu. */
export type BarItem = 'status' | 'zoom' | 'snap' | 'samples' | 'density'

// #############
// # CONSTANTS #
// #############

/** The items in the order they move into the More menu: the one nearest the bar's end first. */
const MOVE_ORDER: readonly BarItem[] = ['status', 'zoom', 'snap', 'samples', 'density']

/** The bar's side padding (2 x 8 px) and the least gap it keeps between its two groups (8 px). */
export const BAR_RESERVE_PX = 24

// ########
// # RULE #
// ########

/** The items the bar draws now, in the order they move: those it has something to show for. */
export function presentBarItems(has: Readonly<Partial<Record<BarItem, boolean>>>): BarItem[] {
   return MOVE_ORDER.filter(item => has[item] === true)
}

/** The last level a bar holding `present` items can reach: the labels folded, then every item moved. */
export function lastBarLevel(present: readonly BarItem[]): number {
   return 1 + present.length
}

/** The give-way level as the facts the bar reads, so the markup asks for a name and never a number. */
export function barFacts(level: number, present: readonly BarItem[]) {
   const moved = present.slice(0, Math.max(0, level - 1))
   return {
      isFolded: level >= 1,
      moved:    new Set<BarItem>(moved),
      hasMore:  moved.length > 0,
   }
}

/** The width the bar needs at one level, from the measured widths of its left and right groups. */
export function barNeededPx(leftPx: number, rightPx: number): number {
   return leftPx + rightPx + BAR_RESERVE_PX
}

/**
 * The level to draw next. `widths[level]` is the width the bar needed when it was drawn at that level; a level
 * never drawn has no entry. The bar steps down one level when the current width does not fit, and steps back up
 * only when the width it needed at the level above is known and fits, so a pane resized across a threshold does
 * not flip back and forth.
 */
export function nextBarLevel(level: number, available: number, widths: readonly (number | undefined)[], lastLevel: number): number {
   const needed = widths[level]
   if (needed !== undefined && needed > available && level < lastLevel) return level + 1
   const above = level > 0 ? widths[level - 1] : undefined
   if (above !== undefined && above <= available) return level - 1
   return level
}
