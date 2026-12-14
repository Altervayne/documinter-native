/*
 * The multi-step document writes App runs against the Binder backend, kept apart from App so each step's
 * failure has one meaning: a save that wrote is never reported as failed because a read after it failed, a
 * Save As never leaves a stray copy behind, and a session restore that could not read a document says so
 * instead of starting blank.
 */

// -- Utils Imports --
import { reportError } from './errors'
import { noteSavedTypstContent } from './typst/cardPreview/savedTypstContent'

// -- Type Imports --
import type { BinderBackend } from './binderBackend'
import type { BinderDocumentRecord, DocState } from '../types'
import type { DocPresentation, LoadedDocument } from './documentRecord'
import type { ErrorContext } from './errors'

// ####################
// # SAVE             #
// ####################

export interface SavedDocument {
   savedId: string
   /** The record just written, or null when it could not be read back (the write itself succeeded). */
   record:  BinderDocumentRecord | null
}

/** Writes a document, then reads back its record for the disk stamp. A failed write throws. A failed read
 *  after a good write is logged as degraded and returns `record: null`: the document is saved, only the stamp
 *  the watcher compares against is stale. A Typst save notes the content written, which the page-one capture
 *  matches its compile against. */
export async function saveAndReadBack(
   backend:      Pick<BinderBackend, 'saveDocument' | 'getDocumentRecord'>,
   state:        DocState,
   presentation: DocPresentation,
   existingId:   string | undefined,
   folderId:     string | undefined,
   context:      ErrorContext,
): Promise<SavedDocument> {
   const savedId = await backend.saveDocument(state, presentation, existingId, folderId)
   try {
      const record = await backend.getDocumentRecord(savedId)
      if (record !== null && state.kind === 'typst') {
         noteSavedTypstContent(savedId, { typst: state.typst, title: record.meta.title, updatedAt: record.updatedAt })
      }
      return { savedId, record }
   } catch (error) {
      reportError('document.save.sync', error, context, { kind: 'degraded' })
      return { savedId, record: null }
   }
}

// ####################
// # SAVE AS          #
// ####################

/** A Save As whose copy could not be filed in the chosen folder nor removed: it stays beside the original. */
export class SaveAsCopyLeftError extends Error {
   constructor(moveError: unknown, cleanupError: unknown) {
      const detail = moveError instanceof Error ? moveError.message : String(moveError)
      super(`The copy could not be moved, nor removed after: ${detail}`, { cause: cleanupError })
      this.name = 'SaveAsCopyLeftError'
   }
}

/** Duplicates `sourceId` and files the copy in `destinationFolderId`. When the move fails the copy is removed
 *  again, so a failed Save As leaves the Binder as it was; when that removal fails too, SaveAsCopyLeftError. */
export async function saveCopyToFolder(
   backend:             Pick<BinderBackend, 'duplicateDocument' | 'moveDocument' | 'deleteDocument' | 'getDocumentRecord'>,
   sourceId:            string,
   destinationFolderId: string,
   context:             ErrorContext,
): Promise<SavedDocument> {
   const copyId = await backend.duplicateDocument(sourceId)
   try {
      await backend.moveDocument(copyId, destinationFolderId)
   } catch (moveError) {
      try {
         await backend.deleteDocument(copyId)
      } catch (cleanupError) {
         throw new SaveAsCopyLeftError(moveError, cleanupError)
      }
      throw moveError
   }
   try {
      return { savedId: copyId, record: await backend.getDocumentRecord(copyId) }
   } catch (error) {
      reportError('document.save.sync', error, context, { kind: 'degraded' })
      return { savedId: copyId, record: null }
   }
}

// ####################
// # SESSION RESTORE  #
// ####################

export interface RestoredDocument {
   documentId: string
   loaded:     LoadedDocument
}

export interface SessionDocuments {
   /** The documents that loaded, in tab order. A document deleted since is left out silently. */
   restored: RestoredDocument[]
   /** The read failures, one per document that exists but could not be loaded. */
   failures: unknown[]
}

/** Loads the documents of the last session's tabs, one by one, so one unreadable document does not keep the
 *  others closed. Stops early (returning what it has) once `isCancelled` says so. */
export async function loadSessionDocuments(
   documentIds:  readonly string[],
   loadDocument: (id: string) => Promise<LoadedDocument | null>,
   isCancelled:  () => boolean,
): Promise<SessionDocuments> {
   const restored: RestoredDocument[] = []
   const failures: unknown[] = []
   for (const documentId of documentIds) {
      try {
         const loaded = await loadDocument(documentId)
         if (loaded !== null) restored.push({ documentId, loaded })
      } catch (error) {
         failures.push(error)
      }
      if (isCancelled()) break
   }
   return { restored, failures }
}
