// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from '../../../lib/filesystem/fakeDisk'
import { SchemasSection } from './index'
import { MainMenuActions } from '../MainMenuActions'
import { BinderBackendProvider } from '../../../contexts/BinderBackendContext'
import { LangProvider } from '../../../contexts/LangContext'
import { ToastContainer } from '../../../atoms/ToastContainer'
import { ToastProvider } from '../../../contexts/ToastContext'
import { openTextFile } from '../../../lib/platform/fileTransfer'
import { createSchemaSession } from '../../../lib/schemaSession'
import { NO_REVIEW, TEST_BINDER, changeSchemaOnDisk, schemaFiles, schemaOnDisk, schemaTestBackend } from '../../../lib/schemaTestBackend'
import { SchemaConflict } from '../../SchemaEditor/SchemaConflict'

import type { BinderBackend } from '../../../lib/binderBackend'
import type { BinderDocumentRecord } from '../../../types'
import type { Lang } from '../../../lib/i18n'
import type { SchemaRecord } from '../../../lib/schemaRecord'
import type { SchemaSession } from '../../../lib/schemaSession'
import type { DataField } from '../../../lib/typst/model/types'
import type { SectionVerbsRef } from '../sectionVerbs'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('../../../lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('../../../lib/platform/fileTransfer', () => ({ openTextFile: vi.fn() }))

// The Schemas section over the real store of schema files: the library, the editor in the Written view, Save version
// and the question about a file changed on disk.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let backend: BinderBackend
let session: SchemaSession
let documents: BinderDocumentRecord[]
let notify: () => void
const verbsRef: SectionVerbsRef = { current: {} }

const INVOICE_JSON = JSON.stringify({ number: '2026-043', due: 'end of January', client: { name: 'Brasserie Lumen' }, lines: [{ label: 'Menu design', price: 620 }] })

function Connected() {
   useEffect(() => session.connect(() => {}), [])
   return createElement('div', null,
      createElement(MainMenuActions, { section: 'schemas', asking: false, onAsk: () => {}, onNewDocument: () => {}, verbsRef, schemaSession: session }),
      createElement(SchemasSection, { session, refreshToken: 0, verbsRef, ...NO_REVIEW }),
      createElement(SchemaConflict, { session }), createElement(ToastContainer))
}

async function settle(): Promise<void> {
   for (let round = 0; round < 4; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function render(lang: Lang = 'en'): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend, children:
         createElement(ToastProvider, { children: createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Connected) }) }) }))
   })
   await settle()
}

const all = <Found extends HTMLElement = HTMLElement>(selector: string): Found[] => [...document.querySelectorAll<Found>(selector)]
const cards = (): string[] => all('[data-schema-card]').map(card => card.querySelectorAll('button')[1].textContent ?? '')

function button(name: string): HTMLButtonElement {
   const found = all<HTMLButtonElement>('button, [role="menuitem"]').find(element => element.textContent === name || element.getAttribute('aria-label') === name)
   if (found === undefined) throw new Error(`no button ${name}, but ${all('button').map(element => element.textContent).join(' | ')}`)
   return found
}

async function press(name: string): Promise<void> {
   act(() => button(name).click())
   await settle()
}

function writeIn(input: HTMLInputElement, value: string): void {
   act(() => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.setSelectionRange(value.length, value.length)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function lineInput(): HTMLInputElement {
   const input = document.querySelector<HTMLInputElement>('[data-active] input')
   if (input === null) throw new Error('no line is open')
   return input
}

/** Types a line letter by letter, as a hand does: every half of a word goes through. */
function typeLine(text: string): void {
   for (let length = 1; length <= text.length; length += 1) writeIn(lineInput(), text.slice(0, length))
}

function key(name: string, options: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options })
   act(() => { (document.activeElement ?? document.body).dispatchEvent(event) })
   return event
}

function shape(fields: readonly DataField[] = session.getOpen()?.record.draft ?? []): string[] {
   return fields.flatMap(field => [`${field.key}:${field.type}${field.format === undefined ? '' : `/${field.format}`}`, ...shape(field.fields ?? []).map(child => `  ${child}`)])
}

const lineTexts = (): string[] => all('[data-line]').map(line => (line.querySelector('input')?.value ?? line.getAttribute('aria-label')) ?? '')

/** A new schema, on its Written view. */
async function openNew(name: string): Promise<void> {
   await press('New schema')
   await press('Written')
   writeIn(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, name)
}

async function openWithSample(): Promise<void> {
   vi.mocked(openTextFile).mockResolvedValue({ name: 'lumen.json', text: INVOICE_JSON })
   await press('Read fields from a JSON...')
   writeIn(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, 'Invoice')
   await press('Written')
}

beforeEach(async () => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   disk.reset(TEST_BINDER)
   documents = []
   const store = schemaTestBackend()
   notify = store.notify
   backend = {
      ...store.backend, listDocuments: async () => documents, listTemplates: async () => [],
      duplicateSchema: async (id: string, name: string) => store.backend.createSchema({ ...(await store.backend.readSchema(id))!, id: `${id}-copy`, name }),
   } as unknown as BinderBackend
   session = createSchemaSession(backend)
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.unstubAllGlobals()
})

describe('the schemas library', () => {
   it('says what a schema is while there is none, and offers the two ways to make one', async () => {
      await render()
      expect(container.textContent).toContain('No schemas yet')
      expect(document.querySelector('[data-section-strip] input')).toBeNull()
      await openWithSample()
      expect(shape()).toEqual(['number:string', 'due:string', 'client:object', '  name:string', 'lines:array', '  label:string', '  price:number'])
      await press('Schemas')
      expect(cards()).toEqual(['Invoice'])
      expect(all('[data-schema-card]')[0].textContent).toContain('No version saved yet \u00B7 7 fields')
   })

   it('leaves nothing behind a new schema nobody wrote in', async () => {
      await render()
      await press('New schema')
      await press('Schemas')
      expect(schemaFiles()).toEqual([])
      expect(container.textContent).toContain('No schemas yet')
   })

   it('refuses a file that holds no fields', async () => {
      await render()
      vi.mocked(openTextFile).mockResolvedValue({ name: 'list.json', text: '[1, 2]' })
      await press('Read fields from a JSON...')
      expect(session.getOpen()).toBeNull()
      expect(document.body.textContent).toContain('holds no JSON object')
   })

   it('finds a schema by its name, or by a field and then says which', async () => {
      await render()
      await openWithSample()
      await press('Schemas')
      await openNew('Quote')
      await press('Schemas')
      expect(cards()).toHaveLength(2)
      const search = document.querySelector<HTMLInputElement>('[data-section-strip] input')!
      writeIn(search, 'quo')
      expect(cards()).toEqual(['Quote'])
      writeIn(search, 'client')
      expect(cards()).toEqual(['Invoice'])
      expect(all('[data-schema-card]')[0].textContent).toContain('client, client.name')
      expect(all('.schema-still-hit').length).toBeGreaterThan(0)
      writeIn(search, 'nothing')
      expect(container.textContent).toContain('No schema matches your search.')
   })

   it('renames to a free name only, duplicates, and deletes once asked', async () => {
      await render()
      await openNew('Invoice')
      await press('Schemas')
      await openNew('Quote')
      await press('Schemas')
      const openMenu = async (name: string): Promise<void> => {
         act(() => all('[data-schema-card]')[cards().indexOf(name)].querySelectorAll('button')[2].click())
         await settle()
      }
      await openMenu('Quote')
      await press('Rename...')
      writeIn(document.querySelector<HTMLInputElement>('[role="dialog"] input')!, 'invoice')
      expect(document.querySelector('[role="alert"]')?.textContent).toBe('Another schema has this name.')
      expect(button('Rename').disabled).toBe(true)
      writeIn(document.querySelector<HTMLInputElement>('[role="dialog"] input')!, 'Estimate')
      await press('Rename')
      expect(cards().sort()).toEqual(['Estimate', 'Invoice'])
      await openMenu('Invoice')
      await press('Duplicate')
      expect(cards().sort()).toEqual(['Estimate', 'Invoice', 'Invoice (copy)'])
      await openMenu('Invoice')
      await press('Delete...')
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain('No document uses it. It cannot be brought back.')
      await press('Delete the schema')
      expect(cards().sort()).toEqual(['Estimate', 'Invoice (copy)'])
   })
})

describe('the Written view', () => {
   it('writes a schema with the keys alone', async () => {
      await render()
      await openNew('Invoice')
      await press('Add field')
      typeLine('number')
      key('Enter')
      typeLine('client object')
      key('Enter')
      typeLine('name')
      key('Enter')
      typeLine('total number, EUR')
      key('Tab', { shiftKey: true })
      expect(shape()).toEqual(['number:string', 'client:object', '  name:string', 'total:number/money'])
      key('Enter')
      typeLine('vat number, percent')
      expect(shape().at(-1)).toBe('vat:number/percent')
      await act(async () => { await session.flush() })
      expect(shape(schemaOnDisk('invoice').draft)).toEqual(shape())
   })

   it('takes back a line as one step, and nothing of it is left to redo by halves', async () => {
      await render()
      await openNew('Invoice')
      await press('Add field')
      typeLine('number')
      key('Enter')
      typeLine('due date, short')
      expect(shape()).toEqual(['number:string', 'due:date/shortDate'])
      await press('Undo')
      expect(shape()).toEqual(['number:string'])
      expect(document.querySelector('[data-active]')).toBeNull()
      await press('Redo')
      expect(shape()).toEqual(['number:string', 'due:date/shortDate'])
   })

   it('takes back from inside a line as well, and keeps it open', async () => {
      await render()
      await openWithSample()
      act(() => all('[data-line]')[0].click())
      writeIn(lineInput(), 'reference string')
      expect(shape()[0]).toBe('reference:string')
      expect(key('z', { ctrlKey: true }).defaultPrevented).toBe(true)
      expect(shape()[0]).toBe('number:string')
      expect(lineInput().value).toMatch(/^number\s+string$/)
   })

   it('keeps the field through half a word and a wrong one, and says what is wrong', async () => {
      await render()
      await openWithSample()
      act(() => all('[data-line]')[0].click())
      writeIn(lineInput(), 'number        dat')
      expect(shape()[0]).toBe('number:string')
      expect(document.querySelector('[data-written-lines]')?.textContent).not.toContain('is not a type')
      writeIn(lineInput(), 'number        text')
      expect(document.querySelector('[role="status"]')?.textContent).toContain('"text" is not a type. The field keeps the one it had.')
      expect(lineInput().value).toBe('number        text')
      expect(shape()[0]).toBe('number:string')
   })

   it('never leaves a field under half of a name that is taken', async () => {
      await render()
      await openWithSample()
      act(() => all('[data-line]')[0].click())
      for (const text of ['clie', 'clien', 'client']) writeIn(lineInput(), text)
      expect(document.querySelector('[role="status"]')?.textContent).toContain('There is already a client here.')
      expect(shape()[0]).toBe('number:string')
      key('Enter')
      expect(lineInput().value).toBe('client')
   })

   it('offers the types and the formats, each with what the value would print', async () => {
      await render()
      await openWithSample()
      const price = all('[data-line]').findIndex(line => line.getAttribute('aria-label')?.endsWith('price'))
      act(() => all('[data-line]')[price].querySelector<HTMLElement>('[data-choice]')!.click())
      const options = (): string[] => all('[role="option"]').map(option => option.textContent ?? '')
      expect(options()[0]).toBe('stringString620')
      writeIn(lineInput(), 'price number, ')
      expect(options()).toContain('EURCurrency, EUR\u20AC620.00')
      key('ArrowDown')
      key('ArrowDown')
      key('Enter')
      expect(lineInput().value).toBe('price number, EUR')
      expect(shape().at(-1)).toBe('  price:number/money')
   })

   it('empties a line, then the field with one more Backspace, and goes on from the line above', async () => {
      await render()
      await openWithSample()
      act(() => all('[data-line]')[1].click())
      writeIn(lineInput(), '')
      expect(shape()[1]).toBe('due:string')
      key('Backspace')
      expect(shape()).not.toContain('due:string')
      expect(lineInput().value).toMatch(/^number/)
      await press('Undo')
      expect(shape()[1]).toBe('due:string')
   })

   it('walks the lines with the arrows, folds a group, and gives the focus back on Esc', async () => {
      await render()
      await openWithSample()
      act(() => all('[data-line]')[1].click())
      key('ArrowDown')
      expect(lineInput().value).toMatch(/^client/)
      expect(key('Escape').defaultPrevented).toBe(true)
      expect(document.querySelector('[data-active]')).toBeNull()
      expect(document.activeElement?.getAttribute('aria-label')).toBe('client')
      const before = lineTexts().length
      key('ArrowLeft')
      expect(lineTexts()).toHaveLength(before - 1)
      expect(session.getOpen()?.record.folded).toHaveLength(1)
      expect(session.getOpen()?.record.draft[2].fields).toHaveLength(1)
   })

   it('points out a value the type does not fit, and gives the way back to text', async () => {
      await render()
      await openWithSample()
      act(() => all('[data-line]')[1].click())
      writeIn(lineInput(), 'due date, long')
      key('Escape')
      expect(document.querySelector('[role="status"]')?.textContent).toContain('"end of January" is not a date (YYYY-MM-DD).')
      await press('Make the field a String')
      expect(shape()[1]).toBe('due:string')
      expect(document.querySelector('[data-written-lines] [role="status"]')).toBeNull()
   })

   it('says it in French', async () => {
      await render('fr')
      expect(container.textContent).toContain('Aucun sch\u00E9ma pour l\'instant')
      await press('Nouveau sch\u00E9ma')
      expect(container.textContent).toContain('Un sch\u00E9ma part d\'une carte.')
      await press('Texte')
      expect(container.textContent).toContain('Un sch\u00E9ma est une liste de champs, un par ligne.')
   })
})

describe('Save version', () => {
   async function openSaved(): Promise<void> {
      await render()
      await openWithSample()
      await press('Save version...')
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain('The first version.')
      await press('Save version 1')
   }

   it('names and saves the first one, and says it changed no document', async () => {
      await openSaved()
      expect(schemaOnDisk('invoice')).toMatchObject({ name: 'Invoice', version: 1 })
      expect(document.querySelector('[data-saved-notice]')?.textContent).toContain('Version 1 saved. Documents can use it now.')
      expect(button('Save version...').disabled).toBe(true)
      expect(container.textContent).toContain('Version 1, saved today')
   })

   it('counts what changed since, shows a removed field, and puts it back with its id', async () => {
      await openSaved()
      const id = session.getOpen()!.record.draft[1].schemaFieldId
      act(() => all('[data-line]')[1].focus())
      key('Delete')
      expect(container.textContent).toContain('1 change since version 1')
      expect(document.querySelector('[data-removed]')?.textContent).toContain('due')
      await press('Put back')
      expect(session.getOpen()!.record.draft[1]).toMatchObject({ key: 'due', schemaFieldId: id })
      expect(container.textContent).toContain('Version 1, saved today')
   })

   it('asks whether a removed field and a new one are the same, and the list follows the answer', async () => {
      await openSaved()
      const id = session.getOpen()!.record.draft[1].schemaFieldId
      act(() => all('[data-line]')[1].focus())
      key('Delete')
      await press('Add field')
      typeLine('dueDate')
      await press('Save version...')
      const kinds = (): (string | undefined)[] => all('[role="dialog"] [data-change-row]').map(row => row.dataset.changeRow)
      expect(kinds()).toEqual(['added', 'removed'])
      act(() => all('[role="dialog"] [role="radio"]')[1].click())
      expect(kinds()).toContain('renamed')
      expect(kinds()).not.toContain('added')
      expect(kinds()).not.toContain('removed')
      await press('Save version 2')
      expect(schemaOnDisk('invoice').published.find(field => field.key === 'dueDate')?.schemaFieldId).toBe(id)
   })

   it('counts who uses the schema and who is behind, from the index alone', async () => {
      await openSaved()
      const { id, revision, draft } = session.getOpen()!.record
      const follower = (title: string, uses: number): BinderDocumentRecord => ({ id: title, meta: { title, fields: [] }, schema: { id, revision, version: 1, uses: { [draft[0].schemaFieldId!]: uses } } }) as unknown as BinderDocumentRecord
      documents = [follower('March', 2), follower('April', 3)]
      await press('Schemas')
      expect(all('[data-schema-card]')[0].textContent).toContain('Used by 2 documents')
      await press('Open Invoice')
      expect(all('[data-line]')[0].firstElementChild?.textContent).toBe('3')
      expect(all('[data-line]')[0].firstElementChild?.getAttribute('title')).toBe('Printed in 3 places in "April"')
      await press('Used by 2')
      expect(document.querySelector('[role="dialog"]')?.textContent).toBe('Aprilversion 1Marchversion 1')
      key('Escape')
      await press('Add field')
      typeLine('note')
      await press('Save version...')
      await press('Save version 2')
      expect(document.querySelector('[data-saved-notice]')?.textContent).toContain('2 documents use an older version.')
   })
})

describe('a name another schema has', () => {
   it('stays in the field with why, and the schema keeps its own', async () => {
      await render()
      await openNew('Invoice')
      await press('Schemas')
      await press('New schema')
      const name = document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!
      for (const text of ['I', 'Invoic', 'Invoice']) writeIn(name, text)
      expect(document.querySelector('[role="alert"]')?.textContent).toBe('Another schema has this name.')
      expect(name.value).toBe('Invoice')
      expect(session.getOpen()?.record.name).toBe('')
      writeIn(name, 'Invoice 2026')
      expect(session.getOpen()?.record.name).toBe('Invoice 2026')
   })
})

describe('a schema file changed on disk under unsaved edits', () => {
   it('is asked about in two choices, each saying what it loses', async () => {
      await render()
      await openWithSample()
      await act(async () => { await session.flush() })
      changeSchemaOnDisk('invoice', (schema: SchemaRecord) => ({ ...schema, draft: [{ key: 'elsewhere', type: 'string', schemaFieldId: 'elsewhere' }] }))
      act(() => all('[data-line]')[0].focus())
      key('Delete')
      act(() => notify())
      await settle()
      const dialog = document.querySelector('[role="dialog"]')
      expect(dialog?.textContent).toContain('"Invoice" was changed on disk')
      expect(dialog?.textContent).toContain('what you typed since the last save is lost')
      await press('Take the one on disk')
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(lineTexts()).toEqual(['elsewhere'])
   })
})
