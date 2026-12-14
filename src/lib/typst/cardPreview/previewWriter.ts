/*
 * Stores the page one a capture asks for, one capture at a time per document: a capture asked while another runs for
 * the same document waits, and only the newest one waiting runs, so a file and a row of two captures never
 * interleave. A capture never touches the document itself: no `.mint` write, no `updatedAt` bump.
 */

// -- Lib Imports --
import { reportError } from '../../errors'
import { readPagePng } from '../templateLibrary/templateThumbnail'
import { MAX_PREVIEW_BYTES, previewFactsOf, previewPixelsPerPt, previewWriteOf, type PreviewCaptureRequest } from './cardPreview'

// -- Type Imports --
import type { BinderBackend } from '../../binderBackend'

/** The Binder storage a capture reads and writes. */
export type PreviewStore = Pick<BinderBackend, 'getDocumentRecord' | 'writeDocumentPreview' | 'clearDocumentPreview'>

/** Renders a retained page as PNG bytes; throws when the page is no longer retained. */
export type PagePngRenderer = (pageHash: string, pixelsPerPt: number) => Promise<Uint8Array>

export interface PreviewWriter {
   /** Stores the capture once the ones before it for the same document are done. Never rejects. */
   capture: (request: PreviewCaptureRequest) => Promise<void>
}

// The native answer for a page a newer compile pushed out of the retained store (typst_pages.rs).
const EVICTED_PAGE_MESSAGE = 'no retained page has this hash'

/** A writer over `store`. */
export function createPreviewWriter(store: PreviewStore, renderPng: PagePngRenderer = readPagePng): PreviewWriter {
   const running = new Map<string, Promise<void>>()
   const waiting = new Map<string, PreviewCaptureRequest>()

   // The last look for a waiting capture and the release of the document's slot run in one step, so a capture asked
   // in between is never left waiting with nothing to run it.
   async function drain(documentId: string): Promise<void> {
      for (let next = waiting.get(documentId); next !== undefined; next = waiting.get(documentId)) {
         waiting.delete(documentId)
         try {
            await storeCapture(next)
         } catch (error) {
            reportError('typst.page-image', error, { documentKind: 'typst', target: 'png' }, { kind: 'degraded' })
         }
      }
      running.delete(documentId)
   }

   async function storeCapture(request: PreviewCaptureRequest): Promise<void> {
      const record = await store.getDocumentRecord(request.documentId)
      // Gone from the Binder, or a newer version is on disk already: that version's own capture follows.
      if (record === null || record.updatedAt > request.forUpdatedAt) return
      const facts = previewFactsOf(request)
      const write = previewWriteOf(record.preview, facts)
      if (write === 'none') return
      if (write === 'facts') {
         await store.writeDocumentPreview(request.documentId, facts)
         return
      }
      const pixelsPerPt = previewPixelsPerPt(request.page)
      const png = pixelsPerPt === null ? null : await renderedOrSkipped(request.page.hash, pixelsPerPt)
      if (png === undefined) return
      if (png !== null && png.byteLength <= MAX_PREVIEW_BYTES) {
         await store.writeDocumentPreview(request.documentId, facts, png)
         return
      }
      // Kept with no image: the old one goes, then a fresh row that names none.
      if (record.preview !== undefined) await store.clearDocumentPreview(request.documentId)
      await store.writeDocumentPreview(request.documentId, facts)
   }

   /** The page's PNG, or undefined when the page is no longer retained: skipped, and the next settled compile tries
    *  again. */
   async function renderedOrSkipped(pageHash: string, pixelsPerPt: number): Promise<Uint8Array | undefined> {
      try {
         return await renderPng(pageHash, pixelsPerPt)
      } catch (error) {
         if (String(error) !== EVICTED_PAGE_MESSAGE) reportError('typst.page-image', error, { documentKind: 'typst', target: 'png' }, { kind: 'degraded' })
         return undefined
      }
   }

   return {
      capture: request => {
         waiting.set(request.documentId, request)
         const current = running.get(request.documentId)
         if (current !== undefined) return current
         const run = drain(request.documentId)
         running.set(request.documentId, run)
         return run
      },
   }
}

const writers = new WeakMap<PreviewStore, PreviewWriter>()

/** The one writer of a Binder's storage, so every capture of a document goes through the same queue. */
export function previewWriterFor(store: PreviewStore): PreviewWriter {
   const existing = writers.get(store)
   if (existing !== undefined) return existing
   const writer = createPreviewWriter(store)
   writers.set(store, writer)
   return writer
}
