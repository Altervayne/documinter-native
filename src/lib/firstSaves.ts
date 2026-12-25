/*
 * The first save of each tab: the one that gives it its file. A save asked for meanwhile waits for it, and writes to
 * the file it made instead of making a second one, also before the tab carries the id.
 */

// -- Type Imports --
import type { SavedDocument } from './documentPersistence'

export interface FirstSaves {
   /** Follows a tab's first save, and hands it back. */
   track:   (tabKey: string, save: Promise<SavedDocument>) => Promise<SavedDocument>
   /** Resolves once the tab's first save under way is over, failed or not; null at once when there is none. */
   landing: (tabKey: string) => Promise<void> | null
   /** The id the tab's first save gave, null before one landed. */
   idOf:    (tabKey: string) => string | null
   /** The tab has no file any more: its next save is a first one again. */
   forget:  (tabKey: string) => void
}

export function createFirstSaves(): FirstSaves {
   const underWay = new Map<string, Promise<void>>()
   const ids = new Map<string, string>()
   return {
      track: (tabKey, save) => {
         underWay.set(tabKey, save.then(
            ({ savedId }) => { underWay.delete(tabKey); ids.set(tabKey, savedId) },
            () => { underWay.delete(tabKey) },
         ))
         return save
      },
      landing: tabKey => underWay.get(tabKey) ?? null,
      idOf:    tabKey => ids.get(tabKey) ?? null,
      forget:  tabKey => { ids.delete(tabKey) },
   }
}
