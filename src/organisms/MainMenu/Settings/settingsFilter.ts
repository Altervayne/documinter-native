/*
 * The filter a search puts on the Settings categories: which rows they draw and which words to mark in their labels.
 * With no filter (`ids` null) a category draws every row, with its group titles.
 */

// -- Type Imports --
import type { SettingsRowId } from './settingsIndex'

export interface SettingsFilter {
   ids:   ReadonlySet<SettingsRowId> | null
   query: string
}

export const SHOW_ALL: SettingsFilter = { ids: null, query: '' }

export function isShown(filter: SettingsFilter, id: SettingsRowId): boolean {
   return filter.ids === null || filter.ids.has(id)
}
