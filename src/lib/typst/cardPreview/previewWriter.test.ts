import { beforeEach, describe, expect, it, vi } from 'vitest'

const reported = vi.hoisted(() => [] as unknown[])
vi.mock('../../errors', () => ({ reportError: (_operation: string, error: unknown) => { reported.push(error) } }))

import { createPreviewWriter, type PreviewStore } from './previewWriter'
import { MAX_PREVIEW_BYTES, PREVIEW_RENDER_VERSION, type PreviewCaptureRequest } from './cardPreview'
import type { BinderDocumentRecord, DocumentPreviewFacts } from '../../../types'

// The writer stores page one against the stored row, one capture at a time per document.

const SAVED_AT = '2026-03-01T10:00:00.000Z'
const LATER = '2026-03-01T11:00:00.000Z'
const PNG = new Uint8Array([137, 80, 78, 71])

interface FakeStore extends PreviewStore {
   rows:   Map<string, DocumentPreviewFacts>
   images: Map<string, Uint8Array | null>
   writes: string[]
   updatedAt: string
}

function fakeStore(): FakeStore {
   const rows = new Map<string, DocumentPreviewFacts>()
   const images = new Map<string, Uint8Array | null>()
   const writes: string[] = []
   const store: FakeStore = {
      rows, images, writes, updatedAt: SAVED_AT,
      getDocumentRecord: async id => (id === 'gone' ? null : { id, updatedAt: store.updatedAt, preview: rows.get(id) } as BinderDocumentRecord),
      writeDocumentPreview: async (id, facts, png) => {
         writes.push(png === undefined ? `facts ${id}` : `image ${id}`)
         rows.set(id, facts)
         if (png !== undefined) images.set(id, png)
         else if (!images.has(id)) images.set(id, null)
      },
      clearDocumentPreview: async id => {
         writes.push(`clear ${id}`)
         rows.delete(id)
         images.delete(id)
      },
   }
   return store
}

function request(overrides: Partial<PreviewCaptureRequest> = {}): PreviewCaptureRequest {
   return { documentId: 'doc-1', page: { hash: 'page-one', widthPt: 595, heightPt: 842 }, pageCount: 3, forUpdatedAt: SAVED_AT, ...overrides }
}

let store: FakeStore
let rendered: Array<{ pageHash: string; pixelsPerPt: number }>
const renderPng = async (pageHash: string, pixelsPerPt: number): Promise<Uint8Array> => {
   rendered.push({ pageHash, pixelsPerPt })
   return PNG
}

beforeEach(() => {
   store = fakeStore()
   rendered = []
   reported.length = 0
})

describe('createPreviewWriter', () => {
   it('renders page one at the preview density and stores it with its facts', async () => {
      await createPreviewWriter(store, renderPng).capture(request())

      expect(rendered).toEqual([{ pageHash: 'page-one', pixelsPerPt: 0.75 }])
      expect(store.images.get('doc-1')).toBe(PNG)
      expect(store.rows.get('doc-1')).toEqual({
         pageCount: 3, widthPt: 595, heightPt: 842, hash: 'page-one', forUpdatedAt: SAVED_AT, renderVersion: PREVIEW_RENDER_VERSION,
      })
   })

   it('writes nothing when page one, the count and the version are the ones stored', async () => {
      const writer = createPreviewWriter(store, renderPng)
      await writer.capture(request())
      store.writes.length = 0

      await writer.capture(request())

      expect(store.writes).toEqual([])
      expect(rendered).toHaveLength(1)
   })

   it('updates the page count alone, with no render, when page one did not change', async () => {
      const writer = createPreviewWriter(store, renderPng)
      await writer.capture(request())
      store.writes.length = 0

      await writer.capture(request({ pageCount: 51 }))

      expect(store.writes).toEqual(['facts doc-1'])
      expect(store.rows.get('doc-1')?.pageCount).toBe(51)
      expect(rendered).toHaveLength(1)
   })

   it('moves the disk version alone after a save that left page one as it was', async () => {
      const writer = createPreviewWriter(store, renderPng)
      await writer.capture(request())
      store.updatedAt = LATER
      store.writes.length = 0

      await writer.capture(request({ forUpdatedAt: LATER }))

      expect(store.writes).toEqual(['facts doc-1'])
      expect(store.rows.get('doc-1')?.forUpdatedAt).toBe(LATER)
   })

   it('skips a page the native side no longer holds, silently, and takes it on the next capture', async () => {
      let isEvicted = true
      const evicting = async (pageHash: string, pixelsPerPt: number): Promise<Uint8Array> => {
         if (isEvicted) throw 'no retained page has this hash'
         return renderPng(pageHash, pixelsPerPt)
      }
      const writer = createPreviewWriter(store, evicting)

      await writer.capture(request())
      expect(store.writes).toEqual([])
      expect(reported).toEqual([])

      isEvicted = false
      await writer.capture(request())
      expect(store.writes).toEqual(['image doc-1'])
   })

   it('reports any other render failure as degraded and stores nothing', async () => {
      const failing = async (): Promise<Uint8Array> => { throw 'page image too large' }
      await createPreviewWriter(store, failing).capture(request())

      expect(store.writes).toEqual([])
      expect(reported).toEqual(['page image too large'])
   })

   it('keeps a page one too large to encode with no image, dropping the older one', async () => {
      const writer = createPreviewWriter(store, renderPng)
      await writer.capture(request())
      const huge = async (): Promise<Uint8Array> => new Uint8Array(MAX_PREVIEW_BYTES + 1)
      store.writes.length = 0

      await createPreviewWriter(store, huge).capture(request({ page: { hash: 'heavy', widthPt: 595, heightPt: 842 } }))

      expect(store.writes).toEqual(['clear doc-1', 'facts doc-1'])
      expect(store.images.get('doc-1')).toBeNull()
      expect(store.rows.get('doc-1')?.hash).toBe('heavy')
   })

   it('stores nothing for a document gone from the Binder, or one with a newer version on disk', async () => {
      const writer = createPreviewWriter(store, renderPng)
      await writer.capture(request({ documentId: 'gone' }))
      store.updatedAt = LATER
      await writer.capture(request())

      expect(store.writes).toEqual([])
      expect(rendered).toEqual([])
   })

   it('runs one capture at a time per document, and only the newest of those waiting', async () => {
      let release: () => void = () => {}
      const held = new Promise<void>(resolve => { release = resolve })
      const slow = async (pageHash: string, pixelsPerPt: number): Promise<Uint8Array> => {
         if (pageHash === 'first') await held
         return renderPng(pageHash, pixelsPerPt)
      }
      const writer = createPreviewWriter(store, slow)

      const first = writer.capture(request({ page: { hash: 'first', widthPt: 595, heightPt: 842 } }))
      await Promise.resolve()
      void writer.capture(request({ page: { hash: 'second', widthPt: 595, heightPt: 842 } }))
      const third = writer.capture(request({ page: { hash: 'third', widthPt: 595, heightPt: 842 } }))
      release()
      await Promise.all([first, third])

      expect(rendered.map(entry => entry.pageHash)).toEqual(['first', 'third'])
      expect(store.rows.get('doc-1')?.hash).toBe('third')
   })

   it('never rejects when the storage fails', async () => {
      const broken: PreviewStore = { ...store, writeDocumentPreview: async () => { throw new Error('disk full') } }
      await expect(createPreviewWriter(broken, renderPng).capture(request())).resolves.toBeUndefined()
      expect(reported).toHaveLength(1)
   })
})
