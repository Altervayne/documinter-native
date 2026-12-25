import { beforeEach, describe, expect, it, vi } from 'vitest'

import { disk } from './fakeDisk'
import { databaseAt, isAvailable, resetDatabases } from './fakeDatabase'
import { documentFile, followingDocument, invoiceSchema } from './schemaTestSupport'
import { serializeSchemaFile } from './schemaFile'
import { serializeTemplateFile } from './templateFile'
import { ROOT_FOLDER_ID } from '../binderConstants'
import { planUpdate } from '../typst/schemas/planUpdate'
import { savedVersionOf } from '../typst/schemas/schemaVersion'

import type { BinderBackend } from '../binderBackend'
import type { TypstDocument } from '../typst/model/types'

// What a reader sees of the Binder while its index is made to follow the files, over the index's own statements, and
// what a deletion or a run of rewrites leaves behind.

const ROOT = 'C:/Binder'
const COPIES = `${ROOT}/.schemas/previous`

const watcher = vi.hoisted(() => ({
   fire:        (_event: { paths: string[] }): void => {},
   /** Called after each statement that changes the index. */
   onStatement: null as (() => void) | null,
}))

vi.mock('@tauri-apps/plugin-fs', async () => ({
   ...(await import('./fakeDisk')).fakeFileSystem,
   watch: async (_path: string, callback: typeof watcher.fire) => { watcher.fire = callback; return () => {} },
}))
vi.mock('@tauri-apps/plugin-sql', async () => {
   const { default: FakeDatabase } = await import('./fakeDatabase')
   class WatchedDatabase extends FakeDatabase {
      static async load(path: string): Promise<WatchedDatabase> { return new WatchedDatabase(path) }
      async execute(sql: string, binds?: unknown[]): Promise<{ rowsAffected: number }> {
         const result = await super.execute(sql, binds)
         watcher.onStatement?.()
         return result
      }
   }
   return { default: WatchedDatabase }
})
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => {} }))

import { createFilesystemBackend } from './filesystemBackend'

const before = invoiceSchema()
const schema = invoiceSchema({ version: 3, revision: 'revision-3', published: [...before.published, { key: 'reference', type: 'string', schemaFieldId: 'id:reference' }] })
const plain = followingDocument(before, 2)
const update = (typst: TypstDocument): TypstDocument | null => planUpdate(typst, savedVersionOf(schema)!).result
const always = (): boolean => true

const indexed = (): string[] => databaseAt(`sqlite:${ROOT}/.documinter/index.sqlite`).prepare('SELECT id FROM documents ORDER BY id').all({}).map(row => String((row as { id: string }).id))
const pathOf = (title: string): string => `${ROOT}/${title}.mint`
const wait = (delay: number): Promise<void> => new Promise(resolve => setTimeout(resolve, delay))

/** Fires the watcher and waits for the reconcile it asks for. */
async function changedOutside(backend: BinderBackend): Promise<void> {
   await new Promise<void>(resolve => {
      const stop = backend.subscribe(() => { stop(); resolve() })
      watcher.fire({ paths: [pathOf('One')] })
   })
}

beforeEach(() => {
   disk.reset(ROOT)
   resetDatabases()
   watcher.onStatement = null
   disk.directories.add(`${ROOT}/.schemas`)
   disk.files.set(`${ROOT}/.schemas/invoice.mintschema`, serializeSchemaFile(schema))
   for (const title of ['One', 'Two', 'Three']) disk.files.set(pathOf(title), documentFile(title.toLowerCase(), title, plain))
})

const describeWithIndex = isAvailable ? describe : describe.skip

describeWithIndex('the index while it follows the files', () => {
   it('never lacks a document that is there, for one is taken for deleted by whoever reads it then', async () => {
      const backend = await createFilesystemBackend(ROOT)
      disk.files.set(pathOf('Four'), documentFile('four', 'Four', plain))
      disk.files.delete(pathOf('Two'))
      const seen: string[][] = []
      watcher.onStatement = () => { seen.push(indexed()) }
      await changedOutside(backend)
      watcher.onStatement = null
      expect(seen.length).toBeGreaterThan(5)
      for (const ids of seen) expect(ids).toEqual(expect.arrayContaining(['one', 'three']))
      expect(indexed()).toEqual(['four', 'one', 'three'])
      expect((await backend.listDocuments({ criteria: { text: 'Four' } })).map(record => record.id)).toEqual(['four'])
      expect(await backend.listDocuments({ criteria: { text: 'Two' } })).toEqual([])
   })

   it('follows two files that traded names', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const [one, two] = [disk.files.get(pathOf('One'))!, disk.files.get(pathOf('Two'))!]
      disk.files.set(pathOf('One'), two)
      disk.files.set(pathOf('Two'), one)
      watcher.onStatement = () => { expect(indexed()).toEqual(['one', 'three', 'two']) }
      await changedOutside(backend)
      watcher.onStatement = null
      expect(await backend.resolveDocumentByRelativePath!('One.mint')).toBe('two')
      expect(await backend.resolveDocumentByRelativePath!('Two.mint')).toBe('one')
      expect((await backend.getDocumentRecord('one'))?.meta.title).toBe('Two')
   })

   it('finds a document whose file is being moved', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const folder = await backend.createFolder(ROOT_FOLDER_ID, 'Clients')
      const reads: ReturnType<BinderBackend['readFollower']>[] = []
      // The file is at its new place, and the index still has the old one.
      disk.failOn = (call, path) => {
         if (call === 'readTextFile' && path === `${ROOT}/Clients/One.mint` && reads.length === 0) reads.push(backend.readFollower({ kind: 'document', id: 'one' }))
         return false
      }
      await backend.moveDocument('one', folder)
      disk.failOn = null
      expect(reads).toHaveLength(1)
      expect(await reads[0]).toMatchObject({ status: 'ok', title: 'One' })
   })
})

describeWithIndex('the copies kept by the updates', () => {
   const copies = (): string[] => disk.under(COPIES)

   it('stay while the file of a deleted document, folder or template is in use, and go with it', async () => {
      disk.directories.add(`${ROOT}/Clients`)
      disk.files.set(`${ROOT}/Clients/Four.mint`, documentFile('four', 'Four', plain))
      disk.directories.add(`${ROOT}/.templates`)
      disk.files.set(`${ROOT}/.templates/monthly.mintplate`, serializeTemplateFile({
         kind: 'typst', id: 'monthly', name: 'Monthly', createdAt: 1, updatedAt: 2, startsWith: 'pageTemplateAndText', docTheme: 'light', docAccent: '#2dcea8', typst: plain,
      }))
      const backend = await createFilesystemBackend(ROOT)
      for (const target of [{ kind: 'document', id: 'one' }, { kind: 'document', id: 'four' }, { kind: 'template', id: 'monthly' }] as const) {
         expect((await backend.rewriteFollower(target, update, always)).status).toBe('written')
      }
      expect(copies()).toHaveLength(3)

      const deleteAll = async (): Promise<void> => {
         await backend.deleteDocument('one')
         await backend.deleteFolder('Clients', { recursive: true })
         await backend.deleteTemplate('monthly')
      }
      disk.failOn = (call, path) => call === 'remove' && !path.startsWith(COPIES)
      await deleteAll()
      disk.failOn = null
      expect(copies()).toHaveLength(3)
      await wait(1000)
      await changedOutside(backend)
      expect(await backend.readFollower({ kind: 'document', id: 'one' })).toMatchObject({ status: 'ok', hasCopy: true })

      await deleteAll()
      expect(copies()).toEqual([])
   })
})

describeWithIndex('what a run of rewrites leaves to find', () => {
   it('a change another program made meanwhile', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.rewriteFollower({ kind: 'document', id: 'one' }, update, always)
      disk.files.set(pathOf('Outside'), documentFile('outside', 'Outside', plain))
      watcher.fire({ paths: [pathOf('Outside')] })
      backend.rescan()
      await vi.waitFor(() => { expect(indexed()).toContain('outside') }, 3000)
   })

   it('nothing beside a template after a stop in the middle', async () => {
      const leftover = `${ROOT}/.templates/monthly.mintplate.documinter-tmp`
      disk.directories.add(`${ROOT}/.templates`)
      disk.files.set(leftover, '{')
      await createFilesystemBackend(ROOT)
      expect(disk.files.has(leftover)).toBe(false)
   })
})
