/*
 * The search shared by the Binder list and the header switcher: a Binder matches when its name or its path holds
 * the query, letter case ignored. The highlight moves with the arrow keys and wraps at both ends.
 */

// -- Type Imports --
import type { KnownBinder } from './binderRegistry'

/** The Binder list shows its search field from this many Binders; the switcher always shows one. */
export const BINDER_SEARCH_THRESHOLD = 6

/** The Binders whose name or path holds `query`, in the order given. A blank query keeps them all. */
export function filterBinders<Entry extends Pick<KnownBinder, 'name' | 'path'>>(entries: readonly Entry[], query: string): Entry[] {
   const needle = query.trim().toLowerCase()
   if (needle === '') return [...entries]
   return entries.filter(entry => entry.name.toLowerCase().includes(needle) || entry.path.toLowerCase().includes(needle))
}

/** Where `query` sits in `text`, letter case ignored, or null when it does not. */
export function matchRange(text: string, query: string): { start: number; end: number } | null {
   const needle = query.trim().toLowerCase()
   if (needle === '') return null
   const start = text.toLowerCase().indexOf(needle)
   return start === -1 ? null : { start, end: start + needle.length }
}

/** The next highlighted row after an arrow key, wrapping; -1 with no row. */
export function stepHighlight(index: number, count: number, direction: 1 | -1): number {
   if (count === 0) return -1
   if (index < 0 || index >= count) return direction === 1 ? 0 : count - 1
   return (index + direction + count) % count
}
