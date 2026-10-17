/*
 * How row one of the band gives way on a narrow window, as a pure rule the measuring hook feeds with widths.
 *
 * Four levels, each one dropping a little more than the last:
 *   0  everything drawn in full
 *   1  the save state loses its words (the icon stays, the tooltip keeps the word)
 *   2  Main menu, Preview and Export become icons; so do the stand-ins that will leave the bar (Preferences, About
 *      and the Binder name)
 *   3  the error and recovery count buttons tighten, and the gaps between clusters drop from 12 to 8 px
 * The wordmark, the drag space and the window controls never give way.
 */

// #############
// # CONSTANTS #
// #############

export const LAST_GIVE_WAY_LEVEL = 3

/** The empty drag space row one always keeps between its left and right groups. */
export const MIN_DRAG_SPACE_PX = 48

/** The give-way level as the facts a row reads, so the markup asks for a name and never a number. */
export function giveWayFacts(level: number) {
   return {
      saveFolded:    level >= 1,
      verbsFolded:   level >= 2,
      countsTight:   level >= 3,
   }
}

// ########
// # RULE #
// ########

/**
 * The level to render next. `widths[level]` is the width row one needs at that level (its two groups plus the
 * drag space), recorded when the row was drawn at it; a level never drawn has no entry. The row steps down one
 * level when the current width does not fit, and steps back up only when the width it needed at the level above
 * is known and fits, so a window resized across a threshold does not flip back and forth.
 */
export function nextGiveWayLevel(level: number, available: number, widths: readonly (number | undefined)[]): number {
   const needed = widths[level]
   if (needed !== undefined && needed > available && level < LAST_GIVE_WAY_LEVEL) return level + 1
   const above = level > 0 ? widths[level - 1] : undefined
   if (above !== undefined && above <= available) return level - 1
   return level
}
