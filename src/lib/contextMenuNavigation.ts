/*
 * The pure rules of a context menu's focus: which rows take it, how the arrows, Home, End and a letter move it,
 * how a segmented row steps, and which submenus a path of ids opens. Rows are found by key (an entry's id, else
 * its position), so a focus or an open submenu survives a caller rebuilding its entries on every render.
 */

// -- Type Imports --
import type {
   ContextMenuEntry, ContextMenuItem, ContextMenuSegmentedEntry, ContextMenuSubmenuEntry,
} from '../molecules/ContextMenu'

// #########
// # TYPES #
// #########

/** The focused row: its menu level (0 is the menu, 1 its open submenu...) and its row key. */
export interface MenuFocus {
   level: number
   key:   string
}

/** The menu and each open submenu's entries, outermost first, with the ids that opened them. */
export interface OpenMenuLevels {
   levels: ContextMenuEntry[][]
   path:   string[]
}

// ###########
// # ENTRIES #
// ###########

export function isMenuItem(entry: ContextMenuEntry): entry is ContextMenuItem {
   return !('type' in entry)
}

export function isSubmenuEntry(entry: ContextMenuEntry): entry is ContextMenuSubmenuEntry {
   return 'type' in entry && entry.type === 'submenu'
}

export function isSegmentedEntry(entry: ContextMenuEntry): entry is ContextMenuSegmentedEntry {
   return 'type' in entry && entry.type === 'segmented'
}

/** The key a row is found by: its id when it has one, else its position in its level. */
export function rowKeyOf(entry: ContextMenuEntry, index: number): string {
   if ((isMenuItem(entry) || isSubmenuEntry(entry)) && entry.id !== undefined) return entry.id
   return `@${index}`
}

export function indexOfRowKey(entries: readonly ContextMenuEntry[], key: string): number {
   return entries.findIndex((entry, index) => rowKeyOf(entry, index) === key)
}

/** Enabled items and submenu rows, and every segmented row. */
export function isFocusableEntry(entry: ContextMenuEntry): boolean {
   if (isMenuItem(entry) || isSubmenuEntry(entry)) return entry.disabled !== true
   return isSegmentedEntry(entry)
}

// #########
// # FOCUS #
// #########

/**
 * The next focusable row after `current` in `direction`, wrapping. From no focus (-1) it is the first row going
 * down and the last going up. Null when the level has no focusable row.
 */
export function stepFocus(entries: readonly ContextMenuEntry[], current: number, direction: 1 | -1): number | null {
   const count = entries.length
   const start = current >= 0 ? current : direction === 1 ? -1 : count
   for (let step = 1; step <= count; step++) {
      const index = ((start + direction * step) % count + count) % count
      if (isFocusableEntry(entries[index])) return index
   }
   return null
}

/**
 * The next enabled item or submenu row after `current` whose label starts with `letter`, wrapping, so pressing the
 * same letter again walks the rows that share it. Accents and case are ignored ("e" reaches "Edit").
 */
export function letterFocus(entries: readonly ContextMenuEntry[], current: number, letter: string): number | null {
   const count = entries.length
   for (let step = 1; step <= count; step++) {
      const index = ((current + step) % count + count) % count
      const entry = entries[index]
      if (!(isMenuItem(entry) || isSubmenuEntry(entry)) || entry.disabled === true) continue
      const initial = entry.label.trimStart().charAt(0)
      if (initial !== '' && initial.localeCompare(letter, undefined, { sensitivity: 'base' }) === 0) return index
   }
   return null
}

/** The segmented row's value one option over, held at the ends; null when it would not change. */
export function stepSegmented(entry: ContextMenuSegmentedEntry, direction: 1 | -1): string | null {
   const at = entry.options.findIndex(option => option.value === entry.value)
   const next = Math.max(0, Math.min(entry.options.length - 1, at + direction))
   if (next === at || entry.options.length === 0) return null
   return entry.options[next].value
}

// ############
// # SUBMENUS #
// ############

/** The levels a path of submenu ids opens. The path stops at the first id its level no longer offers enabled. */
export function openMenuLevels(entries: ContextMenuEntry[], path: readonly string[]): OpenMenuLevels {
   const levels = [entries]
   const open: string[] = []
   for (const id of path) {
      const parent = levels[levels.length - 1].find(
         (entry): entry is ContextMenuSubmenuEntry => isSubmenuEntry(entry) && entry.id === id && entry.disabled !== true,
      )
      if (parent === undefined) break
      open.push(id)
      levels.push(parent.entries)
   }
   return { levels, path: open }
}
