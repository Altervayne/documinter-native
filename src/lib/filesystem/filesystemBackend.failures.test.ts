import { describe, it, expect, vi, beforeEach } from 'vitest'

import minimalMint from './fixtures/documint-minimal.mint?raw'

// A Binder holding Notes.mint and Locked.mint at the root, both already indexed. The disk is a fake whose reads
// can be made to fail per path, and the index a small in-memory one, so the failure paths run without Tauri.

const ROOT = 'C:/Binder'

const disk = vi.hoisted(() => ({
   files:       new Map<string, string>(),
   directories: new Set<string>(),
   unreadable:  new Set<string>(),
}))

const indexState = vi.hoisted(() => ({
   documents: new Map<string, { record: Record<string, unknown>; path: string }>(),
   folders:   new Map<string, Record<string, unknown>>(),
}))

vi.mock('@tauri-apps/plugin-fs', () => ({
   mkdir:         vi.fn(async () => undefined),
   readDir:       vi.fn(async (path: string) => {
      if (disk.unreadable.has(path)) throw 'Access is denied. (os error 5)'
      const prefix = `${path}/`
      const names = new Map<string, { isFile: boolean; isDirectory: boolean }>()
      for (const file of disk.files.keys()) {
         if (file.startsWith(prefix) && !file.slice(prefix.length).includes('/')) names.set(file.slice(prefix.length), { isFile: true, isDirectory: false })
      }
      for (const directory of disk.directories) {
         if (directory.startsWith(prefix) && !directory.slice(prefix.length).includes('/')) names.set(directory.slice(prefix.length), { isFile: false, isDirectory: true })
      }
      return [...names].map(([name, kind]) => ({ name, ...kind, isSymlink: false }))
   }),
   readTextFile:  vi.fn(async (path: string) => {
      if (disk.unreadable.has(path)) throw 'The process cannot access the file because it is being used by another process. (os error 32)'
      const text = disk.files.get(path)
      if (text === undefined) throw `failed to open file at path: ${path} with error: The system cannot find the file specified. (os error 2)`
      return text
   }),
   writeTextFile: vi.fn(async () => undefined),
   remove:        vi.fn(async () => undefined),
   rename:        vi.fn(async () => undefined),
   exists:        vi.fn(async (path: string) => path === ROOT || disk.files.has(path) || disk.directories.has(path)),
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
         getAllFolders:   vi.fn(async () => [...indexState.folders.values()]),
         getFolderChildren: vi.fn(async (parentId: string) => [...indexState.folders.values()].filter(folder => folder.parentId === parentId)),
         replaceContents: vi.fn(async (folders: Record<string, unknown>[], documents: Array<{ record: Record<string, unknown>; path: string }>) => {
            indexState.documents.clear()
            indexState.folders.clear()
            for (const folder of folders) indexState.folders.set(String(folder.id), folder)
            for (const { record, path } of documents) indexState.documents.set(String(record.id), { record, path })
         }),
         upsertFolder:    vi.fn(async (folder: Record<string, unknown>) => { indexState.folders.set(String(folder.id), folder) }),
         upsertDocument:  vi.fn(async (record: Record<string, unknown>, path: string) => { indexState.documents.set(String(record.id), { record, path }) }),
         deleteOrphanPreviews: vi.fn(async () => undefined),
         listPreviews:    vi.fn(async () => []),
         close:           vi.fn(async () => undefined),
      })),
   },
}))

import { createFilesystemBackend, TinIncompleteError } from './filesystemBackend'
import { clearErrorLog, getErrorSnapshot } from '../errors'

function mintWithId(id: string, title: string): string {
   const parsed = JSON.parse(minimalMint) as Record<string, unknown>
   return JSON.stringify({ ...parsed, id, meta: { ...(parsed.meta as object), title } })
}

function indexedRecord(id: string, title: string): Record<string, unknown> {
   return {
      id, kind: 'documint', meta: { title, fields: [] }, folderId: '0', sortOrder: 0, contentText: '',
      docTheme: 'light', docAccent: '#2dcea8', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
   }
}

beforeEach(() => {
   clearErrorLog()
   disk.files.clear()
   disk.directories.clear()
   disk.unreadable.clear()
   indexState.documents.clear()
   indexState.folders.clear()
   disk.files.set(`${ROOT}/Notes.mint`, mintWithId('notes-id', 'Notes'))
   disk.files.set(`${ROOT}/Locked.mint`, mintWithId('locked-id', 'Locked'))
   indexState.documents.set('notes-id', { record: indexedRecord('notes-id', 'Notes'), path: 'Notes.mint' })
   indexState.documents.set('locked-id', { record: indexedRecord('locked-id', 'Locked'), path: 'Locked.mint' })
})

describe('filesystem backend read failures', () => {
   it('opens the Binder past a .mint it cannot read, keeping that document indexed and logging it', async () => {
      disk.unreadable.add(`${ROOT}/Locked.mint`)

      await createFilesystemBackend(ROOT)

      expect(indexState.documents.get('locked-id')?.path).toBe('Locked.mint')
      expect(indexState.documents.has('notes-id')).toBe(true)
      const logged = getErrorSnapshot().session.find(entry => entry.operation === 'binder.reconcile.read')
      expect(logged?.kind).toBe('degraded')
      expect(logged?.message).toContain('Locked.mint')
   })

   it('refuses a Tin that would leave out a document it cannot read, naming the file', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.unreadable.add(`${ROOT}/Locked.mint`)

      const exported = backend.collectBinderForTin()

      await expect(exported).rejects.toBeInstanceOf(TinIncompleteError)
      await expect(exported).rejects.toMatchObject({ unreadable: ['Locked.mint'] })
   })

   it('tells a locked document from a deleted one when opening it', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.unreadable.add(`${ROOT}/Locked.mint`)
      disk.files.delete(`${ROOT}/Notes.mint`)

      await expect(backend.loadDocument('locked-id')).rejects.toThrow(/Locked\.mint.*os error 32/)
      await expect(backend.loadDocument('notes-id')).resolves.toBeNull()
   })

   it('does not pick a folder name it could not check against the folder', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.unreadable.add(ROOT)

      await expect(backend.createFolder('0', 'Drafts')).rejects.toThrow(/os error 5/)
   })
})
