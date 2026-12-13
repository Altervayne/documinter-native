/*
 * The text typed on the page that the shown compile does not carry yet, and when it is worth showing: the pending
 * chip appears once the oldest such keystroke is older than CHIP_DELAY_MS, and stays at least CHIP_DWELL_MS once
 * shown, so a page that catches up at once never flickers it. Pure: the caller keeps the clock between calls.
 */

// -- Utils Imports --
import { spliceBetween } from './textGeometry'

// #########
// # TYPES #
// #########

/** What the chip remembers between two looks at the field: the pending text then, since when the oldest of it has
 *  been waiting, and since when the chip has been shown. */
export interface PendingClock {
   text:      string
   sinceMs:   number | null
   shownAtMs: number | null
}

export interface PendingStep {
   clock:      PendingClock
   isShown:    boolean
   /** Milliseconds until the chip's state can change with no other input, null when only a new look can change it. */
   recheckInMs: number | null
}

/** The text a chip draws: `isCut` when its start was left off, to be drawn after an ellipsis. */
export interface ChipText {
   isCut: boolean
   text:  string
}

// #############
// # CONSTANTS #
// #############

export const CHIP_DELAY_MS = 120
export const CHIP_DWELL_MS = 200
/** Pending text longer than this shows its last CHIP_TAIL_LENGTH characters. */
export const CHIP_FULL_LENGTH = 24
export const CHIP_TAIL_LENGTH = 20

export const IDLE_PENDING_CLOCK: PendingClock = { text: '', sinceMs: null, shownAtMs: null }

// ##############
// # PUBLIC API #
// ##############

/** The text the model's field holds that the shown compile's does not: what the last splice between them inserted.
 *  Empty with nothing shown to compare to, or when the difference is a deletion alone. */
export function pendingTextOf(shownText: string | null, modelText: string): string {
   if (shownText === null) return ''
   return spliceBetween(shownText, modelText)?.insert ?? ''
}

/** The clock after a look at the field at `nowMs` with `pending` as its pending text. Pending text that is not an
 *  extension of the last look's (a page landed and took the older keys) restarts the age: the keys left are younger. */
export function advancePending(clock: PendingClock, pending: string, nowMs: number): PendingStep {
   let sinceMs: number | null = null
   if (pending !== '') sinceMs = clock.sinceMs !== null && pending.startsWith(clock.text) ? clock.sinceMs : nowMs
   let shownAtMs = clock.shownAtMs
   if (shownAtMs === null && sinceMs !== null && nowMs - sinceMs >= CHIP_DELAY_MS) shownAtMs = nowMs
   if (shownAtMs !== null && pending === '' && nowMs - shownAtMs >= CHIP_DWELL_MS) shownAtMs = null
   let recheckInMs: number | null = null
   if (shownAtMs === null && sinceMs !== null) recheckInMs = CHIP_DELAY_MS - (nowMs - sinceMs)
   else if (shownAtMs !== null && pending === '') recheckInMs = CHIP_DWELL_MS - (nowMs - shownAtMs)
   return { clock: { text: pending, sinceMs, shownAtMs }, isShown: shownAtMs !== null, recheckInMs }
}

/** The pending text as the chip draws it: whole up to CHIP_FULL_LENGTH characters, else the last CHIP_TAIL_LENGTH
 *  starting on a word, so the chip never opens on half a word. */
export function chipTextOf(pending: string): ChipText {
   if (pending.length <= CHIP_FULL_LENGTH) return { isCut: false, text: pending }
   const tail = pending.slice(-CHIP_TAIL_LENGTH)
   const startsOnWord = /\s/.test(pending.charAt(pending.length - CHIP_TAIL_LENGTH - 1))
   const firstSpace = tail.indexOf(' ')
   return { isCut: true, text: startsOnWord || firstSpace < 0 ? tail : tail.slice(firstSpace + 1) }
}
