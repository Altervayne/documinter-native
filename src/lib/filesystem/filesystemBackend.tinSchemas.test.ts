import { beforeEach, describe, expect, it, vi } from 'vitest'

import { disk } from './fakeDisk'
import { isAvailable, resetDatabases } from './fakeDatabase'
import { parseMint } from './mintFile'
import { parseSchemaFile, serializeSchemaFile } from './schemaFile'
import { TIMESTAMP, documentFile, followingDocument, invoiceSchema } from './schemaTestSupport'
import { parseTemplateFile, serializeTemplateFile } from './templateFile'
import { readTinQuestions } from '../readTinQuestions'
import { newSchemaRecord } from '../schemaRecord'
import { createSchemaSession } from '../schemaSession'
import { TinSchemaMovedError } from '../tinSchemas'
import { parseTin, serializeTin } from '../tinFile'
import { draftFieldsOf, withDraftFields } from '../typst/schemas/schemaDraft'

import type { BinderBackend } from '../binderBackend'
import type { LibraryTemplate } from '../libraryTemplate'
import type { SchemaRecord } from '../schemaRecord'
import type { SchemaTakes } from '../tinSchemas'
import type { TinFile } from '../tinFile'
import type { SchemaLink, TypstDocument } from '../typst/model/types'

// Merging a Tin whose schemas are here at another version, from one Binder to another over the real backend.

const ROOT = 'C:/Binder'
const INVOICE_FILE = `${ROOT}/.schemas/invoice.mintschema`
const TEMPLATE_FILE = `${ROOT}/.templates/invoice-page.mintplate`

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./fakeDisk')).fakeFileSystem, watch: async () => () => {} }))
vi.mock('@tauri-apps/plugin-sql', async () => ({ default: (await import('./fakeDatabase')).default }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => {} }))

import { createFilesystemBackend } from './filesystemBackend'

// ############
// # FIXTURES #
// ############

function putSchema(schema: SchemaRecord, fileName = 'invoice'): void {
   disk.directories.add(`${ROOT}/.schemas`)
   disk.files.set(`${ROOT}/.schemas/${fileName}.mintschema`, serializeSchemaFile(schema))
}

function schemaAt(path = INVOICE_FILE): SchemaRecord {
   const read = parseSchemaFile(disk.files.get(path) ?? '')
   if (read.status !== 'ok') throw new Error(read.reason)
   return read.schema
}

function typstAt(path: string): TypstDocument {
   const loaded = parseMint(disk.files.get(path) ?? '')?.loaded
   if (loaded?.kind !== 'typst') throw new Error(`${path} is no Typst document`)
   return loaded.typst
}

const linkAt = (title: string): SchemaLink | undefined => typstAt(`${ROOT}/${title}.mint`).press?.schema

function putTemplate(typst: TypstDocument): void {
   const template: LibraryTemplate = {
      kind: 'typst', id: 'template', name: 'Invoice page', createdAt: 1, updatedAt: 1, startsWith: 'pageTemplateAndText',
      docTheme: 'light', docAccent: '#2dcea8', typst,
   }
   disk.directories.add(`${ROOT}/.templates`)
   disk.files.set(TEMPLATE_FILE, serializeTemplateFile(template))
}

function putDocument(title: string, typst: TypstDocument): void {
   disk.files.set(`${ROOT}/${title}.mint`, documentFile(title.toLowerCase().replaceAll(' ', '-'), title, typst))
}

async function freshBinder(): Promise<void> {
   disk.reset(ROOT)
   resetDatabases()
}

/** The Tin of a Binder at `version`: a document and a template at its revision, one at the version before it and one at
 *  another revision under the same number. */
async function tinAt(version: number, revision: string, changes: Partial<SchemaRecord> = {}): Promise<TinFile> {
   await freshBinder()
   const schema = invoiceSchema({ version, revision, ...changes })
   putSchema(schema)
   putTemplate(followingDocument(schema, version, revision))
   putDocument('Tin current', followingDocument(schema, version, revision))
   putDocument('Tin before', followingDocument(schema, Math.max(1, version - 1), `${revision}-before`))
   putDocument('Tin aside', followingDocument(schema, version, `${revision}-aside`))
   const tin = parseTin(serializeTin(await (await createFilesystemBackend(ROOT)).collectBinderForTin()))!
   await freshBinder()
   return tin
}

const ours = (changes: Partial<SchemaRecord> = {}): SchemaRecord => invoiceSchema({
   version: 3, revision: 'ours', published: invoiceSchema().published.filter(field => field.key !== 'total'),
   draft: invoiceSchema().published.filter(field => field.key !== 'total'), skipped: { 'here-before': 'ours' }, ...changes,
})

/** The Binder here: our version 3, a document at it and one behind. */
async function binderHere(schema = ours()): Promise<BinderBackend> {
   putSchema(schema)
   putDocument('Here current', followingDocument(schema, 3, 'ours'))
   putDocument('Here before', followingDocument(schema, 2, 'ours-before'))
   return createFilesystemBackend(ROOT)
}

const takeInvoice: SchemaTakes = new Map([['invoice', 'ours']])

const userFiles = (): Map<string, string | undefined> =>
   new Map(disk.under(ROOT).filter(path => !path.includes('/.documinter/')).map(path => [path, disk.files.get(path)]))

/** No document or template follows a version its schema has not reached. */
function expectNoneAhead(): void {
   const schema = schemaAt()
   const paths = [...userFiles().keys()]
   const links = [
      ...paths.filter(path => path.endsWith('.mint')).map(path => typstAt(path).press?.schema),
      ...paths.filter(path => path.endsWith('.mintplate')).map(templateLink),
   ].filter(link => link !== undefined)
   expect(links.length).toBeGreaterThan(4)
   for (const link of links) {
      if (link.revision === schema.revision) expect(link.version).toBeLessThanOrEqual(schema.version)
      else expect(link.version).toBeLessThan(schema.version)
   }
}

function templateLink(path = TEMPLATE_FILE): SchemaLink | undefined {
   const template = parseTemplateFile(disk.files.get(path) ?? '')
   return template !== null && 'kind' in template ? template.typst.press?.schema : undefined
}

beforeEach(freshBinder)

const describeWithIndex = isAvailable ? describe : describe.skip

// #########
// # TABLE #
// #########

const VERSIONS: [string, number][] = [['newer', 5], ['older', 2], ['same number, another revision', 3]]

describeWithIndex.each(VERSIONS)('a Tin with a schema at a version that is %s', (_case, version) => {
   it('kept here: the schema and its documents stay, those of the Tin never pass it', async () => {
      const tin = await tinAt(version, 'theirs')
      const backend = await binderHere()
      const before = userFiles()

      expect(await backend.importTin(tin, 'merge')).toMatchObject({ documents: 3, templates: 1, schemas: 0 })

      for (const [path, text] of before) expect(disk.files.get(path), path).toBe(text)
      const relinked = { id: 'invoice', name: 'Invoice', version: 3, revision: 'ours', base: ours().published }
      for (const [link, theirVersion, revision] of [
         [linkAt('Tin current'), version, 'theirs'], [templateLink(), version, 'theirs'],
         [linkAt('Tin before'), version - 1, 'theirs-before'], [linkAt('Tin aside'), version, 'theirs-aside'],
      ] as const) {
         if (theirVersion < 3) expect(link).toMatchObject({ version: theirVersion, revision, base: tin.schemas![0].published })
         else expect(link).toEqual(relinked)
      }
      expectNoneAhead()
   })

   it('taken from the Tin: our next version with its fields, and only its own revision is up to date', async () => {
      const tin = await tinAt(version, 'theirs', { samples: [], cards: {}, placed: [], images: undefined, activeSample: undefined, name: 'Their invoice' })
      const backend = await binderHere()
      const before = userFiles()

      expect(await backend.importTin(tin, 'merge', undefined, takeInvoice)).toMatchObject({ documents: 3, schemas: 1 })

      const { published } = tin.schemas![0]
      const now = schemaAt().savedOn
      expect(schemaAt()).toEqual({ ...ours(), version: 4, revision: 'theirs', published, draft: published, savedOn: now, updatedAt: now })
      expect(now).not.toBe(TIMESTAMP)
      before.delete(INVOICE_FILE)
      for (const [path, text] of before) expect(disk.files.get(path), path).toBe(text)

      expect(linkAt('Tin current')).toMatchObject({ version: 4, revision: 'theirs', base: published })
      expect(templateLink()).toMatchObject({ version: 4, revision: 'theirs' })
      expect(linkAt('Tin before')).toMatchObject({ version: Math.min(version - 1, 3), revision: 'theirs-before' })
      expect(linkAt('Tin aside')).toMatchObject({ version: Math.min(version, 3), revision: 'theirs-aside' })
      expectNoneAhead()

      // The index says the same as the files.
      const records = await backend.listDocuments()
      expect(records.find(record => record.meta.title === 'Tin current')?.schema).toMatchObject({ version: 4, revision: 'theirs' })
      expect(records.find(record => record.meta.title === 'Here current')?.schema).toMatchObject({ version: 3, revision: 'ours' })
   })
})

describeWithIndex('merging schemas that are here', () => {
   it('writes the schema before any document', async () => {
      const tin = await tinAt(5, 'theirs')
      const backend = await binderHere()
      disk.events = []
      await backend.importTin(tin, 'merge', undefined, takeInvoice)
      const isSchema = (event: string): boolean => event.includes('.mintschema')
      expect(disk.events.findLastIndex(isSchema)).toBeLessThan(disk.events.findIndex(event => event.startsWith('write') && event.endsWith('.mint')))
   })

   it('removes from a document kept on our version the ids that version does not hold', async () => {
      const tin = await tinAt(5, 'theirs')
      await (await binderHere()).importTin(tin, 'merge')
      const fields = typstAt(`${ROOT}/Tin current.mint`).press!.fields
      expect(fields.map(field => field.key)).toEqual(invoiceSchema().published.map(field => field.key))
      expect(fields.find(field => field.key === 'total')).not.toHaveProperty('schemaFieldId')
      expect(fields.find(field => field.key === 'items')?.schemaFieldId).toBe('id:items')
   })

   it('answers for each schema apart, and brings one that is unknown here', async () => {
      await freshBinder()
      const bill = invoiceSchema({ id: 'bill', name: 'Bill', version: 6, revision: 'their-bill' })
      putSchema(invoiceSchema({ version: 5, revision: 'theirs' }))
      putSchema(bill, 'bill')
      putSchema(invoiceSchema({ id: 'new', name: 'New', version: 2, revision: 'their-new' }), 'new')
      putDocument('Follows new', followingDocument({ ...bill, id: 'new' }, 2, 'their-new'))
      const tin = await (await createFilesystemBackend(ROOT)).collectBinderForTin()
      await freshBinder()
      putSchema(invoiceSchema({ id: 'bill', name: 'Bill', version: 1, revision: 'our-bill' }), 'bill')
      const backend = await binderHere()

      expect((await backend.importTin(tin, 'merge', undefined, new Map([['bill', 'our-bill']]))).schemas).toBe(2)

      expect(schemaAt()).toEqual(ours())
      expect(schemaAt(`${ROOT}/.schemas/bill.mintschema`)).toMatchObject({ version: 2, revision: 'their-bill' })
      expect(schemaAt(`${ROOT}/.schemas/new.mintschema`)).toMatchObject({ id: 'new', version: 2, revision: 'their-new' })
      expect(linkAt('Follows new')).toMatchObject({ id: 'new', version: 2, revision: 'their-new' })
   })

   it('carries the skip of the version that ends up here, on the new id of its document', async () => {
      const tin = await tinAt(5, 'theirs')
      tin.documents.find(document => document.meta.title === 'Tin before')!.skippedRevision = 'theirs'
      tin.documents.find(document => document.meta.title === 'Tin aside')!.skippedRevision = 'ours'
      const idOf = async (backend: BinderBackend, title: string): Promise<string> => (await backend.listDocuments()).find(record => record.meta.title === title)!.id

      const taking = await binderHere()
      await taking.importTin(tin, 'merge', undefined, takeInvoice)
      expect(schemaAt().skipped).toEqual({ 'here-before': 'ours', [await idOf(taking, 'Tin before')]: 'theirs' })

      await freshBinder()
      const keeping = await binderHere()
      await keeping.importTin(tin, 'merge')
      expect(schemaAt()).toMatchObject({ version: 3, revision: 'ours', skipped: { 'here-before': 'ours', [await idOf(keeping, 'Tin aside')]: 'ours' } })
      expect(Object.keys(schemaAt().skipped)).toHaveLength(2)
   })

   it('gives an unversioned, empty schema here its first version', async () => {
      const tin = await tinAt(5, 'theirs')
      putSchema(newSchemaRecord('invoice', 'Invoice', TIMESTAMP))
      const backend = await createFilesystemBackend(ROOT)
      await backend.importTin(tin, 'merge', undefined, new Map([['invoice', null]]))
      expect(schemaAt()).toMatchObject({ version: 1, revision: 'theirs' })
      expect(linkAt('Tin current')).toMatchObject({ version: 1, revision: 'theirs' })
      expect(linkAt('Tin before')).toMatchObject({ version: 1, revision: 'theirs-before' })
   })

   it('ignores the choice on a Replace', async () => {
      const tin = await tinAt(5, 'theirs')
      await (await binderHere()).importTin(tin, 'replace', undefined, takeInvoice)
      expect(schemaAt()).toMatchObject({ version: 5, revision: 'theirs' })
   })
})

// ###########
// # REFUSAL #
// ###########

describeWithIndex('a schema that changed since it was chosen', () => {
   it.each([
      ['a draft', ours({ draft: invoiceSchema().draft })],
      ['another version', ours({ version: 4, revision: 'ours-later' })],
   ])('with %s stops the merge before anything is written', async (_case, schema) => {
      const tin = await tinAt(5, 'theirs')
      const backend = await binderHere(schema)
      const before = userFiles()
      disk.events = []
      await expect(backend.importTin(tin, 'merge', undefined, takeInvoice)).rejects.toBeInstanceOf(TinSchemaMovedError)
      expect(userFiles()).toEqual(before)
      expect(disk.events).toEqual([])
   })
})

// ###########
// # FAILURE #
// ###########

describeWithIndex('a merge that fails', () => {
   async function prepared(): Promise<{ backend: BinderBackend; tin: TinFile }> {
      const tin = await tinAt(5, 'theirs')
      const extra: SchemaRecord = invoiceSchema({ id: 'new', name: 'New', version: 1, revision: 'their-new' })
      const [first, ...others] = tin.documents
      const folder = { id: 'f', name: 'Clients', parentId: '0', sortOrder: 5, createdAt: 'then', updatedAt: 'then' }
      const inner = { ...folder, id: 'g', name: 'Old', parentId: 'f' }
      tin.schemas = [...tin.schemas!, extra]
      tin.folders = [folder, inner]
      tin.documents = [{ ...first, folderId: 'f' }, ...others.map(document => ({ ...document, folderId: 'g' }))]
      disk.directories.add(`${ROOT}/Clients`)
      disk.files.set(`${ROOT}/Clients/Notes.mint`, documentFile('notes', 'Notes', followingDocument(ours(), 1)))
      return { backend: await binderHere(), tin }
   }

   it.each([
      ['a schema taken', (call: string, path: string) => call === 'writeTextFile' && path.endsWith('invoice.mintschema.tmp')],
      ['a schema brought', (call: string, path: string) => call === 'rename' && path.endsWith('new.mintschema.tmp')],
      ['a folder', (call: string, path: string) => call === 'mkdir' && path.endsWith('/Old')],
      ['the first document', (call: string, path: string) => call === 'writeTextFile' && path.endsWith('.mint')],
      ['the last document', (call: string, path: string) => call === 'writeTextFile' && path.endsWith('/Tin before.mint')],
      ['a template', (call: string, path: string) => call === 'writeTextFile' && path.endsWith('.mintplate')],
   ])('at %s puts the Binder back as it was, files, folders and index', async (_case, isRefused) => {
      const { backend, tin } = await prepared()
      const files = userFiles()
      const folders = new Set([...disk.directories].filter(path => !path.endsWith('/.templates')))
      const records = await backend.listDocuments()
      const folderRecords = await backend.listAllFolders()
      disk.failOn = isRefused

      await expect(backend.importTin(tin, 'merge', undefined, takeInvoice)).rejects.toMatch('refused')

      disk.failOn = null
      expect(userFiles()).toEqual(files)
      expect(new Set([...disk.directories].filter(path => !path.endsWith('/.templates')))).toEqual(folders)
      expect(await backend.listDocuments()).toEqual(records)
      expect(await backend.listAllFolders()).toEqual(folderRecords)

      // The same merge goes through afterwards.
      expect(await backend.importTin(tin, 'merge', undefined, takeInvoice)).toMatchObject({ documents: 3, schemas: 2 })
      expect(schemaAt()).toMatchObject({ version: 4, revision: 'theirs' })
   })

   it('leaves the open editor on its schema, its next save no conflict', async () => {
      const { backend, tin } = await prepared()
      const session = createSchemaSession(backend)
      await session.open('invoice')
      disk.failOn = (call, path) => call === 'writeTextFile' && path.endsWith('.mint')
      await expect(backend.importTin(tin, 'merge', undefined, takeInvoice)).rejects.toMatch('refused')
      disk.failOn = null
      session.edit(draft => withDraftFields(draft, draftFieldsOf(draft).slice(1)))
      expect(await session.flush()).toBe(true)
      expect(schemaAt()).toMatchObject({ version: 3, revision: 'ours' })
      expect(schemaAt().draft).toHaveLength(ours().draft.length - 1)
   })
})

// ##########
// # EDITOR #
// ##########

describeWithIndex('the open editor', () => {
   it('has its edits saved before the question, which then refuses to replace them', async () => {
      const tin = await tinAt(5, 'theirs')
      const backend = await binderHere()
      const session = createSchemaSession(backend)
      await session.open('invoice')
      expect(await readTinQuestions(backend, session, tin)).toMatchObject([{ here: { version: 3 }, inTin: { version: 5 }, hasDraft: false, behindCount: 2 }])

      session.edit(draft => withDraftFields(draft, draftFieldsOf(draft).slice(1)))
      expect(await readTinQuestions(backend, session, tin)).toMatchObject([{ hasDraft: true }])
      expect(schemaAt().draft).toHaveLength(ours().draft.length - 1)
   })

   it('counts as edited when its edits cannot be saved', async () => {
      const tin = await tinAt(5, 'theirs')
      const backend = await binderHere()
      const session = createSchemaSession(backend)
      await session.open('invoice')
      session.edit(draft => withDraftFields(draft, draftFieldsOf(draft).slice(1)))
      disk.failOn = call => call === 'writeTextFile'
      expect(await readTinQuestions(backend, session, tin)).toMatchObject([{ here: { draft: ours().draft }, hasDraft: true }])
   })

   it('shows the version taken once read again, and never writes over it', async () => {
      const tin = await tinAt(5, 'theirs')
      const backend = await binderHere()
      const session = createSchemaSession(backend)
      await session.open('invoice')
      await backend.importTin(tin, 'merge', undefined, takeInvoice)
      const taken = disk.files.get(INVOICE_FILE)

      // An edit made before the editor read the file again is asked about.
      session.edit(draft => withDraftFields(draft, draftFieldsOf(draft).slice(1)))
      expect(await session.flush()).toBe(false)
      expect(session.getOpen()?.conflict).toMatchObject({ version: 4, revision: 'theirs' })
      expect(disk.files.get(INVOICE_FILE)).toBe(taken)

      session.takeDisk()
      expect(session.getOpen()).toMatchObject({ record: { version: 4, revision: 'theirs' }, canUndo: false })
      expect(await session.flush()).toBe(true)
      expect(disk.files.get(INVOICE_FILE)).toBe(taken)
   })
})
