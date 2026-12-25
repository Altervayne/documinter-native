import { beforeEach, describe, expect, it, vi } from 'vitest'

import { disk } from './fakeDisk'
import { isAvailable, resetDatabases } from './fakeDatabase'
import { documentFile, followingDocument, invoiceSchema, TIMESTAMP } from './schemaTestSupport'
import { parseMint } from './mintFile'
import { parseSchemaFile, serializeSchemaFile } from './schemaFile'
import { parseTemplateFile, serializeTemplateFile } from './templateFile'
import { ROOT_FOLDER_ID } from '../binderConstants'
import { clearErrorLog, getErrorSnapshot } from '../errors'
import { planUpdate } from '../typst/schemas/planUpdate'
import { savedVersionOf } from '../typst/schemas/schemaVersion'

import type { BinderBackend, FollowerRef } from '../binderBackend'
import type { TypstTemplate } from '../typst/templateLibrary/typstTemplate'
import type { TypstDocument } from '../typst/model/types'

// Documents and templates rewritten and put back through the real backend, over a disk in memory. What is checked is
// what the files hold, byte for byte, after a failure or a stop at each step.

const ROOT = 'C:/Binder'
const FILE = `${ROOT}/Late payer.mint`
const TEMPORARY = `${FILE}.documinter-tmp`
const COPIES = `${ROOT}/.schemas/previous`
const TARGET: FollowerRef = { kind: 'document', id: 'doc-1' }

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./fakeDisk')).fakeFileSystem, watch: async () => () => {} }))
vi.mock('@tauri-apps/plugin-sql', async () => ({ default: (await import('./fakeDatabase')).default }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => {} }))

import { createFilesystemBackend } from './filesystemBackend'

const before = invoiceSchema()
const schema = invoiceSchema({
   version: 3, revision: 'revision-3',
   published: [...before.published, { key: 'reference', type: 'string', schemaFieldId: 'id:reference' }],
})
const OLD_TEXT = documentFile('doc-1', 'Late payer', followingDocument(before, 2))

const update = (typst: TypstDocument): TypstDocument | null => planUpdate(typst, savedVersionOf(schema)!).result
const always = (): boolean => true
const revisionIn = (text: string | undefined): string | undefined => {
   const loaded = parseMint(text ?? '')?.loaded
   return loaded?.kind === 'typst' ? loaded.typst.press?.schema?.revision : undefined
}
const copies = (): string[] => disk.under(COPIES)
const strays = (): string[] => [...disk.files.keys()].filter(path => path.endsWith('.documinter-tmp'))
const updateReports = (): number => getErrorSnapshot().session.filter(entry => entry.operation === 'schema.update').length

async function openBinder(): Promise<BinderBackend> {
   return createFilesystemBackend(ROOT)
}

beforeEach(() => {
   disk.reset(ROOT)
   resetDatabases()
   clearErrorLog()
   disk.directories.add(`${ROOT}/.schemas`)
   disk.files.set(`${ROOT}/.schemas/invoice.mintschema`, serializeSchemaFile(schema))
   disk.files.set(FILE, OLD_TEXT)
})

const describeWithIndex = isAvailable ? describe : describe.skip

describeWithIndex('a document rewritten', () => {
   it('writes the copy, then the new text beside the document, then renames it over, then its row', async () => {
      const backend = await openBinder()
      disk.events = []
      const result = await backend.rewriteFollower(TARGET, update, always)
      if (result.status !== 'written') throw new Error(result.status)

      const copy = copies()[0]
      expect(disk.events).toEqual([`mkdir ${COPIES}`, `write ${copy}`, `write ${TEMPORARY}`, `rename ${TEMPORARY} -> ${FILE}`])
      expect(disk.files.get(copy)).toBe(OLD_TEXT)
      const written = parseMint(disk.files.get(FILE)!)!
      expect(revisionIn(disk.files.get(FILE))).toBe('revision-3')
      expect(written).toMatchObject({ id: 'doc-1', createdAt: TIMESTAMP, updatedAt: result.updatedAt, loaded: { meta: { title: 'Late payer' } } })
      expect(await backend.getDocumentRecord('doc-1')).toMatchObject({ updatedAt: result.updatedAt, schema: { revision: 'revision-3' }, folderId: ROOT_FOLDER_ID, sortOrder: 0 })
      expect(await backend.readFollower(TARGET)).toMatchObject({ status: 'ok', hasCopy: true, updatedAt: result.updatedAt })
   })

   // -- A failure at each step: what the disk holds, and that the next try goes through --

   const failures: [string, (call: string, path: string, target?: string) => boolean][] = [
      ['the read', (call, path) => call === 'readTextFile' && path === FILE],
      ['the folder of the copies', (call, path) => call === 'mkdir' && path === COPIES],
      ['the copy', (call, path) => call === 'writeTextFile' && path.startsWith(COPIES)],
      ['the new text', (call, path) => call === 'writeTextFile' && path === TEMPORARY],
      ['the rename', (call, _path, target) => call === 'rename' && target === FILE],
   ]
   it.each(failures)('leaves the old document and nothing else when %s fails', async (_step, failOn) => {
      const backend = await openBinder()
      disk.failOn = failOn
      await expect(backend.rewriteFollower(TARGET, update, always)).rejects.toBeDefined()
      disk.failOn = null
      expect(disk.files.get(FILE)).toBe(OLD_TEXT)
      expect([...copies(), ...strays()]).toEqual([])
      expect(await backend.getDocumentRecord('doc-1')).toMatchObject({ updatedAt: TIMESTAMP, schema: { revision: 'revision-2' } })
      expect((await backend.rewriteFollower(TARGET, update, always)).status).toBe('written')
   })

   it('stops when the second read fails, and keeps the copy while the document cannot be read', async () => {
      const backend = await openBinder()
      let reads = 0
      disk.failOn = (call, path) => call === 'readTextFile' && path === FILE && ++reads > 1
      await expect(backend.rewriteFollower(TARGET, update, always)).rejects.toThrow('Late payer.mint')
      disk.failOn = null
      expect(disk.files.get(FILE)).toBe(OLD_TEXT)
      expect(strays()).toEqual([])
      expect(copies().map(path => disk.files.get(path))).toEqual([OLD_TEXT])
      expect(await backend.readFollower(TARGET)).toMatchObject({ hasCopy: false })
      expect((await backend.rewriteFollower(TARGET, update, always)).status).toBe('written')
      expect(copies()).toHaveLength(1)
   })

   it('counts a rename that went through and still reported a failure', async () => {
      const backend = await openBinder()
      disk.failOn = (call, from, target) => {
         if (call !== 'rename' || target !== FILE) return false
         disk.files.set(FILE, disk.files.get(from)!)
         disk.files.delete(from)
         return true
      }
      expect((await backend.rewriteFollower(TARGET, update, always)).status).toBe('written')
      disk.failOn = null
      expect(revisionIn(disk.files.get(FILE))).toBe('revision-3')
      expect(copies()).toHaveLength(1)
   })

   it('is written when its row could not be, and the row is right at the next opening', async () => {
      const backend = await openBinder()
      let reads = 0
      disk.failOn = (call, path) => call === 'readTextFile' && path === FILE && ++reads > 2
      expect((await backend.rewriteFollower(TARGET, update, always)).status).toBe('written')
      disk.failOn = null
      expect(updateReports()).toBe(1)
      expect(await backend.getDocumentRecord('doc-1')).toMatchObject({ schema: { revision: 'revision-2' } })
      await backend.dispose()
      expect(await (await openBinder()).getDocumentRecord('doc-1')).toMatchObject({ schema: { revision: 'revision-3' } })
   })

   // -- A stop of the program after each step --

   it('opens on a whole document after a stop at any step, and rewrites it then', async () => {
      const first = await openBinder()
      const snapshots: Map<string, string>[] = []
      const record = (): boolean => { snapshots.push(new Map(disk.files)); return false }
      disk.failOn = record
      await first.rewriteFollower(TARGET, update, always)
      disk.failOn = null
      snapshots.push(new Map(disk.files))
      const NEW_TEXT = disk.files.get(FILE)
      expect(snapshots.length).toBeGreaterThan(5)

      for (const files of snapshots) {
         disk.reset(ROOT)
         resetDatabases()
         disk.directories.add(COPIES)
         disk.directories.add(`${ROOT}/.schemas`)
         for (const [path, text] of files) disk.files.set(path, text)
         const reopened = await openBinder()
         const isNew = disk.files.get(FILE) === NEW_TEXT
         if (!isNew) expect(disk.files.get(FILE)).toBe(OLD_TEXT)
         expect(strays()).toEqual([])
         expect((await reopened.listDocuments()).map(document => document.id)).toEqual(['doc-1'])
         expect(await reopened.readFollower(TARGET)).toMatchObject({ status: 'ok', hasCopy: isNew })
         if (!isNew) expect((await reopened.rewriteFollower(TARGET, update, always)).status).toBe('written')
         expect(copies().map(path => disk.files.get(path))).toEqual([OLD_TEXT])
         await reopened.dispose()
      }
   })

   // -- Changed under it --

   it('writes nothing over a document another program changed between the read and the write', async () => {
      const backend = await openBinder()
      const theirs = documentFile('doc-1', 'Late payer', { ...followingDocument(before, 2), flow: [] })
      disk.failOn = (call, path) => { if (call === 'writeTextFile' && path === TEMPORARY) disk.files.set(FILE, theirs); return false }
      expect(await backend.rewriteFollower(TARGET, update, always)).toEqual({ status: 'changed' })
      expect(disk.files.get(FILE)).toBe(theirs)
      expect([...copies(), ...strays()]).toEqual([])
   })

   it.each(['deleted', 'renamed'])('makes no new file for a document %s by another program meanwhile', async how => {
      const backend = await openBinder()
      disk.failOn = (call, path) => {
         if (call !== 'writeTextFile' || path !== TEMPORARY) return false
         if (how === 'renamed') disk.files.set(`${ROOT}/Other.mint`, OLD_TEXT)
         disk.files.delete(FILE)
         return false
      }
      expect(await backend.rewriteFollower(TARGET, update, always)).toEqual({ status: 'changed' })
      expect(disk.files.has(FILE)).toBe(false)
      expect([...copies(), ...strays()]).toEqual([])
      expect(await backend.rewriteFollower(TARGET, update, always)).toEqual({ status: 'gone' })
   })

   it('writes nothing over a document opened meanwhile, nor when the change hands back nothing', async () => {
      const backend = await openBinder()
      expect(await backend.rewriteFollower(TARGET, update, () => false)).toEqual({ status: 'open' })
      expect(await backend.rewriteFollower(TARGET, () => null, always)).toEqual({ status: 'refused' })
      expect(disk.files.get(FILE)).toBe(OLD_TEXT)
      expect([...copies(), ...strays()]).toEqual([])
   })

   it('says a file it cannot read as a document, and another document at its place', async () => {
      const backend = await openBinder()
      disk.files.set(FILE, '{ broken')
      expect(await backend.rewriteFollower(TARGET, update, always)).toEqual({ status: 'unreadable' })
      disk.files.set(FILE, documentFile('doc-9', 'Late payer', followingDocument(before, 2)))
      expect(await backend.rewriteFollower(TARGET, update, always)).toEqual({ status: 'gone' })
      expect(copies()).toEqual([])
   })

   it('runs a save, a move and a deletion asked for meanwhile after it, each on the new text', async () => {
      const backend = await openBinder()
      const folder = await backend.createFolder(ROOT_FOLDER_ID, 'Clients')
      const rewriting = backend.rewriteFollower(TARGET, update, always)
      const moving = backend.moveDocument('doc-1', folder)
      const loading = backend.loadDocument('doc-1')
      expect((await rewriting).status).toBe('written')
      await moving
      expect(disk.files.has(FILE)).toBe(false)
      expect(revisionIn(disk.files.get(`${ROOT}/Clients/Late payer.mint`))).toBe('revision-3')
      const loaded = await loading
      expect(loaded === null || (loaded.kind === 'typst' && loaded.typst.press?.schema?.revision === 'revision-3')).toBe(true)

      const again = backend.rewriteFollower(TARGET, typst => typst, always)
      const deleting = backend.deleteDocument('doc-1')
      expect((await again).status).toBe('written')
      await deleting
      expect(disk.under(`${ROOT}/Clients`)).toEqual([])
      expect(copies()).toEqual([])
   })
})

describeWithIndex('a document put back', () => {
   async function rewritten(): Promise<{ backend: BinderBackend; updatedAt: string }> {
      const backend = await openBinder()
      const result = await backend.rewriteFollower(TARGET, update, always)
      if (result.status !== 'written') throw new Error(result.status)
      return { backend, updatedAt: result.updatedAt }
   }

   it('is the same bytes again, in a later session too, and is behind again', async () => {
      const { backend, updatedAt } = await rewritten()
      await backend.dispose()
      const reopened = await openBinder()
      expect(await reopened.listKeptCopies()).toEqual([TARGET])
      expect(await reopened.restoreFollower(TARGET, updatedAt, always)).toEqual({ status: 'written', updatedAt: TIMESTAMP })
      expect(disk.files.get(FILE)).toBe(OLD_TEXT)
      expect([...copies(), ...strays()]).toEqual([])
      expect(await reopened.getDocumentRecord('doc-1')).toMatchObject({ updatedAt: TIMESTAMP, schema: { revision: 'revision-2' } })
   })

   it('is refused once the document was saved again, and nothing is touched', async () => {
      const { backend, updatedAt } = await rewritten()
      const loaded = (await backend.loadDocument('doc-1'))!
      if (loaded.kind !== 'typst') throw new Error('not a Typst document')
      await new Promise(resolve => setTimeout(resolve, 5))
      await backend.saveDocument({ kind: 'typst', meta: loaded.meta, typst: { ...loaded.typst, flow: [] } }, { docTheme: 'light', docAccent: '#2dcea8' }, 'doc-1')
      const saved = disk.files.get(FILE)
      expect(await backend.readFollower(TARGET)).toMatchObject({ hasCopy: false })
      expect(await backend.restoreFollower(TARGET, updatedAt, always)).toEqual({ status: 'changed' })
      expect(disk.files.get(FILE)).toBe(saved)
   })

   it('is refused once another program changed the text and left the date, and the copy stays', async () => {
      const { backend, updatedAt } = await rewritten()
      const theirs = disk.files.get(FILE)!.replace('Domaine des Aubiers', 'Domaine du Lac')
      expect(theirs).not.toBe(disk.files.get(FILE))
      disk.files.set(FILE, theirs)
      expect(await backend.readFollower(TARGET)).toMatchObject({ updatedAt, hasCopy: false })
      expect(await backend.restoreFollower(TARGET, updatedAt, always)).toEqual({ status: 'changed' })
      expect(disk.files.get(FILE)).toBe(theirs)
      expect(copies().map(path => disk.files.get(path))).toEqual([OLD_TEXT])
   })

   it('is refused while the document is open, or without its copy', async () => {
      const { backend, updatedAt } = await rewritten()
      const written = disk.files.get(FILE)
      expect(await backend.restoreFollower(TARGET, updatedAt, () => false)).toEqual({ status: 'open' })
      disk.files.delete(copies()[0])
      expect(await backend.restoreFollower(TARGET, updatedAt, always)).toEqual({ status: 'no-copy' })
      expect(disk.files.get(FILE)).toBe(written)
   })

   it('keeps the title a move gave it', async () => {
      const { backend, updatedAt } = await rewritten()
      const folder = await backend.createFolder(ROOT_FOLDER_ID, 'Clients')
      disk.files.set(`${ROOT}/Clients/Late payer.mint`, 'taken')
      await backend.moveDocument('doc-1', folder)
      const moved = `${ROOT}/Clients/Late payer 1.mint`
      expect(await backend.readFollower(TARGET)).toMatchObject({ title: 'Late payer 1', hasCopy: true })
      expect(await backend.restoreFollower(TARGET, updatedAt, always)).toMatchObject({ status: 'written' })
      expect(parseMint(disk.files.get(moved)!)!.loaded.meta.title).toBe('Late payer 1')
      expect(revisionIn(disk.files.get(moved))).toBe('revision-2')
   })

   it('goes with a document that was only opened, then moved where its name is taken', async () => {
      const backend = await openBinder()
      await backend.rewriteFollower(TARGET, update, always)
      await backend.loadDocument('doc-1')
      const folder = await backend.createFolder(ROOT_FOLDER_ID, 'Paid')
      disk.files.set(`${ROOT}/Paid/Late payer.mint`, 'taken')
      await backend.moveDocument('doc-1', folder)
      expect(parseMint(disk.files.get(`${ROOT}/Paid/Late payer 1.mint`)!)?.lastOpenedAt).not.toBeNull()
      const read = await backend.readFollower(TARGET)
      expect(read).toMatchObject({ title: 'Late payer 1', hasCopy: true })
      expect((await backend.restoreFollower(TARGET, read.status === 'ok' ? read.updatedAt : '', always)).status).toBe('written')
   })

   it('is refused when a text equal to the title was changed elsewhere in the document', async () => {
      const backend = await openBinder()
      const titled = (title: string) => (typst: TypstDocument): TypstDocument => {
         const [first, ...rest] = typst.flow
         return { ...typst, flow: [{ kind: 'block', id: 'named', type: 'callout', title, richText: [] } as unknown as TypstDocument['flow'][number], first, ...rest] }
      }
      await backend.rewriteFollower(TARGET, typst => titled('Late payer')(update(typst)!), always)
      const text = disk.files.get(FILE)!
      expect(text.split('"title": "Late payer"')).toHaveLength(3)
      const last = text.lastIndexOf('"title": "Late payer"')
      const first = text.indexOf('"title": "Late payer"')
      const place = parseMint(`${text.slice(0, first)}"title": "Other"${text.slice(first + 21)}`)?.loaded.meta.title === 'Other' ? last : first
      disk.files.set(FILE, `${text.slice(0, place)}"title": ""${text.slice(place + 21)}`)
      expect(await backend.readFollower(TARGET)).toMatchObject({ title: 'Late payer', hasCopy: false })
   })

   it('leaves the updated document whole when the write fails, its copy still there', async () => {
      const { backend, updatedAt } = await rewritten()
      const written = disk.files.get(FILE)
      disk.failOn = (call, _path, target) => call === 'rename' && target === FILE
      await expect(backend.restoreFollower(TARGET, updatedAt, always)).rejects.toMatch('rename')
      disk.failOn = null
      expect(disk.files.get(FILE)).toBe(written)
      expect(strays()).toEqual([])
      expect((await backend.restoreFollower(TARGET, updatedAt, always)).status).toBe('written')
   })

   it('keeps the copy of the update before when the next one fails, and only the last one after', async () => {
      const { backend, updatedAt } = await rewritten()
      const earlier = copies()
      disk.failOn = (call, _path, target) => call === 'rename' && target === FILE
      await expect(backend.rewriteFollower(TARGET, typst => typst, always)).rejects.toMatch('rename')
      disk.failOn = null
      expect(copies()).toEqual(earlier)
      expect(await backend.readFollower(TARGET)).toMatchObject({ hasCopy: true, updatedAt })

      const written = disk.files.get(FILE)
      expect((await backend.rewriteFollower(TARGET, typst => typst, always)).status).toBe('written')
      expect(copies().map(path => disk.files.get(path))).toEqual([written])
   })
})

describeWithIndex('a template rewritten', () => {
   const template: TypstTemplate = {
      kind: 'typst', id: 'template-1', name: 'Invoice template', createdAt: 5, updatedAt: 9, startsWith: 'pageTemplateAndText',
      docTheme: 'light', docAccent: '#2dcea8', typst: followingDocument(before, 2), thumbnail: 'data:image/png;base64,AAAA',
   }
   const PATH = `${ROOT}/.templates/invoice-template.mintplate`
   const REFERENCE: FollowerRef = { kind: 'template', id: 'template-1' }

   it('keeps its name, file and dates of creation, is restored as it was, and stays whole on a failure', async () => {
      disk.directories.add(`${ROOT}/.templates`)
      const text = serializeTemplateFile(template)
      disk.files.set(PATH, text)
      const backend = await openBinder()

      disk.failOn = (call, _path, target) => call === 'rename' && target === PATH
      await expect(backend.rewriteFollower(REFERENCE, update, always)).rejects.toMatch('rename')
      disk.failOn = null
      expect(disk.files.get(PATH)).toBe(text)

      const result = await backend.rewriteFollower(REFERENCE, update, always)
      if (result.status !== 'written') throw new Error(result.status)
      const written = parseTemplateFile(disk.files.get(PATH)!)!
      expect(written).toMatchObject({ id: 'template-1', name: 'Invoice template', createdAt: 5, updatedAt: Number(result.updatedAt), thumbnail: template.thumbnail })
      expect(disk.under(`${ROOT}/.templates`)).toEqual([PATH])
      expect(await backend.restoreFollower(REFERENCE, result.updatedAt, always)).toEqual({ status: 'written', updatedAt: '9' })
      expect(disk.files.get(PATH)).toBe(text)

      await backend.rewriteFollower(REFERENCE, update, always)
      await backend.deleteTemplate('template-1')
      expect([...copies(), ...disk.under(`${ROOT}/.templates`)]).toEqual([])
   })
})

describeWithIndex('a document duplicated', () => {
   it('is not told of the version its source skips either', async () => {
      disk.files.set(`${ROOT}/.schemas/invoice.mintschema`, serializeSchemaFile({ ...schema, skipped: { 'doc-1': 'revision-3' } }))
      const backend = await openBinder()
      const copy = await backend.duplicateDocument('doc-1')
      const stored = parseSchemaFile(disk.files.get(`${ROOT}/.schemas/invoice.mintschema`)!)
      expect(stored).toMatchObject({ status: 'ok', schema: { skipped: { 'doc-1': 'revision-3', [copy]: 'revision-3' } } })
   })
})
