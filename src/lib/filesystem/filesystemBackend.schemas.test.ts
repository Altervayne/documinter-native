import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { disk } from './fakeDisk'
import { databaseAt, isAvailable, resetDatabases } from './fakeDatabase'
import { serializeSchemaFile, parseSchemaFile } from './schemaFile'
import { documentFile, followingDocument, invoiceSchema, TIMESTAMP } from './schemaTestSupport'
import { parseMint } from './mintFile'
import { serializeTemplateFile } from './templateFile'
import { clearErrorLog, getErrorSnapshot } from '../errors'
import { newSchemaRecord, SchemaNameTakenError } from '../schemaRecord'
import { parseTin, serializeTin, TIN_SCHEMA_VERSION_SCHEMAS, TIN_SCHEMA_VERSION_TYPST } from '../tinFile'
import { buildPressFixture, PNG_KEY } from '../typst/model/fixtures'

import type { BinderBackend } from '../binderBackend'
import type { SchemaRecord } from '../schemaRecord'
import type { TinFile } from '../tinFile'
import type { SchemaLink } from '../typst/model/types'
import type { LibraryTemplate } from '../libraryTemplate'

// Schemas through the real backend, over a disk in memory and the index's own SQL.

const ROOT = 'C:/Binder'
const SCHEMAS = `${ROOT}/.schemas`
const INVOICE_FILE = `${SCHEMAS}/invoice.mintschema`

const watcher = vi.hoisted(() => ({ handle: null as ((event: { paths: string[] }) => void) | null, hidden: [] as string[] }))

vi.mock('@tauri-apps/plugin-fs', async () => ({
   ...(await import('./fakeDisk')).fakeFileSystem,
   watch: async (_root: string, handle: (event: { paths: string[] }) => void) => { watcher.handle = handle; return () => {} },
}))
vi.mock('@tauri-apps/plugin-sql', async () => ({ default: (await import('./fakeDatabase')).default }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (_command: string, { path }: { path: string }) => { watcher.hidden.push(path) } }))

import { createFilesystemBackend, TinIncompleteError } from './filesystemBackend'

function storedAt(path: string): SchemaRecord {
   const read = parseSchemaFile(disk.files.get(path) ?? '')
   if (read.status !== 'ok') throw new Error(`${path}: ${read.reason}`)
   return read.schema
}

function putSchema(schema: SchemaRecord, fileName = 'invoice.mintschema'): void {
   disk.directories.add(SCHEMAS)
   disk.files.set(`${SCHEMAS}/${fileName}`, serializeSchemaFile(schema))
}

function linkOf(path: string): SchemaLink | undefined {
   const loaded = parseMint(disk.files.get(path) ?? '')?.loaded
   return loaded?.kind === 'typst' ? loaded.typst.press?.schema : undefined
}

const schemaReports = (): string[] => getErrorSnapshot().session.filter(entry => entry.operation === 'schema.list').map(entry => entry.message)

const throughFile = (tin: TinFile): TinFile => parseTin(serializeTin(tin))!

beforeEach(() => {
   disk.reset(ROOT)
   resetDatabases()
   clearErrorLog()
   watcher.handle = null
   watcher.hidden = []
})

const describeWithIndex = isAvailable ? describe : describe.skip

// ##########
// # STORE  #
// ##########

describeWithIndex('the schema store', () => {
   it('leaves a Binder without schemas alone until one is saved, then hides the folder', async () => {
      const backend = await createFilesystemBackend(ROOT)
      expect(await backend.listSchemas()).toEqual([])
      expect(await backend.readSchema('invoice')).toBeNull()
      expect(await backend.updateSchema('invoice', schema => schema)).toEqual({ status: 'missing' })
      await backend.collectBinderForTin()
      expect(disk.directories.has(SCHEMAS)).toBe(false)

      const created = await backend.createSchema(invoiceSchema())
      expect(watcher.hidden).toContain(SCHEMAS)
      expect(disk.under(SCHEMAS)).toEqual([INVOICE_FILE])
      expect(storedAt(INVOICE_FILE)).toEqual(created)
      expect(created).toEqual({ ...invoiceSchema(), updatedAt: created.updatedAt })
   })

   it('reads a schema back in a new session, its sample image included', async () => {
      const created = await (await createFilesystemBackend(ROOT)).createSchema(invoiceSchema())
      const reopened = await createFilesystemBackend(ROOT)
      expect(await reopened.listSchemas()).toEqual([created])
      expect((await reopened.readSchema('invoice'))?.assets?.[PNG_KEY].src).toContain('data:image/png')
   })

   it('keeps both of two updates asked for at once', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.createSchema(invoiceSchema())
      await Promise.all([
         backend.updateSchema('invoice', schema => ({ ...schema, view: 'cases' })),
         backend.updateSchema('invoice', schema => ({ ...schema, skipped: { ...schema.skipped, 'doc-1': 'revision-2' } })),
      ])
      expect(storedAt(INVOICE_FILE)).toMatchObject({ view: 'cases', skipped: { 'doc-1': 'revision-2' } })
   })

   it.each(['writeTextFile', 'rename'] as const)('leaves the old file whole when the %s fails, and still takes the next update', async failing => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.createSchema(invoiceSchema())
      const before = disk.files.get(INVOICE_FILE)
      disk.failOn = call => call === failing
      await expect(backend.updateSchema('invoice', schema => ({ ...schema, view: 'map' }))).rejects.toMatch(failing)
      expect(disk.files.get(INVOICE_FILE)).toBe(before)

      disk.failOn = null
      expect((await backend.updateSchema('invoice', schema => ({ ...schema, view: 'map' }))).status).toBe('saved')
      expect(disk.under(SCHEMAS)).toEqual([INVOICE_FILE])
   })

   it('never writes a schema it could not read back', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.createSchema(invoiceSchema())
      const before = disk.files.get(INVOICE_FILE)
      await expect(backend.updateSchema('invoice', schema => ({ ...schema, assets: undefined }))).rejects.toThrow('without its bytes')
      expect(disk.files.get(INVOICE_FILE)).toBe(before)
   })

   it('renames the file with the schema, keeps the id, and refuses a taken name', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.createSchema(invoiceSchema())
      await backend.createSchema(newSchemaRecord('receipt', 'Reçu', TIMESTAMP))
      await expect(backend.updateSchema('invoice', schema => ({ ...schema, name: 'recu ' }))).rejects.toBeInstanceOf(SchemaNameTakenError)
      await expect(backend.createSchema(newSchemaRecord('other', 'INVOICE', TIMESTAMP))).rejects.toBeInstanceOf(SchemaNameTakenError)

      const renamed = await backend.updateSchema('invoice', schema => ({ ...schema, name: 'Client bill', id: 'ignored' }))
      expect(renamed).toMatchObject({ status: 'saved', schema: { id: 'invoice', name: 'Client bill', createdAt: TIMESTAMP } })
      expect(disk.files.has(INVOICE_FILE)).toBe(false)
      expect(storedAt(`${SCHEMAS}/client-bill.mintschema`).id).toBe('invoice')
   })

   it('duplicates under the next free name and deletes one schema only', async () => {
      const backend = await createFilesystemBackend(ROOT)
      await backend.createSchema(invoiceSchema())
      const copy = await backend.duplicateSchema('invoice', 'Invoice')
      expect(copy).toMatchObject({ name: 'Invoice 2', version: 0 })
      await backend.deleteSchema('invoice')
      await backend.deleteSchema('invoice')
      expect((await backend.listSchemas()).map(schema => schema.id)).toEqual([copy.id])
   })

   it('keeps an unreadable file as it is, reports it once, and never takes its name', async () => {
      disk.directories.add(SCHEMAS)
      disk.files.set(INVOICE_FILE, '{ broken')
      const backend = await createFilesystemBackend(ROOT)
      expect(await backend.listSchemas()).toEqual([])
      await backend.listSchemas()
      expect(schemaReports()).toEqual(['Could not read .schemas/invoice.mintschema: not JSON'])

      await expect(backend.createSchema(invoiceSchema())).rejects.toBeInstanceOf(SchemaNameTakenError)
      await backend.createSchema(newSchemaRecord('other', 'Quote', TIMESTAMP))
      expect(disk.files.get(INVOICE_FILE)).toBe('{ broken')
   })

   it('does not call a schema gone when a file would not open', async () => {
      putSchema(invoiceSchema())
      const backend = await createFilesystemBackend(ROOT)
      disk.failOn = call => call === 'readTextFile'
      await expect(backend.updateSchema('invoice', schema => ({ ...schema, view: 'map' }))).rejects.toThrow('.schemas/invoice.mintschema')
   })

   it('reads the older of two files with one id, and the original of a copy made in Explorer', async () => {
      putSchema(invoiceSchema({ name: 'Younger', createdAt: '2026-05-05T00:00:00.000Z' }), 'a.mintschema')
      putSchema(invoiceSchema({ name: 'Older' }), 'older.mintschema')
      putSchema(invoiceSchema({ name: 'Copied' }), 'older - Copy.mintschema')
      const backend = await createFilesystemBackend(ROOT)
      expect((await backend.listSchemas()).map(schema => schema.name)).toEqual(['Older'])
      expect(disk.under(SCHEMAS)).toHaveLength(3)
   })
})

// ####################
// # OUTSIDE CHANGES  #
// ####################

describeWithIndex('a schema changed outside while it is open', () => {
   it('is reported and not overwritten, also when the dates inside did not move', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const open = await backend.createSchema(invoiceSchema())
      const outside = { ...open, draft: open.draft.slice(1) }
      putSchema(outside)

      const result = await backend.updateSchema('invoice', schema => ({ ...schema, draft: open.draft }), { basedOn: open })
      expect(result).toEqual({ status: 'changed', current: outside })
      expect(storedAt(INVOICE_FILE)).toEqual(outside)

      // Keeping mine answers with what was reported.
      const kept = await backend.updateSchema('invoice', schema => ({ ...schema, draft: open.draft }), { basedOn: outside })
      expect(kept.status).toBe('saved')
      expect(storedAt(INVOICE_FILE).draft).toEqual(open.draft)
   })

   it('is no conflict when the app itself wrote in between', async () => {
      putSchema(invoiceSchema())
      const backend = await createFilesystemBackend(ROOT)
      const open = (await backend.readSchema('invoice'))!
      await backend.updateSchema('invoice', schema => ({ ...schema, skipped: { 'doc-1': 'revision-2' } }))
      await backend.updateSchema('invoice', schema => ({ ...schema, name: 'Bill' }))
      const saved = await backend.updateSchema('invoice', schema => ({ ...schema, view: 'cases' }), { basedOn: open })
      expect(saved).toMatchObject({ status: 'saved', schema: { name: 'Bill', view: 'cases', skipped: { 'doc-1': 'revision-2' } } })
   })

   it('says when the file is gone, or no longer reads', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const open = await backend.createSchema(invoiceSchema())
      disk.files.set(INVOICE_FILE, 'half a file')
      expect(await backend.updateSchema('invoice', schema => ({ ...schema, view: 'map' }), { basedOn: open })).toEqual({ status: 'unreadable', reason: 'not JSON' })
      expect(disk.files.get(INVOICE_FILE)).toBe('half a file')
      disk.files.delete(INVOICE_FILE)
      expect(await backend.updateSchema('invoice', schema => ({ ...schema, view: 'map' }), { basedOn: open })).toEqual({ status: 'missing' })
   })
})

describeWithIndex('the watcher', () => {
   beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }) })
   afterEach(() => { vi.useRealTimers() })

   it('takes an outside change of a schema for one, and not the store\'s own writes', async () => {
      const backend = await createFilesystemBackend(ROOT)
      const heard = vi.fn()
      backend.subscribe(heard)
      await vi.advanceTimersByTimeAsync(5000)

      await backend.createSchema(invoiceSchema())
      watcher.handle?.({ paths: [INVOICE_FILE] })
      await vi.advanceTimersByTimeAsync(1000)
      expect(heard).not.toHaveBeenCalled()

      watcher.handle?.({ paths: [INVOICE_FILE] })
      await vi.advanceTimersByTimeAsync(1000)
      expect(heard).toHaveBeenCalledTimes(1)
   })
})

// #########
// # INDEX #
// #########

describeWithIndex('what the index knows of the schema a document follows', () => {
   it('states the link and the places that print each field, and nothing for other documents', async () => {
      disk.files.set(`${ROOT}/Bill.mint`, documentFile('bill', 'Bill', followingDocument(invoiceSchema(), 1)))
      disk.files.set(`${ROOT}/Free.mint`, documentFile('free', 'Free', buildPressFixture()))
      const backend = await createFilesystemBackend(ROOT)
      const record = await backend.getDocumentRecord('bill')
      expect(record?.schema).toMatchObject({ id: 'invoice', revision: 'revision-1', version: 1 })
      // Printed in the title and the footer; "payment" is only read by a condition.
      expect(record?.schema?.uses['id:invoice.number']).toBe(2)
      expect(record?.schema?.uses['id:items']).toBe(1)
      expect(record?.schema?.uses['id:payment']).toBeUndefined()
      expect((await backend.getDocumentRecord('free'))?.schema).toBeUndefined()
   })

   it('upgrades a version 4 index in place: manual order, last opened, folders and previews all stay', async () => {
      const database = databaseAt(`sqlite:${ROOT}/.documinter/index.sqlite`)
      for (const statement of VERSION_4_STATEMENTS) database.exec(statement)
      disk.directories.add(`${ROOT}/Drafts`)
      disk.files.set(`${ROOT}/Bill.mint`, documentFile('bill', 'Bill', buildPressFixture()))
      disk.files.set(`${ROOT}/Locked.mint`, documentFile('locked', 'Locked', buildPressFixture()))
      disk.failOn = (call, path) => call === 'readTextFile' && path.endsWith('Locked.mint')

      const backend = await createFilesystemBackend(ROOT)

      expect(await backend.getDocumentRecord('bill')).toMatchObject({ sortOrder: 7, lastOpenedAt: '2026-03-03', preview: { hash: 'page-one' } })
      expect(await backend.getDocumentRecord('locked')).toMatchObject({ sortOrder: 3, press: true })
      expect((await backend.getDocumentRecord('locked'))?.schema).toBeUndefined()
      expect(await backend.getFolder('Drafts')).toMatchObject({ sortOrder: 4, createdAt: 'then' })
      expect(database.prepare('SELECT value FROM meta').all({})).toMatchObject([{ value: '5' }])
   })
})

const VERSION_4_STATEMENTS = [
   `CREATE TABLE documents (id TEXT PRIMARY KEY, kind TEXT, press INTEGER, path TEXT UNIQUE, folderId TEXT, sortOrder INTEGER, createdAt TEXT, updatedAt TEXT,
      lastOpenedAt TEXT, title TEXT, docTheme TEXT, docAccent TEXT, schemaVersion INTEGER, meta_json TEXT, sectionTitles_json TEXT, preview_json TEXT)`,
   'CREATE VIRTUAL TABLE documents_fts USING fts5(search_text)',
   'CREATE TABLE folders (path TEXT PRIMARY KEY, parentId TEXT, name TEXT, sortOrder INTEGER, createdAt TEXT, updatedAt TEXT)',
   'CREATE TABLE previews (id TEXT PRIMARY KEY, hash TEXT, pageCount INTEGER, widthPt REAL, heightPt REAL, forUpdatedAt TEXT, renderVersion INTEGER, bytes INTEGER)',
   'CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)',
   'INSERT INTO meta VALUES (\'indexSchemaVersion\', \'4\')',
   ...[['bill', 'Bill', 7], ['locked', 'Locked', 3]].map(([id, title, order]) =>
      `INSERT INTO documents VALUES ('${id}', 'typst', 1, '${title}.mint', '0', ${order}, '', '', '2026-03-03', '${title}', 'light', '#2dcea8', 4, '{"title":"${title}","fields":[]}', '[]', '[]')`),
   'INSERT INTO folders VALUES (\'Drafts\', \'0\', \'Drafts\', 4, \'then\', \'then\')',
   'INSERT INTO previews VALUES (\'bill\', \'page-one\', 1, 595, 842, \'\', 1, 0)',
]

// #######
// # TIN #
// #######

async function binderWithInvoices(): Promise<BinderBackend> {
   disk.directories.add(`${ROOT}/Clients`)
   putSchema(invoiceSchema({ skipped: { bill: 'revision-2', template: 'revision-2', elsewhere: 'revision-2' } }))
   putSchema({ ...newSchemaRecord('receipt', 'Receipt', TIMESTAMP) }, 'receipt.mintschema')
   disk.files.set(`${ROOT}/Clients/Bill.mint`, documentFile('bill', 'Bill', followingDocument(invoiceSchema(), 1)))
   disk.files.set(`${ROOT}/Free.mint`, documentFile('free', 'Free', buildPressFixture()))
   const template: LibraryTemplate = {
      kind: 'typst', id: 'template', name: 'Invoice page', createdAt: 1, updatedAt: 1, startsWith: 'pageTemplateAndText',
      docTheme: 'light', docAccent: '#2dcea8', typst: followingDocument(invoiceSchema(), 1),
   }
   disk.directories.add(`${ROOT}/.templates`)
   disk.files.set(`${ROOT}/.templates/invoice-page.mintplate`, serializeTemplateFile(template))
   return createFilesystemBackend(ROOT)
}

async function emptyBinder(): Promise<BinderBackend> {
   disk.reset(ROOT)
   resetDatabases()
   return createFilesystemBackend(ROOT)
}

describeWithIndex('schemas in a Tin', () => {
   it('a whole Tin carries every schema, and each skip on the entry of its document or template', async () => {
      const tin = await (await binderWithInvoices()).collectBinderForTin()
      expect(tin.schemaVersion).toBe(TIN_SCHEMA_VERSION_SCHEMAS)
      expect(tin.schemas?.map(schema => schema.id).sort()).toEqual(['invoice', 'receipt'])
      expect(tin.schemas?.every(schema => Object.keys(schema.skipped).length === 0)).toBe(true)
      expect(tin.documents.find(document => document.id === 'bill')?.skippedRevision).toBe('revision-2')
      expect(tin.documents.find(document => document.id === 'free')).not.toHaveProperty('skippedRevision')
      expect(tin.templates[0].skippedRevision).toBe('revision-2')

      const read = throughFile(tin)
      expect(read.schemas).toEqual(tin.schemas)
      expect(read.schemas?.find(schema => schema.id === 'invoice')?.assets?.[PNG_KEY]).toEqual(invoiceSchema().assets?.[PNG_KEY])
      expect(read.documents.map(document => document.skippedRevision)).toEqual(tin.documents.map(document => document.skippedRevision))
      expect(read.templates[0].skippedRevision).toBe('revision-2')
   })

   it('a folder Tin carries the schemas its documents follow', async () => {
      const backend = await binderWithInvoices()
      expect((await backend.collectFolderSubtreeForTin('Clients')).schemas?.map(schema => schema.id)).toEqual(['invoice'])
   })

   it('a Tin with nothing of schemas keeps the version and the keys it had', async () => {
      disk.files.set(`${ROOT}/Free.mint`, documentFile('free', 'Free', buildPressFixture()))
      const tin = await (await createFilesystemBackend(ROOT)).collectBinderForTin()
      expect(tin.schemaVersion).toBe(TIN_SCHEMA_VERSION_TYPST)
      expect(Object.keys(tin)).toEqual(['documinterTin', 'schemaVersion', 'exportedAt', 'templates', 'folders', 'documents'])
   })

   it('a document that follows a schema puts the Tin on the higher version, its schema gone or not', async () => {
      disk.files.set(`${ROOT}/Bill.mint`, documentFile('bill', 'Bill', followingDocument(invoiceSchema(), 1)))
      const tin = await (await createFilesystemBackend(ROOT)).collectBinderForTin()
      expect(tin).not.toHaveProperty('schemas')
      expect(tin.schemaVersion).toBe(TIN_SCHEMA_VERSION_SCHEMAS)
   })

   it('stops when a schema file would not open, unless the folder needs none of it', async () => {
      const backend = await binderWithInvoices()
      disk.failOn = (call, path) => call === 'readTextFile' && path.endsWith('receipt.mintschema')
      await expect(backend.collectBinderForTin()).rejects.toBeInstanceOf(TinIncompleteError)
      expect((await backend.collectFolderSubtreeForTin('Clients')).schemas).toHaveLength(1)
   })

   it('Merge brings a schema that is not here, its image and ids kept, under a free name, the skip on the new document', async () => {
      const tin = throughFile(await (await binderWithInvoices()).collectBinderForTin())
      const backend = await emptyBinder()
      putSchema(newSchemaRecord('mine', 'invoice', TIMESTAMP))

      const summary = await backend.importTin(tin, 'merge')

      expect(summary).toMatchObject({ documents: 2, templates: 1, schemas: 2 })
      const brought = (await backend.readSchema('invoice'))!
      const [template] = await backend.listTemplates()
      const bill = (await backend.listDocuments()).find(document => document.meta.title === 'Bill')!
      expect(brought).toEqual({ ...invoiceSchema(), name: 'Invoice 2', skipped: { [bill.id]: 'revision-2', [template.id]: 'revision-2' } })
      expect(bill.id).not.toBe('bill')
      expect(linkOf(`${ROOT}/Clients/Bill.mint`)).toMatchObject({ id: 'invoice', version: 1, revision: 'revision-1' })
      expect(disk.events.findIndex(event => event.includes('.mintschema'))).toBeLessThan(disk.events.findIndex(event => event.includes('.mint') && !event.includes('.mintschema')))
   })

   it('Merge keeps the schema here and links a document that would be ahead of it, its fields untouched', async () => {
      const ahead = invoiceSchema({ version: 3, revision: 'revision-3' })
      putSchema(ahead)
      disk.files.set(`${ROOT}/Ahead.mint`, documentFile('ahead', 'Ahead', followingDocument(ahead, 3)))
      disk.files.set(`${ROOT}/Behind.mint`, documentFile('behind', 'Behind', followingDocument(ahead, 1)))
      const tin = throughFile(await (await createFilesystemBackend(ROOT)).collectBinderForTin())
      const backend = await emptyBinder()
      const here = invoiceSchema({ published: invoiceSchema().published.filter(field => field.key !== 'total') })
      putSchema(here)

      expect((await backend.importTin(tin, 'merge')).schemas).toBe(0)

      expect(storedAt(INVOICE_FILE)).toEqual(here)
      expect(linkOf(`${ROOT}/Ahead.mint`)).toEqual({ id: 'invoice', name: 'Invoice', version: 2, revision: 'revision-2', base: here.published })
      expect(linkOf(`${ROOT}/Behind.mint`)).toMatchObject({ version: 1, revision: 'revision-1' })
      const loaded = parseMint(disk.files.get(`${ROOT}/Ahead.mint`)!)!.loaded
      const fields = loaded.kind === 'typst' ? loaded.typst.press!.fields : []
      expect(fields.map(field => field.key)).toEqual(ahead.draft.map(field => field.key))
      expect(fields.find(field => field.key === 'total')).not.toHaveProperty('schemaFieldId')
      expect(fields.find(field => field.key === 'items')?.schemaFieldId).toBe('id:items')
   })

   it('Merge lets go of a schema that has no saved version here', async () => {
      const tin = throughFile(await (await binderWithInvoices()).collectBinderForTin())
      const backend = await emptyBinder()
      putSchema(newSchemaRecord('invoice', 'Invoice', TIMESTAMP))
      await backend.importTin(tin, 'merge')
      expect(linkOf(`${ROOT}/Clients/Bill.mint`)).toBeUndefined()
      expect(disk.files.get(`${ROOT}/Clients/Bill.mint`)).not.toContain('schemaFieldId')
   })

   it('an old Tin merges as before and creates no schema folder', async () => {
      const old: TinFile = { documinterTin: true, schemaVersion: 1, exportedAt: '', templates: [], folders: [], documents: [
         { id: 'old', kind: 'documint', meta: { title: 'Old', fields: [] }, folderId: '0', sortOrder: 0, createdAt: TIMESTAMP, updatedAt: TIMESTAMP, docTheme: 'light', docAccent: '#2dcea8', sections: [] },
      ] }
      const backend = await createFilesystemBackend(ROOT)
      expect(await backend.importTin(throughFile(old), 'merge')).toEqual({ templates: 0, folders: 0, documents: 1, schemas: 0 })
      expect(disk.directories.has(SCHEMAS)).toBe(false)
   })
})

// ###########
// # REPLACE #
// ###########

describeWithIndex('Replace', () => {
   const liveFiles = (): string[] => disk.under(ROOT).filter(path => !path.includes('/.documinter/'))

   async function replaceable(): Promise<{ backend: BinderBackend; tin: TinFile }> {
      const tin = throughFile(await (await binderWithInvoices()).collectBinderForTin())
      const backend = await emptyBinder()
      await backend.createSchema(newSchemaRecord('mine', 'Mine', TIMESTAMP))
      disk.files.set(`${ROOT}/Notes.mint`, documentFile('notes', 'Notes', buildPressFixture()))
      disk.events = []
      return { backend, tin }
   }

   it('restores the schemas with their ids and skips, and wipes the ones here', async () => {
      const { backend, tin } = await replaceable()
      watcher.hidden = []
      expect(await backend.importTin(tin, 'replace')).toMatchObject({ documents: 2, schemas: 2 })
      expect((await backend.listSchemas()).map(schema => schema.id).sort()).toEqual(['invoice', 'receipt'])
      const [template] = await backend.listTemplates()
      expect(storedAt(INVOICE_FILE)).toEqual(invoiceSchema({ skipped: { bill: 'revision-2', [template.id]: 'revision-2' } }))
      expect(watcher.hidden).toContain(SCHEMAS)
      expect((await backend.getDocumentRecord('bill'))?.schema?.id).toBe('invoice')
   })

   it('stages every schema before anything here moves', async () => {
      const { backend, tin } = await replaceable()
      await backend.importTin(tin, 'replace')
      const lastStaged = disk.events.findLastIndex(event => event.startsWith('write') && event.includes('.mintschema'))
      const firstMove = disk.events.findIndex(event => event.includes('-> ') && event.includes('import-backup'))
      expect(lastStaged).toBeGreaterThan(-1)
      expect(lastStaged).toBeLessThan(firstMove)
   })

   it.each([
      ['the schemas here cannot be moved aside', (from: string) => from === SCHEMAS],
      ['a document here cannot be moved aside', (from: string) => from === `${ROOT}/Notes.mint`],
      ['the new schemas cannot be moved in', (from: string) => from.endsWith('import-staging/.schemas')],
   ])('leaves the Binder as it was when %s', async (_case, isRefused) => {
      const { backend, tin } = await replaceable()
      const before = new Map(liveFiles().map(path => [path, disk.files.get(path)]))
      disk.failOn = (call, from) => call === 'rename' && isRefused(from)

      await expect(backend.importTin(tin, 'replace')).rejects.toMatch('refused')

      expect(new Map(liveFiles().map(path => [path, disk.files.get(path)]))).toEqual(before)
   })

   describe('with the backup of a Replace that never finished', () => {
      const LEFTOVER = `${ROOT}/.documinter/import-backup`

      async function withLeftover(): Promise<{ backend: BinderBackend; tin: TinFile }> {
         const prepared = await replaceable()
         disk.directories.add(LEFTOVER)
         disk.files.set(`${LEFTOVER}/Lost.mint`, 'the only copy')
         return prepared
      }

      const keptCopies = (): string[] => disk.under(`${ROOT}/.documinter`).filter(path => path.endsWith('/Lost.mint'))

      it('keeps it under a dated name, through later Replaces too', async () => {
         const { backend, tin } = await withLeftover()
         await backend.importTin(tin, 'replace')
         await backend.importTin(tin, 'replace')
         expect(keptCopies()).toEqual([expect.stringMatching(/\/import-backup-\d{4}-\d{2}-\d{2}T[\d-]+Z\/Lost\.mint$/)])
         expect(disk.files.get(keptCopies()[0])).toBe('the only copy')
         expect(disk.directories.has(LEFTOVER)).toBe(false)
      })

      it('changes nothing when it cannot be kept', async () => {
         const { backend, tin } = await withLeftover()
         const before = liveFiles()
         disk.failOn = (call, from) => call === 'rename' && from === LEFTOVER
         await expect(backend.importTin(tin, 'replace')).rejects.toMatch('refused')
         expect(liveFiles()).toEqual(before)
         expect(keptCopies()).toEqual([`${LEFTOVER}/Lost.mint`])
      })
   })

   it('runs a save that was waiting on the restored files, without bringing the old schema back', async () => {
      const { backend, tin } = await replaceable()
      const [, late] = await Promise.all([
         backend.importTin(tin, 'replace'),
         backend.updateSchema('mine', schema => ({ ...schema, view: 'cases' })),
      ])
      expect(late).toEqual({ status: 'missing' })
      expect((await backend.listSchemas()).some(schema => schema.id === 'mine')).toBe(false)
   })
})
