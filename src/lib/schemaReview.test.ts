import { beforeEach, describe, expect, it, vi } from 'vitest'

import { disk } from './filesystem/fakeDisk'
import { isAvailable, resetDatabases } from './filesystem/fakeDatabase'
import { TIMESTAMP, documentFile, followingDocument, invoiceSchema } from './filesystem/schemaTestSupport'
import { parseMint } from './filesystem/mintFile'
import { parseSchemaFile, serializeSchemaFile } from './filesystem/schemaFile'
import { serializeTemplateFile } from './filesystem/templateFile'
import { createFilesystemBackend } from './filesystem/filesystemBackend'
import { clearErrorLog, getErrorSnapshot } from './errors'
import { translations } from './i18n'
import { appliedRows, effectOf, lookText } from '../organisms/SchemaReview/reviewWords'
import { createSchemaReview, tabReviewKey } from './schemaReview'
import { pressOf } from './typst/model/pressLayer'
import { renameField } from './typst/model/pressFieldOperations'

import type { BinderBackend } from './binderBackend'
import type { ReviewSnapshot, ReviewTab, ReviewTabs, SchemaReview } from './schemaReview'
import type { SchemaRecord } from './schemaRecord'
import type { TypstDocument } from './typst/model/types'

// The review over the real backend and a disk in memory: what is listed, what each update writes, and what is left alone
// when something changed since it was shown.

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./filesystem/fakeDisk')).fakeFileSystem, watch: async () => () => {} }))
vi.mock('@tauri-apps/plugin-sql', async () => ({ default: (await import('./filesystem/fakeDatabase')).default }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => {} }))

const ROOT = 'C:/Binder'
const SCHEMA_PATH = `${ROOT}/.schemas/invoice.mintschema`

const before = invoiceSchema()
/** `total` is called `amountDue`, and `reference` is new. */
const renamed = before.published.map(field => (field.key === 'total' ? { ...field, key: 'amountDue' } : field))
const schema = invoiceSchema({ version: 3, revision: 'revision-3', published: [...renamed, { key: 'reference', type: 'string', schemaFieldId: 'id:reference' }] })

const plain = followingDocument(before, 2)
const asked = renameField(plain, 'total', 'sum').document
const blocked: TypstDocument = { ...plain, press: { ...pressOf(plain), samples: [{ id: 'one', name: 'Late payer', json: '{"total": 1, "amountDue": 2}' }] } }

const pathOf = (title: string): string => `${ROOT}/${title}.mint`
const fileOf = (title: string): string => disk.files.get(pathOf(title))!
const put = (id: string, title: string, typst: TypstDocument): void => { disk.files.set(pathOf(title), documentFile(id, title, typst)) }
function typstIn(title: string): TypstDocument {
   const loaded = parseMint(fileOf(title))?.loaded
   if (loaded?.kind !== 'typst') throw new Error(`${title} is not a document`)
   return loaded.typst
}
const revisionOf = (title: string): string | undefined => typstIn(title).press?.schema?.revision
const keysOf = (title: string): string[] => typstIn(title).press!.fields.map(field => field.key)
const schemaFile = (): SchemaRecord => {
   const read = parseSchemaFile(disk.files.get(SCHEMA_PATH)!)
   if (read.status !== 'ok') throw new Error('no schema')
   return read.schema
}

let backend: BinderBackend
let review: SchemaReview
let openTabs: ReviewTab[]
let opening: Set<string>
let skipped: Map<string, string>
let stop: () => void
const onWritten = vi.fn()

const tabs: ReviewTabs = {
   list:   () => openTabs,
   isOpen: id => opening.has(id) || openTabs.some(tab => tab.documentId === id),
   update: async (tabKey, change) => {
      const tab = openTabs.find(candidate => candidate.tabKey === tabKey)
      if (tab === undefined) return { status: 'closed' }
      if (tab.isReadOnly) return { status: 'read-only' }
      const typst = change(tab.typst)
      if (typst === null) return { status: 'refused' }
      openTabs = openTabs.map(other => (other === tab ? { ...tab, typst } : other))
      return { status: 'updated', isSaved: tab.documentId !== null }
   },
   skippedRevision: tabKey => skipped.get(tabKey),
   skip:            (tabKey, revision) => { skipped.set(tabKey, revision) },
}
const tab = (more: Partial<ReviewTab>): ReviewTab => ({ tabKey: 'tab-1', documentId: null, title: 'In a tab', typst: plain, hasEdits: false, isReadOnly: false, ...more })

const shown = (): ReviewSnapshot => review.getSnapshot()
const entry = (key: string) => shown().entries.find(candidate => candidate.key === key)
const states = (): string[] => shown().entries.map(({ title, state, problem }) => [title, state, ...(problem === null ? [] : [problem])].join(' ')).sort()
const read = (): Promise<void> => vi.waitFor(() => { if (shown().isReading || shown().isBusy) throw new Error('still reading') }, 5000)

async function open(): Promise<void> {
   backend = await createFilesystemBackend(ROOT)
   review = createSchemaReview({ backend, tabs, schemaId: 'invoice', firstKey: null })
   stop = review.start(onWritten)
   await read()
}

beforeEach(() => {
   disk.reset(ROOT)
   resetDatabases()
   clearErrorLog()
   onWritten.mockClear()
   openTabs = []
   opening = new Set()
   skipped = new Map()
   disk.directories.add(`${ROOT}/.schemas`)
   disk.files.set(SCHEMA_PATH, serializeSchemaFile(schema))
   put('one', 'One', plain)
   put('two', 'Two', plain)
   put('asked', 'Asked', asked)
   put('blocked', 'Blocked', blocked)
   put('current', 'Current', followingDocument(schema, 3))
})

const describeWithIndex = isAvailable ? describe : describe.skip

describeWithIndex('what is listed', () => {
   it('every follower behind by what it needs, with nothing written', async () => {
      disk.directories.add(`${ROOT}/.templates`)
      disk.files.set(`${ROOT}/.templates/monthly.mintplate`, serializeTemplateFile({
         kind: 'typst', id: 'monthly', name: 'Monthly', createdAt: 1, updatedAt: 2, startsWith: 'pageTemplateAndText', docTheme: 'light', docAccent: '#2dcea8', typst: plain,
      }))
      const files = new Map([...disk.files])
      await open()
      expect(states()).toEqual(['Asked look', 'Blocked look', 'Monthly ready', 'One ready', 'Two ready'])
      expect(entry('document:blocked')).toMatchObject({ canUpdate: true, differences: 1 })
      expect(entry('document:blocked')?.rows.find(row => row.verdict === 'blocked')?.takenIn).toEqual(['Late payer'])
      expect(entry('document:one')?.rows.find(row => row.change.kind === 'renamed')?.places.map(node => node?.id)).toEqual(['items-table'])
      for (const [path, text] of files) expect(disk.files.get(path)).toBe(text)

      await review.update('template:monthly')
      expect(entry('template:monthly')).toMatchObject({ state: 'updated', hasCopy: true })
      stop()
   })

   it('an open document as its tab holds it, one never saved, and a recovery copy that takes no update', async () => {
      openTabs = [
         tab({ documentId: 'one', title: 'One', typst: asked, hasEdits: true }),
         tab({ tabKey: 'tab-2', title: 'New' }),
         tab({ tabKey: 'tab-3', title: 'Copy', isReadOnly: true }),
      ]
      await open()
      expect(states()).toEqual(['Asked look', 'Blocked look', 'Copy look readOnly', 'New ready', 'One look', 'Two ready'])
      expect(entry(tabReviewKey(openTabs[2]))).toMatchObject({ canUpdate: false })
      await review.updateReady()
      expect(entry('tab:tab-2')).toMatchObject({ state: 'updated', isUnsaved: true })
      expect(openTabs[2].typst).toBe(plain)
      expect(openTabs[0].typst).toBe(asked)
      stop()
   })
})

describeWithIndex('updating', () => {
   it('takes all that are ready, leaves the asked and the blocked, and goes on after one that fails', async () => {
      await open()
      const untouched = [fileOf('Asked'), fileOf('Blocked'), fileOf('Current')]
      const old = fileOf('One')
      disk.failOn = (call, _path, target) => call === 'rename' && target === pathOf('One')
      await review.updateReady()
      disk.failOn = null
      await read()
      expect(fileOf('One')).toBe(old)
      expect(revisionOf('Two')).toBe('revision-3')
      expect([fileOf('Asked'), fileOf('Blocked'), fileOf('Current')]).toEqual(untouched)
      expect(states()).toEqual(['Asked look', 'Blocked look', 'One look failed', 'Two updated'])
      expect(getErrorSnapshot().session.some(report => report.operation === 'schema.update')).toBe(true)

      await review.update('document:one')
      expect(entry('document:one')?.state).toBe('updated')
      expect(keysOf('One')).toContain('amountDue')
      expect(typstIn('One').press?.schema).toMatchObject({ version: 3, revision: 'revision-3', base: schema.published })
      stop()
   })

   it('never takes a value or a place away with all the others: such a document says what goes and is updated alone', async () => {
      const retyped = before.published.map(field => {
         const { key, schemaFieldId } = field
         return key === 'items' || key === 'total' ? { key, schemaFieldId, type: 'object' as const, fields: field.fields ?? [] } : field
      })
      disk.files.set(SCHEMA_PATH, serializeSchemaFile({ ...schema, published: retyped }))
      await open()
      expect(states()).toEqual(['Asked look', 'Blocked look', 'One look', 'Two look'])
      const files = [fileOf('One'), fileOf('Two')]
      await review.updateReady()
      expect([fileOf('One'), fileOf('Two')]).toEqual(files)

      const one = entry('document:one')!
      expect(lookText(one, translations.en)).toBe('2 changes take something away here')
      expect(appliedRows(one).map(row => [row.change.after?.path, effectOf(row, one, translations.en)])).toEqual([
         ['items', 'Follows in 1 place: Table. Removed from 1 place: Table. 1 repeat is removed: Table. In 1 sample, the value is kept whole. In 1 sample, only the first item is kept'],
         ['total', 'Removed from 1 place: Table. The 2 sample values do not fit and are emptied'],
      ])
      expect(effectOf(appliedRows(one)[1], one, translations.fr)).toBe('Retiré de 1 endroit : Tableau. Les 2 valeurs d\'exemple ne conviennent pas et sont vidées')
      await review.update('document:one')
      expect(revisionOf('One')).toBe('revision-3')
      stop()
   })

   it('writes what was answered, and leaves out what is blocked', async () => {
      await open()
      const row = entry('document:asked')!.rows.find(({ verdict }) => verdict === 'question')!
      await review.answer('document:asked', `${row.change.kind}:${row.change.fieldId}`, 'schema')
      expect(entry('document:asked')).toMatchObject({ state: 'look', problem: null, canUpdate: true })
      await review.update('document:asked')
      expect(keysOf('Asked')).toContain('amountDue')
      expect(keysOf('Asked')).not.toContain('sum')

      await review.update('document:blocked')
      expect(revisionOf('Blocked')).toBe('revision-3')
      expect(keysOf('Blocked')).toEqual(expect.arrayContaining(['total', 'reference']))
      stop()
   })

   it('writes nothing after a new version was saved, and shows the changes to that one', async () => {
      await open()
      const files = [fileOf('One'), fileOf('Two')]
      disk.files.set(SCHEMA_PATH, serializeSchemaFile({ ...schema, version: 4, revision: 'revision-4' }))
      await review.updateReady()
      await read()
      expect([fileOf('One'), fileOf('Two')]).toEqual(files)
      expect(shown()).toMatchObject({ isNewVersion: true, schema: { version: 4 } })
      expect(states()).toContain('One ready')
      await review.update('document:one')
      expect(revisionOf('One')).toBe('revision-4')
      stop()
   })

   it('updates the text the file holds now when its changes are the same, and shows the new ones when they are not', async () => {
      await open()
      put('one', 'One', { ...plain, flow: plain.flow.slice(0, 3) })
      put('two', 'Two', asked)
      const two = fileOf('Two')
      await review.updateReady()
      expect(typstIn('One').flow).toHaveLength(3)
      expect(revisionOf('One')).toBe('revision-3')
      expect(fileOf('Two')).toBe(two)
      expect(entry('document:two')).toMatchObject({ state: 'look', problem: 'replanned' })
      stop()
   })

   it('says of a document deleted meanwhile that it is gone, and makes no file for it', async () => {
      await open()
      disk.files.delete(pathOf('One'))
      await review.update('document:one')
      expect(entry('document:one')).toMatchObject({ problem: 'gone', canUpdate: false })
      expect(disk.files.has(pathOf('One'))).toBe(false)
      stop()
   })

   it('changes in its tab a document opened since it was listed, and waits for one being opened', async () => {
      await open()
      const old = fileOf('One')
      opening.add('one')
      const updating = review.update('document:one')
      await new Promise(resolve => setTimeout(resolve, 120))
      openTabs = [tab({ documentId: 'one', title: 'One' })]
      opening.clear()
      await updating
      expect(openTabs[0].typst.press?.schema?.revision).toBe('revision-3')
      expect(fileOf('One')).toBe(old)
      expect(entry('document:one')).toMatchObject({ state: 'updated', tabKey: 'tab-1' })
      stop()
   })

   it('stops after the document being written when the review is left', async () => {
      await open()
      disk.failOn = (call, path) => {
         if (call === 'writeTextFile' && path.endsWith('.documinter-tmp')) stop()
         return false
      }
      await review.updateReady()
      disk.failOn = null
      expect([revisionOf('One'), revisionOf('Two')]).toEqual(['revision-3', 'revision-2'])
   })
})

describeWithIndex('skipping and going back', () => {
   it('writes the skip in the schema, by document, and in the tab of one never saved', async () => {
      openTabs = [tab({ title: 'New' })]
      await open()
      await review.skip('document:one')
      expect(schemaFile().skipped).toEqual({ one: 'revision-3' })
      expect(onWritten).toHaveBeenCalledTimes(1)
      await review.skip('tab:tab-1')
      expect(skipped.get('tab-1')).toBe('revision-3')
      await review.read()
      expect(states()).toEqual(['Asked look', 'Blocked look', 'New skipped', 'One skipped', 'Two ready'])
      await review.updateReady()
      expect(revisionOf('One')).toBe('revision-2')
      stop()
   })

   it('puts the old text back, also after a restart, and refuses once the document has changed', async () => {
      await open()
      const old = fileOf('One')
      await review.updateReady()
      stop()

      resetDatabases()
      await open()
      expect(states()).toEqual(['Asked look', 'Blocked look', 'One updated', 'Two updated'])
      await review.restore('document:one')
      expect(fileOf('One')).toBe(old)
      expect(entry('document:one')).toMatchObject({ state: 'ready', hasCopy: false })

      const edited = documentFile('two', 'Two', followingDocument(schema, 3)).replace(TIMESTAMP, '2026-02-02T00:00:00.000Z')
      disk.files.set(pathOf('Two'), edited)
      await review.restore('document:two')
      expect(fileOf('Two')).toBe(edited)
      expect(entry('document:two')).toMatchObject({ restoreProblem: 'changed', hasCopy: false })
      stop()
   })
})
