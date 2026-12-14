/*
 * The Typst content each document's last save in this session wrote, with the disk version it became. A tab can read
 * as saved while it already holds a newer edit (an edit made during the save's write), so the page-one capture asks
 * this, not the tab, which content is on disk.
 */

// -- Type Imports --
import type { TypstDocument } from '../model/types'

/** One save's Typst content: the document object written, the title the file holds, and its disk version. */
export interface SavedTypstContent {
   typst:     TypstDocument
   title:     string
   updatedAt: string
}

const savedByDocument = new Map<string, SavedTypstContent>()

/** Notes what a save of document `documentId` wrote. */
export function noteSavedTypstContent(documentId: string, saved: SavedTypstContent): void {
   savedByDocument.set(documentId, saved)
}

/** What the last save of `documentId` in this session wrote, or null when it was not saved since the app started. */
export function savedTypstContentOf(documentId: string): SavedTypstContent | null {
   return savedByDocument.get(documentId) ?? null
}

/** Forgets every save noted, for a test. */
export function clearSavedTypstContent(): void {
   savedByDocument.clear()
}
