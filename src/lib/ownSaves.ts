/*
 * The saves this app makes of its open documents, by document id. The Binder may tell of a change while one is between
 * its write and its return, when the tab does not carry the new date yet: asking here tells that save from a change
 * made by another program.
 */

// -- Type Imports --
import type { SavedDocument } from './documentPersistence'

export interface OwnSaves {
   /** Follows a save of an existing document, and hands it back. */
   track:   (documentId: string | null, save: Promise<SavedDocument>) => Promise<SavedDocument>
   /** Resolves once no save of the document is under way, failed or not. */
   settled: (documentId: string) => Promise<void>
   /** Whether the last save of the document wrote this date. */
   isOwn:   (documentId: string, updatedAt: string) => boolean
}

export function createOwnSaves(): OwnSaves {
   const underWay = new Map<string, Promise<unknown>>()
   const written = new Map<string, string>()
   return {
      track: (documentId, save) => {
         if (documentId === null) return save
         const followed = save.then(({ record }) => { if (record !== null) written.set(documentId, record.updatedAt) }, () => {})
         const all = Promise.all([underWay.get(documentId), followed])
         underWay.set(documentId, all)
         void all.then(() => { if (underWay.get(documentId) === all) underWay.delete(documentId) })
         return save
      },
      settled: async documentId => {
         while (underWay.has(documentId)) await underWay.get(documentId)
      },
      isOwn: (documentId, updatedAt) => written.get(documentId) === updatedAt,
   }
}
