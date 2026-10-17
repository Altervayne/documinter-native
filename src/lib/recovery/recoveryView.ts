/*
 * What the recovery screens show, read from the recovery state: the bar under the tab strip for the active
 * tab, the mark on each tab holding a copy, and the rows of the Recovery copies section. Pure, so the bar's
 * choice between offering, asking and saying it is done is tested without the app.
 */

// -- Utils Imports --
import { isSameBinderPath } from '../filesystem/binderPaths'
import { binderNameFromPath } from '../native/binderRegistry'
import { copyForTab, tabContent } from './recoveryOffer'

// -- Type Imports --
import type { OpenDocument } from '../../types'
import type { KnownBinder } from '../native/binderRegistry'
import type { CopyStanding, KeptCopy } from './recoveryOffer'

// ####################
// # TYPES            #
// ####################

/** The bar of a tab whose restore went in: shown until the next edit or its close button. */
export interface RestoredBar {
   name:        string
   changeCount: number
   /** The restored content reference; another one means the writer edited since. */
   content:     unknown
}

/** The recovery state the screens read. */
export interface RecoveryViewState {
   kept:         readonly KeptCopy[]
   /** Tabs holding a copy itself (a never-saved document, a file no longer in the Binder), by tab key. */
   reopenedFrom: Readonly<Record<string, string>>
   /** Read-only tabs showing a copy to compare, by tab key. */
   copyTabs:     Readonly<Record<string, string>>
   restoredBars: Readonly<Record<string, RestoredBar>>
   /** The copy whose bar asks before discarding it. */
   confirming:   string | null
   /** Copies whose bar was put away with Decide later. */
   later:        ReadonlySet<string>
}

export type RecoveryBarModel =
   /** A file tab: Restore, Show the copy, Discard. `fileNewer` is set when the file was saved after the copy. */
   | { kind: 'offer'; name: string; writtenAt: number; changeCount: number; fileNewer: { savedAt: number | null } | null }
   /** A tab holding a copy itself: Save to the Binder, Discard. */
   | { kind: 'draft'; name: string; writtenAt: number; gone: boolean }
   | { kind: 'confirm'; name: string; changeCount: number; draft: boolean }
   | { kind: 'restored'; changeCount: number }
   /** The read-only tab showing a copy: Use this version, Close. */
   | { kind: 'copy'; name: string; title: string; writtenAt: number }

export interface CopyRow {
   name:        string
   title:       string
   standing:    CopyStanding
   writtenAt:   number
   changeCount: number
   lastSavedAt: number | null
   /** Another Binder's copy: that Binder's path and name. */
   binder:      { path: string; name: string } | null
}

// ####################
// # BAR              #
// ####################

/** The changes a copy adds: a copy of unsaved work holds at least one. */
export function copyChangeCount(kept: KeptCopy): number {
   return Math.max(1, kept.copy.changeCount)
}

function parsedTime(iso: string | null): number | null {
   if (iso === null) return null
   const time = Date.parse(iso)
   return Number.isNaN(time) ? null : time
}

/** The bar a tab shows, or null. */
export function recoveryBarFor(tab: OpenDocument, state: RecoveryViewState): RecoveryBarModel | null {
   const shownCopy = state.copyTabs[tab.tabKey]
   if (shownCopy !== undefined) {
      const kept = state.kept.find(candidate => candidate.name === shownCopy)
      if (kept === undefined) return null
      return { kind: 'copy', name: kept.name, title: kept.copy.title, writtenAt: parsedTime(kept.copy.writtenAt) ?? 0 }
   }
   const restored = state.restoredBars[tab.tabKey]
   if (restored !== undefined && tabContent(tab) === restored.content) return { kind: 'restored', changeCount: restored.changeCount }
   const held = copyForTab(tab, state.kept, state.reopenedFrom)
   if (held === null) return null
   const draft = state.reopenedFrom[tab.tabKey] !== undefined
   if (state.confirming === held.name) return { kind: 'confirm', name: held.name, changeCount: copyChangeCount(held), draft }
   if (state.later.has(held.name)) return null
   const writtenAt = parsedTime(held.copy.writtenAt) ?? 0
   if (draft) return { kind: 'draft', name: held.name, writtenAt, gone: held.standing.state === 'gone' }
   return {
      kind:        'offer',
      name:        held.name,
      writtenAt,
      changeCount: copyChangeCount(held),
      fileNewer:   held.standing.state === 'file-newer' ? { savedAt: held.standing.fileSavedAt } : null,
   }
}

/** The tabs holding a copy that waits: marked in the tab strip. A tab whose restore just went in is not. */
export function tabsHoldingCopy(tabs: readonly OpenDocument[], state: RecoveryViewState): Set<string> {
   const marked = new Set<string>()
   for (const tab of tabs) {
      if (state.copyTabs[tab.tabKey] !== undefined) continue
      if (copyForTab(tab, state.kept, state.reopenedFrom) === null) continue
      if (recoveryBarFor(tab, state)?.kind === 'restored') continue
      marked.add(tab.tabKey)
   }
   return marked
}

// ####################
// # WINDOW           #
// ####################

/** The window's rows: this Binder's copies, then the other Binders', each newest first. */
export function copyRows(
   kept:       readonly KeptCopy[],
   known:      readonly KnownBinder[],
   ignoreCase: boolean,
): { here: CopyRow[]; elsewhere: CopyRow[] } {
   const here: CopyRow[] = []
   const elsewhere: CopyRow[] = []
   for (const candidate of kept) {
      const { copy, standing } = candidate
      const binderPath = standing.state === 'elsewhere' ? copy.binderPath : null
      const row: CopyRow = {
         name:        candidate.name,
         title:       copy.title,
         standing,
         writtenAt:   parsedTime(copy.writtenAt) ?? 0,
         changeCount: copyChangeCount(candidate),
         lastSavedAt: parsedTime(copy.lastSavedAt),
         binder:      binderPath === null ? null : {
            path: binderPath,
            name: known.find(binder => isSameBinderPath(binder.path, binderPath, ignoreCase))?.name ?? binderNameFromPath(binderPath),
         },
      }
      if (row.binder === null) here.push(row)
      else elsewhere.push(row)
   }
   return { here, elsewhere }
}
