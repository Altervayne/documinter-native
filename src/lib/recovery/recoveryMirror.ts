/*
 * A read-only mirror of the open documents, refreshed after every commit, for the moment the app itself
 * crashes: the root boundary sits above App, so App's state is gone by the time it renders, and this copy
 * is what it writes to the recovery copies. App never reads it back, so it is never a second source of
 * truth. The documents are the app's immutable state objects, so mirroring them costs a reference each.
 *
 * Each document also carries how many edits it took since it was last in sync with the disk, for "3
 * changes since 14:12". An edit is a commit that changed its content; a save or a reload (the disk stamp
 * moves) starts the count again.
 */

// -- Type Imports --
import type { OpenDocument } from '../../types'

// ####################
// # TYPES            #
// ####################

export interface MirroredDocument {
   document:    OpenDocument
   /** Content edits since the document was last in sync with the disk (or since it opened, never saved). */
   changeCount: number
}

// ####################
// # ADVANCE          #
// ####################

/** True when the two versions of a tab hold different content (a reference changed). */
function contentChanged(previous: OpenDocument, next: OpenDocument): boolean {
   if (previous.kind !== next.kind || previous.meta !== next.meta) return true
   if (previous.docTheme !== next.docTheme || previous.docAccent !== next.docAccent) return true
   if (previous.kind === 'typst' && next.kind === 'typst') return previous.typst !== next.typst
   if (previous.kind === 'documint' && next.kind === 'documint') {
      return previous.sections !== next.sections || previous.presentation !== next.presentation || previous.format !== next.format
   }
   return true
}

/** The mirror after a commit of `documents`. Tabs that closed drop out. */
export function advanceMirror(previous: readonly MirroredDocument[], documents: readonly OpenDocument[]): MirroredDocument[] {
   const byTab = new Map(previous.map(mirrored => [mirrored.document.tabKey, mirrored]))
   return documents.map(document => {
      const held = byTab.get(document.tabKey)
      if (held === undefined || held.document.syncedUpdatedAt !== document.syncedUpdatedAt) {
         return { document, changeCount: 0 }
      }
      return { document, changeCount: held.changeCount + (contentChanged(held.document, document) ? 1 : 0) }
   })
}

// ####################
// # THE MIRROR       #
// ####################

let mirror: readonly MirroredDocument[] = []

/** Mirrors the open documents as just committed. An empty list clears the mirror (App unmounting). */
export function publishOpenDocuments(documents: readonly OpenDocument[]): void {
   mirror = advanceMirror(mirror, documents)
}

export function mirroredDocuments(): readonly MirroredDocument[] {
   return mirror
}

/** The edits since the last save of the tab, as of the last commit; 0 for a tab not mirrored yet. */
export function mirroredChangeCount(tabKey: string): number {
   return mirror.find(mirrored => mirrored.document.tabKey === tabKey)?.changeCount ?? 0
}
