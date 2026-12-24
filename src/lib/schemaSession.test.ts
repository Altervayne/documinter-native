import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { disk } from './filesystem/fakeDisk'
import { AUTOSAVE_MS, RETRY_MS, createSchemaSession } from './schemaSession'
import { addLine, moveRow, removeRow } from './typst/schemas/schemaDraft'
import { idsByPath } from './typst/schemas/schemaFixtures'
import { newLineSettings } from './typst/schemas/writtenNotation'

import type { SchemaRecord } from './schemaRecord'
import type { SchemaBackend, SchemaSession, SessionEdit } from './schemaSession'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./filesystem/fakeDisk')).fakeFileSystem }))

import { TEST_BINDER as ROOT, changeSchemaOnDisk as changeOnDisk, schemaFiles as files, schemaOnDisk as onDisk, schemaTestBackend } from './schemaTestBackend'

// The session over the real store of schema files, on a disk in memory.

let backend: SchemaBackend
let notifyChange: () => void
let session: SchemaSession
let retries: ((() => void) | null)[]
let disconnect: () => void

function adding(name: string, id = name): SessionEdit {
   return draft => addLine(draft, null, 0, id, newLineSettings(name))
}

const paths = (): string[] => Object.keys(idsByPath(session.getOpen()?.record.draft ?? []))

async function openInvoice(...fields: string[]): Promise<void> {
   await session.openNew()
   session.setName('Invoice')
   for (const field of fields) session.edit(adding(field))
   await session.flush()
}

beforeEach(() => {
   vi.useFakeTimers()
   disk.reset(ROOT)
   retries = []
   ;({ backend, notify: notifyChange } = schemaTestBackend())
   session = createSchemaSession(backend)
   disconnect = session.connect(({ retry }) => { retries.push(retry) })
})

afterEach(() => {
   disconnect()
   vi.useRealTimers()
})

describe('a schema made here', () => {
   it('has no file until it holds something', async () => {
      await session.openNew()
      await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 2)
      await session.leave()
      expect(files()).toEqual([])
      expect(session.getOpen()).toBeNull()
   })

   it('is dropped on leaving when it was named and filled, then emptied again', async () => {
      await openInvoice('number')
      expect(files()).toHaveLength(1)
      session.setName('')
      session.edit(draft => removeRow(draft, 'number'))
      await session.close()
      expect(files()).toEqual([])
   })

   it('is kept unnamed as soon as it has a field', async () => {
      await session.openNew()
      session.edit(adding('number'))
      await session.leave()
      expect(files()).toHaveLength(1)
      expect(session.getOpen()?.record.draft).toHaveLength(1)
   })

   it('takes the next free name when its own was taken meanwhile', async () => {
      await openInvoice('number')
      await session.close()
      await session.openNew()
      session.setName('invoice')
      expect(await session.flush()).toBe(true)
      expect(session.getOpen()?.record.name).toBe('invoice 2')
   })
})

describe('the autosave', () => {
   it('writes a moment after the last change', async () => {
      await openInvoice('number')
      session.edit(adding('due'))
      await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 100)
      session.edit(adding('total'))
      await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 100)
      expect(onDisk('invoice').draft).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(200)
      expect(onDisk('invoice').draft.map(field => field.key)).toEqual(['total', 'due', 'number'])
   })

   it('writes at once when asked, what was typed during the write included', async () => {
      await openInvoice('number')
      session.edit(adding('due'))
      const flushed = session.flush()
      session.edit(adding('total'))
      expect(await flushed).toBe(true)
      expect(onDisk('invoice').draft).toHaveLength(3)
   })

   it('says a failed save once until a save is asked for again, keeps the edits, and tries again', async () => {
      await openInvoice('number')
      disk.failOn = call => call === 'writeTextFile'
      session.edit(adding('due'))
      expect(await session.close()).toBe(false)
      expect(session.getOpen()).not.toBeNull()
      expect(retries).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(RETRY_MS + 100)
      expect(retries).toHaveLength(1)
      // Closing again is asked for, so its failure is said again.
      expect(await session.close()).toBe(false)
      expect(retries).toHaveLength(2)
      disk.failOn = null
      await vi.advanceTimersByTimeAsync(RETRY_MS + 100)
      expect(onDisk('invoice').draft).toHaveLength(2)
   })

   it('keeps a skip written by another part of the app', async () => {
      await openInvoice('number')
      const { id } = session.getOpen()!.record
      await backend.updateSchema(id, schema => ({ ...schema, skipped: { letter: 'one' } }))
      session.edit(adding('due'))
      await session.flush()
      expect(onDisk('invoice')).toMatchObject({ skipped: { letter: 'one' }, draft: [{ key: 'due' }, { key: 'number' }] })
   })
})

describe('the undo of a schema', () => {
   it('takes back one edit at a time, ids and samples with it', async () => {
      await openInvoice('number')
      session.edit(draft => addLine(draft, null, 1, 'client', { ...newLineSettings('client'), type: 'object' }))
      session.edit(draft => moveRow(draft, 'number', 'client', 0))
      expect(idsByPath(session.getOpen()!.record.draft)).toEqual({ client: 'client', 'client.number': 'number' })
      session.undo()
      expect(idsByPath(session.getOpen()!.record.draft)).toEqual({ number: 'number', client: 'client' })
      session.undo()
      session.undo()
      expect(session.getOpen()).toMatchObject({ canUndo: false, canRedo: true, record: { draft: [] } })
      session.redo()
      expect(idsByPath(session.getOpen()!.record.draft)).toEqual({ number: 'number' })
   })

   it('holds a whole line as one step, made again from before it at each letter', async () => {
      await openInvoice('number')
      const { replaced } = session.getOpen()!
      for (const name of ['d', 'du', 'due']) session.edit(adding(name, 'line'), 'line-1')
      expect(idsByPath(session.getOpen()!.record.draft)).toEqual({ due: 'line', number: 'number' })
      expect(session.edit(() => null, 'line-1')).toBe('refused')
      expect(paths()).toEqual(['due', 'number'])
      session.undo()
      expect(paths()).toEqual(['number'])
      expect(session.getOpen()!.replaced).toBe(replaced + 1)
   })

   it('leaves no step behind a line written back as it was', async () => {
      await openInvoice('number')
      session.edit(adding('due', 'line'), 'line-1')
      session.edit(draft => draft, 'line-1')
      expect(paths()).toEqual(['number'])
      session.undo()
      expect(paths()).toEqual([])
      expect(session.getOpen()!.canUndo).toBe(false)
   })

   it('counts neither the name, the folds nor the view', async () => {
      await openInvoice()
      session.setFolded(['client'])
      session.setView('cases')
      expect(session.getOpen()).toMatchObject({ canUndo: false, record: { name: 'Invoice', folded: ['client'], view: 'cases' } })
   })

   it('is found again when the schema is opened again, unless its file changed', async () => {
      await openInvoice('number', 'due')
      const { id } = session.getOpen()!.record
      await session.openNew()
      await session.open(id)
      expect(session.getOpen()!.canUndo).toBe(true)
      session.undo()
      expect(paths()).toEqual(['number'])
      await session.close()
      changeOnDisk('invoice', schema => ({ ...schema, draft: [] }))
      await session.open(id)
      expect(session.getOpen()!.canUndo).toBe(false)
   })
})

describe('a saved version', () => {
   it('freezes the draft, and the next edit is a change since', async () => {
      await openInvoice('number')
      expect(await session.saveVersion('Bill', new Map())).toBe('saved')
      const { record } = session.getOpen()!
      expect(record).toMatchObject({ name: 'Bill', version: 1, published: [{ key: 'number' }] })
      expect(record.revision).not.toBeNull()
      expect(onDisk('bill')).toEqual(record)
      session.edit(adding('due'))
      await session.flush()
      expect(onDisk('bill')).toMatchObject({ version: 1, published: [{ key: 'number' }], draft: [{ key: 'due' }, { key: 'number' }] })
   })

   it('is not made under a name another schema has', async () => {
      await openInvoice('number')
      await session.openNew()
      session.edit(adding('number', 'other'))
      expect(await session.saveVersion('INVOICE', new Map())).toBe('nameTaken')
      expect(session.getOpen()!.record).toMatchObject({ version: 0, name: '' })
   })

   it('is not made when the file cannot be written, and nothing is lost', async () => {
      await openInvoice('number')
      disk.failOn = call => call === 'writeTextFile'
      expect(await session.saveVersion('Invoice', new Map())).toBe('failed')
      expect(session.getOpen()!.record).toMatchObject({ version: 0, revision: null, draft: [{ key: 'number' }] })
      disk.failOn = null
   })

   it('gives a field under a new name the id of the old one, in the history too', async () => {
      await openInvoice('due', 'number')
      await session.saveVersion('Invoice', new Map())
      session.edit(draft => removeRow(draft, 'due'))
      session.edit(adding('dueDate', 'added'))
      session.edit(adding('total'))
      await session.saveVersion('Invoice', new Map([['added', 'due']]))
      expect(idsByPath(onDisk('invoice').published)).toEqual({ total: 'total', dueDate: 'due', number: 'number' })
      session.undo()
      expect(idsByPath(session.getOpen()!.record.draft)).toEqual({ dueDate: 'due', number: 'number' })
   })
})

describe('a file changed on disk while its schema is open', () => {
   const other = (schema: SchemaRecord): SchemaRecord => ({ ...schema, draft: [{ key: 'elsewhere', type: 'string', schemaFieldId: 'elsewhere' }] })

   async function notify(): Promise<void> {
      notifyChange()
      await vi.advanceTimersByTimeAsync(0)
      await session.flush()
   }

   it('shows at once when nothing here waits to be saved', async () => {
      await openInvoice('number')
      await notify()
      expect(paths()).toEqual(['number'])
      changeOnDisk('invoice', other)
      await notify()
      expect(paths()).toEqual(['elsewhere'])
      expect(session.getOpen()!.conflict).toBeNull()
   })

   it('is asked about when there are edits here, and nothing is written meanwhile', async () => {
      await openInvoice('number')
      changeOnDisk('invoice', other)
      session.edit(adding('due'))
      expect(await session.close()).toBe(false)
      expect(session.getOpen()!.conflict?.draft).toMatchObject([{ key: 'elsewhere' }])
      expect(onDisk('invoice').draft).toMatchObject([{ key: 'elsewhere' }])
      session.edit(adding('total'))
      await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 2)
      expect(onDisk('invoice').draft).toHaveLength(1)
   })

   it('is written over by "Keep mine"', async () => {
      await openInvoice('number')
      changeOnDisk('invoice', other)
      session.edit(adding('due'))
      await session.flush()
      expect(await session.keepMine()).toBe(true)
      expect(session.getOpen()!.conflict).toBeNull()
      expect(onDisk('invoice').draft.map(field => field.key)).toEqual(['due', 'number'])
   })

   it('replaces the edits here by "Take the one on disk"', async () => {
      await openInvoice('number')
      changeOnDisk('invoice', other)
      session.edit(adding('due'))
      await session.flush()
      session.takeDisk()
      expect(session.getOpen()).toMatchObject({ conflict: null, canUndo: false })
      expect(paths()).toEqual(['elsewhere'])
   })

   it('comes back whole when the file was deleted', async () => {
      await openInvoice('number')
      disk.files.delete(`${ROOT}/.schemas/invoice.mintschema`)
      session.edit(adding('due'))
      expect(await session.flush()).toBe(true)
      expect(onDisk('invoice').draft).toHaveLength(2)
   })
})

describe('the schemas replaced under the session', () => {
   it('closes the open one, and nothing of it is written again', async () => {
      await openInvoice('number')
      session.edit(adding('due'))
      session.forget()
      disk.reset(ROOT)
      await vi.advanceTimersByTimeAsync(RETRY_MS)
      expect(session.getOpen()).toBeNull()
      expect(files()).toEqual([])
   })
})
