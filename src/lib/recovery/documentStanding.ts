/*
 * Where an open document stands against the disk, in the terms the crash screens use: saved at a time,
 * unsaved changes since a time, or never saved. A blank scratch tab has nothing to lose and no standing.
 */

// -- Utils Imports --
import { isEmptyDocument } from '../document'

// -- Type Imports --
import type { MirroredDocument } from './recoveryMirror'

// ####################
// # TYPES            #
// ####################

export type DocumentStanding =
   | { state: 'saved'; savedAt: number | null }
   | { state: 'unsaved'; savedAt: number | null; changeCount: number }
   | { state: 'never-saved' }

// ####################
// # STANDING         #
// ####################

/** Epoch milliseconds of the disk version a tab is in sync with, or null. */
export function lastSavedAt(syncedUpdatedAt: string | null): number | null {
   if (syncedUpdatedAt === null) return null
   const parsed = Date.parse(syncedUpdatedAt)
   return Number.isNaN(parsed) ? null : parsed
}

/** The standing of a mirrored tab, or null for a blank scratch tab. An unsaved tab counts at least one
 *  change: its status says it differs from the disk even when no edit was mirrored yet. */
export function standingOf({ document, changeCount }: MirroredDocument): DocumentStanding | null {
   if (document.documentId === null) return isEmptyDocument(document) ? null : { state: 'never-saved' }
   const savedAt = lastSavedAt(document.syncedUpdatedAt)
   if (document.saveStatus === 'clean' || document.saveStatus === 'saved') return { state: 'saved', savedAt }
   return { state: 'unsaved', savedAt, changeCount: Math.max(1, changeCount) }
}

/** True when the standing has work only memory holds. */
export function hasUnsavedWork(standing: DocumentStanding | null): boolean {
   return standing !== null && standing.state !== 'saved'
}

/** `hh:mm` of `at` on the local clock. */
export function clockTime(at: number): string {
   const date = new Date(at)
   return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
