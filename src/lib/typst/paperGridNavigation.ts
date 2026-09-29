/*
 * The paper grid's layout and keyboard. Five columns; each row lists its groups, a header over its cards, and a row
 * with fewer cards leaves its last cells empty. Custom is not a standard paper, so it is its own last row, one wide
 * card. The keyboard reads the grid in this order: Left and Right in reading order, Up and Down in the same column
 * (Down from the last paper row goes to Custom, Up from Custom back to the column it came from), Home and End the
 * first and last card, and a letter jumps to the next paper whose name starts with it.
 */

// -- Type Imports --
import type { NamedPaper } from './model/types'
import type { PaperChoiceId, PaperGroup } from './paperCatalog'

// #########
// # TYPES #
// #########

export interface PaperGridGroup {
   group:  PaperGroup
   papers: readonly NamedPaper[]
}

/** A row of paper cards, or the Custom row. */
export type PaperGridRow = { kind: 'papers'; groups: readonly PaperGridGroup[] } | { kind: 'custom' }

/** Where the keyboard ring sits, and the column it left when it went down to the Custom row. */
export interface PaperGridFocus {
   id:      PaperChoiceId
   column?: number
}

export type PaperGridKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'

// #############
// # CONSTANTS #
// #############

export const PAPER_GRID_COLUMNS = 5

export const PAPER_GRID_ROWS: readonly PaperGridRow[] = [
   { kind: 'papers', groups: [{ group: 'iso', papers: ['a3', 'a4', 'a5', 'a6', 'iso-b5'] }] },
   { kind: 'papers', groups: [{ group: 'us', papers: ['us-letter', 'us-legal', 'us-tabloid', 'us-executive'] }] },
   { kind: 'papers', groups: [
      { group: 'presentation', papers: ['presentation-16-9', 'presentation-4-3'] },
      { group: 'envelopes', papers: ['dl', 'iso-c5', 'eu-business-card'] },
   ] },
   { kind: 'custom' },
]

// ###########
// # HELPERS #
// ###########

export function rowCards(row: PaperGridRow): readonly PaperChoiceId[] {
   return row.kind === 'custom' ? ['custom'] : row.groups.flatMap(group => group.papers)
}

/** Every card in reading order. */
export const PAPER_CARD_ORDER: readonly PaperChoiceId[] = PAPER_GRID_ROWS.flatMap(rowCards)

function positionOf(id: PaperChoiceId): { row: number; column: number } {
   for (let row = 0; row < PAPER_GRID_ROWS.length; row++) {
      const column = rowCards(PAPER_GRID_ROWS[row]).indexOf(id)
      if (column !== -1) return { row, column }
   }
   return { row: 0, column: 0 }
}

// ##############
// # PUBLIC API #
// ##############

/** Where the ring goes from `focus` on `key`; it stops at the grid's edges. */
export function movePaperFocus(focus: PaperGridFocus, key: PaperGridKey): PaperGridFocus {
   const last = PAPER_CARD_ORDER.length - 1
   switch (key) {
      case 'Home': return { id: PAPER_CARD_ORDER[0] }
      case 'End':  return { id: PAPER_CARD_ORDER[last] }
      case 'ArrowLeft':
      case 'ArrowRight': {
         const index = PAPER_CARD_ORDER.indexOf(focus.id) + (key === 'ArrowRight' ? 1 : -1)
         return { id: PAPER_CARD_ORDER[Math.max(0, Math.min(last, index))] }
      }
      case 'ArrowUp':
      case 'ArrowDown': {
         const { row, column } = positionOf(focus.id)
         const nextRow = Math.max(0, Math.min(PAPER_GRID_ROWS.length - 1, row + (key === 'ArrowDown' ? 1 : -1)))
         if (nextRow === row) return focus
         const cards = rowCards(PAPER_GRID_ROWS[nextRow])
         // A one-card row keeps the column the ring came from, for the way back.
         const fromColumn = rowCards(PAPER_GRID_ROWS[row]).length === 1 ? focus.column ?? column : column
         const id = cards[Math.min(fromColumn, cards.length - 1)]
         return cards.length === 1 ? { id, column: fromColumn } : { id }
      }
   }
}

/** The card a type-ahead `query` lands on from `current`, or null for no match. A run of one repeated letter cycles
 *  through the names starting with it (B, B: B5 then Business card); a longer query refines the current match
 *  (A, 4: A4), so its search includes the current card. */
export function typeAheadPaper(query: string, current: PaperChoiceId, nameOf: (id: PaperChoiceId) => string): PaperChoiceId | null {
   const text = query.toLocaleLowerCase()
   const isRepeat = [...text].every(letter => letter === text[0])
   const needle = isRepeat ? text[0] : text
   const start = PAPER_CARD_ORDER.indexOf(current)
   for (let step = isRepeat ? 1 : 0; step <= PAPER_CARD_ORDER.length; step++) {
      const candidate = PAPER_CARD_ORDER[(start + step) % PAPER_CARD_ORDER.length]
      if (nameOf(candidate).toLocaleLowerCase().startsWith(needle)) return candidate
   }
   return null
}
