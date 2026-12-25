import { describe, it, expect, vi, beforeEach } from 'vitest'

import { buildMintFile, serializeMint } from './mintFile'
import { buildPressFixture, buildTypstFixture } from '../typst/model/fixtures'

// The Press fact in the index cache, through the real backend over a fake disk and a small in-memory index: an
// index written before the column holds rows with no `press`, and the open-time reconcile and the first open of a
// document must state it from the file, never guess.

const ROOT = 'C:/Binder'

const disk = vi.hoisted(() => ({
   files:      new Map<string, string>(),
   unreadable: new Set<string>(),
}))

const indexState = vi.hoisted(() => ({
   documents: new Map<string, { record: Record<string, unknown>; path: string }>(),
}))

vi.mock('@tauri-apps/plugin-fs', () => ({
   mkdir:         vi.fn(async () => undefined),
   readDir:       vi.fn(async (path: string) => {
      const prefix = `${path}/`
      return [...disk.files.keys()]
         .filter(file => file.startsWith(prefix) && !file.slice(prefix.length).includes('/'))
         .map(file => ({ name: file.slice(prefix.length), isFile: true, isDirectory: false, isSymlink: false }))
   }),
   readTextFile:  vi.fn(async (path: string) => {
      if (disk.unreadable.has(path)) throw 'The process cannot access the file because it is being used by another process. (os error 32)'
      const text = disk.files.get(path)
      if (text === undefined) throw `failed to open file at path: ${path} (os error 2)`
      return text
   }),
   writeTextFile: vi.fn(async () => undefined),
   remove:        vi.fn(async () => undefined),
   rename:        vi.fn(async () => undefined),
   exists:        vi.fn(async (path: string) => path === ROOT || disk.files.has(path)),
   watch:         vi.fn(async () => () => {}),
}))

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => undefined) }))

vi.mock('./documentIndex', () => ({
   DocumentIndex: {
      open: vi.fn(async () => ({
         queryDocuments:  vi.fn(async () => [...indexState.documents.values()].map(entry => entry.record)),
         getPathById:     vi.fn(async (id: string) => indexState.documents.get(id)?.path ?? null),
         getDocumentById: vi.fn(async (id: string) => indexState.documents.get(id)?.record ?? null),
         touchLastOpened: vi.fn(async () => undefined),
         getAllFolders:   vi.fn(async () => []),
         replaceContents: vi.fn(async (_folders: unknown, documents: Array<{ record: Record<string, unknown>; path: string }>) => {
            indexState.documents.clear()
            for (const { record, path } of documents) indexState.documents.set(String(record.id), { record, path })
         }),
         upsertFolder:    vi.fn(async () => undefined),
         upsertDocument:  vi.fn(async (record: Record<string, unknown>, path: string) => { indexState.documents.set(String(record.id), { record, path }) }),
         deleteOrphanPreviews: vi.fn(async () => undefined),
         listPreviews:    vi.fn(async () => []),
         close:           vi.fn(async () => undefined),
      })),
   },
}))

import { createFilesystemBackend } from './filesystemBackend'

const TIMESTAMP = '2026-01-01T00:00:00.000Z'

function typstFileText(id: string, title: string, press: boolean): string {
   const typst = press ? buildPressFixture() : buildTypstFixture()
   return serializeMint(buildMintFile({
      id, kind: 'typst', meta: { title, fields: [] }, typst, docTheme: 'light', docAccent: '#2dcea8', createdAt: TIMESTAMP, updatedAt: TIMESTAMP,
   }))
}

/** A row as a cache from before the press column holds it: the fact is absent. */
function oldRow(id: string, title: string, path: string): void {
   indexState.documents.set(id, {
      path,
      record: {
         id, kind: 'typst', meta: { title, fields: [] }, folderId: '0', sortOrder: 0, contentText: '',
         docTheme: 'light', docAccent: '#2dcea8', createdAt: TIMESTAMP, updatedAt: TIMESTAMP,
      },
   })
}

beforeEach(() => {
   disk.files.clear()
   disk.unreadable.clear()
   indexState.documents.clear()
   disk.files.set(`${ROOT}/Invoice.mint`, typstFileText('invoice-id', 'Invoice', true))
   disk.files.set(`${ROOT}/Letter.mint`, typstFileText('letter-id', 'Letter', false))
   oldRow('invoice-id', 'Invoice', 'Invoice.mint')
   oldRow('letter-id', 'Letter', 'Letter.mint')
})

describe('the Press fact after the index gains its column', () => {
   it('states it for every unchanged file on open, because the reconcile rebuilds each readable record from its file', async () => {
      await createFilesystemBackend(ROOT)

      expect(indexState.documents.get('invoice-id')?.record.press).toBe(true)
      expect(indexState.documents.get('letter-id')?.record.press).toBe(false)
   })

   it('keeps a row it could not read unknown, then states it when the document is opened', async () => {
      disk.unreadable.add(`${ROOT}/Invoice.mint`)
      const backend = await createFilesystemBackend(ROOT)
      expect(indexState.documents.get('invoice-id')?.record.press).toBeUndefined()

      disk.unreadable.clear()
      await backend.loadDocument('invoice-id')

      expect(indexState.documents.get('invoice-id')?.record.press).toBe(true)
   })

   it('does not rewrite a row whose fact is already stated', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const stated = indexState.documents.get('letter-id')?.record

      await backend.loadDocument('letter-id')

      expect(indexState.documents.get('letter-id')?.record).toBe(stated)
   })
})
