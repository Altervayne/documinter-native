import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { DocumentPreviewFacts } from '../../types'

import minimalMint from './fixtures/documint-minimal.mint?raw'
import { buildMintFile, serializeMint } from './mintFile'
import { buildTypstFixture } from '../typst/model/fixtures'
import { createPreviewWriter } from '../typst/cardPreview/previewWriter'

// A Binder with Notes.mint already indexed. The disk keeps bytes and logs write order, and the index is a small
// in-memory one with a previews table, so the preview storage runs without Tauri.

const ROOT = 'C:/Binder'
const PREVIEWS = `${ROOT}/.documinter/previews`

const disk = vi.hoisted(() => ({
   files:   new Map<string, Uint8Array>(),
   texts:   new Map<string, string>(),
   events:  [] as string[],
   failRename: false,
}))

const indexState = vi.hoisted(() => ({
   documents: new Map<string, { record: Record<string, unknown>; path: string }>(),
   previews:  new Map<string, { facts: Record<string, unknown>; bytes: number }>(),
}))

const names = (directory: string): Array<{ name: string; isFile: boolean; isDirectory: boolean; isSymlink: boolean }> => {
   const prefix = `${directory}/`
   const found = new Map<string, { name: string; isFile: boolean; isDirectory: boolean; isSymlink: boolean }>()
   for (const path of [...disk.files.keys(), ...disk.texts.keys()]) {
      if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/')) {
         const name = path.slice(prefix.length)
         found.set(name, { name, isFile: true, isDirectory: false, isSymlink: false })
      }
   }
   return [...found.values()]
}

vi.mock('@tauri-apps/plugin-fs', () => ({
   mkdir:         vi.fn(async () => undefined),
   readDir:       vi.fn(async (path: string) => names(path)),
   readTextFile:  vi.fn(async (path: string) => {
      const text = disk.texts.get(path)
      if (text === undefined) throw 'not found'
      return text
   }),
   readFile:      vi.fn(async (path: string) => {
      const bytes = disk.files.get(path)
      if (bytes === undefined) throw 'not found'
      return bytes
   }),
   writeTextFile: vi.fn(async (path: string, text: string) => { disk.texts.set(path, text) }),
   writeFile:     vi.fn(async (path: string, bytes: Uint8Array) => { disk.events.push(`write ${path}`); disk.files.set(path, bytes) }),
   remove:        vi.fn(async (path: string) => { disk.files.delete(path); disk.texts.delete(path); disk.events.push(`remove ${path}`) }),
   rename:        vi.fn(async (from: string, to: string) => {
      if (disk.failRename) throw 'rename failed'
      disk.events.push(`rename ${to}`)
      const bytes = disk.files.get(from)
      if (bytes !== undefined) { disk.files.delete(from); disk.files.set(to, bytes) }
   }),
   exists:        vi.fn(async (path: string) => path === ROOT || disk.files.has(path) || disk.texts.has(path)),
   watch:         vi.fn(async () => () => {}),
}))

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => undefined) }))

const joined = (id: string): Record<string, unknown> | null => {
   const entry = indexState.documents.get(id)
   if (!entry) return null
   const preview = indexState.previews.get(id)
   return { ...entry.record, preview: preview?.facts }
}

vi.mock('./documentIndex', () => ({
   DocumentIndex: {
      open: vi.fn(async () => ({
         queryDocuments:  vi.fn(async () => [...indexState.documents.keys()].map(joined)),
         getPathById:     vi.fn(async (id: string) => indexState.documents.get(id)?.path ?? null),
         getDocumentById: vi.fn(async (id: string) => joined(id)),
         touchLastOpened: vi.fn(async () => undefined),
         getAllFolders:   vi.fn(async () => []),
         getFolderChildren: vi.fn(async () => []),
         replaceContents: vi.fn(async (_folders: unknown, documents: Array<{ record: Record<string, unknown>; path: string }>) => {
            indexState.documents.clear()
            for (const { record, path } of documents) indexState.documents.set(String(record.id), { record, path })
         }),
         upsertFolder:    vi.fn(async () => undefined),
         upsertDocument:  vi.fn(async (record: Record<string, unknown>, path: string) => { indexState.documents.set(String(record.id), { record, path }) }),
         deleteDocument:  vi.fn(async (id: string) => { indexState.documents.delete(id); indexState.previews.delete(id) }),
         upsertPreview:   vi.fn(async (id: string, facts: Record<string, unknown>, bytes?: number) => {
            disk.events.push(`row ${id}`)
            indexState.previews.set(id, { facts, bytes: bytes ?? indexState.previews.get(id)?.bytes ?? 0 })
         }),
         deletePreview:   vi.fn(async (id: string) => { indexState.previews.delete(id) }),
         listPreviews:    vi.fn(async () => [...indexState.previews].map(([id, entry]) => ({ id, bytes: entry.bytes }))),
         deleteOrphanPreviews: vi.fn(async () => {
            for (const id of [...indexState.previews.keys()]) if (!indexState.documents.has(id)) indexState.previews.delete(id)
         }),
         close:           vi.fn(async () => undefined),
      })),
   },
}))

import { createFilesystemBackend } from './filesystemBackend'

const TIMESTAMP = '2026-01-01T00:00:00.000Z'
const facts: DocumentPreviewFacts = { pageCount: 3, widthPt: 595, heightPt: 842, hash: 'h1', forUpdatedAt: TIMESTAMP, renderVersion: 1 }
const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3])

function mintWithId(id: string, title: string): string {
   const parsed = JSON.parse(minimalMint) as Record<string, unknown>
   return JSON.stringify({ ...parsed, id, meta: { ...(parsed.meta as object), title } })
}

function indexedRecord(id: string, title: string): Record<string, unknown> {
   return {
      id, kind: 'documint', meta: { title, fields: [] }, folderId: '0', sortOrder: 0, contentText: '',
      docTheme: 'light', docAccent: '#2dcea8', createdAt: TIMESTAMP, updatedAt: TIMESTAMP,
   }
}

beforeEach(() => {
   disk.files.clear()
   disk.texts.clear()
   disk.events = []
   disk.failRename = false
   indexState.documents.clear()
   indexState.previews.clear()
   disk.texts.set(`${ROOT}/Notes.mint`, mintWithId('notes-id', 'Notes'))
   indexState.documents.set('notes-id', { record: indexedRecord('notes-id', 'Notes'), path: 'Notes.mint' })
})

describe('document previews through the filesystem backend', () => {
   it('reads null for a document with no stored preview', async () => {
      const backend = await createFilesystemBackend(ROOT)
      expect(await backend.readDocumentPreview('notes-id')).toBeNull()
      expect((await backend.getDocumentRecord('notes-id'))?.preview).toBeUndefined()
   })

   it('writes the image then the row, and reads both back', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.events = []

      await backend.writeDocumentPreview('notes-id', facts, png)

      expect(await backend.readDocumentPreview('notes-id')).toEqual(png)
      expect((await backend.getDocumentRecord('notes-id'))?.preview).toEqual(facts)
      expect(indexState.previews.get('notes-id')?.bytes).toBe(png.byteLength)
   })

   it('orders the temp write, the rename and the row, so a row never names a half-written image', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.events = []

      await backend.writeDocumentPreview('notes-id', facts, png)

      expect(disk.events).toEqual([
         `write ${PREVIEWS}/notes-id.png.tmp`,
         `rename ${PREVIEWS}/notes-id.png`,
         'row notes-id',
      ])
   })

   it('writes no row when the rename fails, leaves the temp file, and the next open sweeps it', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.failRename = true

      await expect(backend.writeDocumentPreview('notes-id', facts, png)).rejects.toBe('rename failed')
      expect(indexState.previews.has('notes-id')).toBe(false)
      expect(disk.files.has(`${PREVIEWS}/notes-id.png.tmp`)).toBe(true)

      disk.failRename = false
      await createFilesystemBackend(ROOT)
      expect(disk.files.has(`${PREVIEWS}/notes-id.png.tmp`)).toBe(false)
   })

   it('keeps the previous image and row when a later write fails before its rename', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.writeDocumentPreview('notes-id', facts, png)
      disk.failRename = true

      await expect(backend.writeDocumentPreview('notes-id', { ...facts, hash: 'h2' }, new Uint8Array([9]))).rejects.toBe('rename failed')

      expect(await backend.readDocumentPreview('notes-id')).toEqual(png)
      expect(indexState.previews.get('notes-id')?.facts.hash).toBe('h1')
   })

   it('updates the facts alone and keeps the stored image when no image is given', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.writeDocumentPreview('notes-id', facts, png)
      disk.events = []

      await backend.writeDocumentPreview('notes-id', { ...facts, pageCount: 5 })

      expect(disk.events).toEqual(['row notes-id'])
      expect((await backend.getDocumentRecord('notes-id'))?.preview?.pageCount).toBe(5)
      expect(await backend.readDocumentPreview('notes-id')).toEqual(png)
      expect(indexState.previews.get('notes-id')?.bytes).toBe(png.byteLength)
   })

   it('stores nothing for a document that is not in the Binder', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.writeDocumentPreview('ghost-id', facts, png)
      expect(indexState.previews.size).toBe(0)
      expect(disk.files.size).toBe(0)
   })

   it('clears the image and the row', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.writeDocumentPreview('notes-id', facts, png)

      await backend.clearDocumentPreview('notes-id')

      expect(await backend.readDocumentPreview('notes-id')).toBeNull()
      expect(indexState.previews.has('notes-id')).toBe(false)
      expect((await backend.getDocumentRecord('notes-id'))?.preview).toBeUndefined()
   })

   it('drops the image and row when the document is deleted', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.writeDocumentPreview('notes-id', facts, png)

      await backend.deleteDocument('notes-id')

      expect(disk.files.has(`${PREVIEWS}/notes-id.png`)).toBe(false)
      expect(indexState.previews.has('notes-id')).toBe(false)
   })

   it('copies the preview to a duplicate, stamped for the copy and readable under the new id', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.writeDocumentPreview('notes-id', facts, png)

      const copyId = await backend.duplicateDocument('notes-id')

      const copy = await backend.getDocumentRecord(copyId)
      expect(copy?.preview).toMatchObject({ pageCount: 3, hash: 'h1', widthPt: 595 })
      expect(copy?.preview?.forUpdatedAt).toBe(copy?.updatedAt)
      expect(await backend.readDocumentPreview(copyId)).toEqual(png)
      expect(await backend.readDocumentPreview('notes-id')).toEqual(png)
   })

   it('duplicates a document without a preview and leaves the copy unknown', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const copyId = await backend.duplicateDocument('notes-id')
      expect((await backend.getDocumentRecord(copyId))?.preview).toBeUndefined()
      expect(indexState.previews.size).toBe(0)
   })
})

describe('preview orphan sweep at reconcile', () => {
   it('keeps a row and file pair for an indexed document', async () => {
      indexState.previews.set('notes-id', { facts: { ...facts }, bytes: png.byteLength })
      disk.files.set(`${PREVIEWS}/notes-id.png`, png)

      await createFilesystemBackend(ROOT)

      expect(indexState.previews.has('notes-id')).toBe(true)
      expect(disk.files.has(`${PREVIEWS}/notes-id.png`)).toBe(true)
   })

   it('removes a file that has no row', async () => {
      disk.files.set(`${PREVIEWS}/stray-id.png`, png)
      disk.files.set(`${PREVIEWS}/notes.txt`, png)

      await createFilesystemBackend(ROOT)

      expect(disk.files.has(`${PREVIEWS}/stray-id.png`)).toBe(false)
      expect(disk.files.has(`${PREVIEWS}/notes.txt`)).toBe(false)
   })

   it('removes a row whose document is gone, and its file', async () => {
      indexState.previews.set('gone-id', { facts: { ...facts }, bytes: png.byteLength })
      disk.files.set(`${PREVIEWS}/gone-id.png`, png)

      await createFilesystemBackend(ROOT)

      expect(indexState.previews.has('gone-id')).toBe(false)
      expect(disk.files.has(`${PREVIEWS}/gone-id.png`)).toBe(false)
   })

   it('removes a row that names an image the folder lacks, but keeps a row stored with no image', async () => {
      indexState.previews.set('notes-id', { facts: { ...facts }, bytes: png.byteLength })
      indexState.documents.set('plain-id', { record: indexedRecord('plain-id', 'Plain'), path: 'Plain.mint' })
      disk.texts.set(`${ROOT}/Plain.mint`, mintWithId('plain-id', 'Plain'))
      indexState.previews.set('plain-id', { facts: { ...facts }, bytes: 0 })

      await createFilesystemBackend(ROOT)

      expect(indexState.previews.has('notes-id')).toBe(false)
      expect(indexState.previews.has('plain-id')).toBe(true)
   })

   it('keeps the previews across the reconcile that clears and rebuilds the documents', async () => {
      indexState.previews.set('notes-id', { facts: { ...facts }, bytes: png.byteLength })
      disk.files.set(`${PREVIEWS}/notes-id.png`, png)

      const backend = await createFilesystemBackend(ROOT)

      expect((await backend.getDocumentRecord('notes-id'))?.preview).toEqual(facts)
   })
})

describe('a page-one capture and the document file', () => {
   it('leaves a Typst .mint byte for byte as it was', async () => {
      const typstFile = serializeMint(buildMintFile({
         id: 'letter-id', kind: 'typst', meta: { title: 'Letter', fields: [] }, typst: buildTypstFixture(),
         docTheme: 'light', docAccent: '#2dcea8', createdAt: TIMESTAMP, updatedAt: TIMESTAMP,
      }))
      disk.texts.set(`${ROOT}/Letter.mint`, typstFile)
      const backend = await createFilesystemBackend(ROOT)
      const before = disk.texts.get(`${ROOT}/Letter.mint`)
      const writer = createPreviewWriter(backend, async () => png)

      await writer.capture({ documentId: 'letter-id', page: { hash: 'h1', widthPt: 595, heightPt: 842 }, pageCount: 2, forUpdatedAt: TIMESTAMP })
      await writer.capture({ documentId: 'letter-id', page: { hash: 'h1', widthPt: 595, heightPt: 842 }, pageCount: 3, forUpdatedAt: TIMESTAMP })

      expect(before).toBe(typstFile)
      expect(disk.texts.get(`${ROOT}/Letter.mint`)).toBe(typstFile)
      expect(await backend.readDocumentPreview('letter-id')).toEqual(png)
      expect((await backend.getDocumentRecord('letter-id'))?.preview?.pageCount).toBe(3)
   })
})

describe('a stored preview and an open Binder', () => {
   it('tells the preview listeners, and not the external-change ones, when a preview is stored', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const externalListener = vi.fn()
      const previewListener = vi.fn()
      backend.subscribe(externalListener)
      const unsubscribe = backend.subscribePreviews(previewListener)

      await backend.writeDocumentPreview('notes-id', facts, png)

      expect(previewListener).toHaveBeenCalledTimes(1)
      expect(externalListener).not.toHaveBeenCalled()
      unsubscribe()
      await backend.writeDocumentPreview('notes-id', { ...facts, pageCount: 4 })
      expect(previewListener).toHaveBeenCalledTimes(1)
      expect((await backend.getDocumentRecord('notes-id'))?.preview).toEqual({ ...facts, pageCount: 4 })
   })
})
