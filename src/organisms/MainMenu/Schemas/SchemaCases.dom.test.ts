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
import { NO_REVIEW, TEST_BINDER, changeSchemaOnDisk, schemaOnDisk, schemaTestBackend } from '../../../lib/schemaTestBackend'
import { patchRow } from '../../../lib/typst/schemas/schemaDraft'

import type { BinderBackend } from '../../../lib/binderBackend'
import type { Lang } from '../../../lib/i18n'
import type { SchemaSession } from '../../../lib/schemaSession'
import type { DataField } from '../../../lib/typst/model/types'
import type { SectionVerbsRef } from '../sectionVerbs'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('../../../lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('../../../lib/platform/fileTransfer', () => ({ openTextFile: vi.fn() }))

// The Cases view of an open schema over the real store of schema files, and the switch between the views.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let backend: BinderBackend
let session: SchemaSession
const verbsRef: SectionVerbsRef = { current: {} }

const INVOICE_JSON = JSON.stringify({ number: '2026-043', due: 'end of January', total: 1380, client: { name: 'Brasserie Lumen' }, lines: [{ label: 'Menu design', price: 620 }] })

function Connected() {
   useEffect(() => session.connect(() => {}), [])
   return createElement('div', null,
      createElement(MainMenuActions, { section: 'schemas', asking: false, onAsk: () => {}, onNewDocument: () => {}, verbsRef, schemaSession: session }),
      createElement(SchemasSection, { session, refreshToken: 0, verbsRef, ...NO_REVIEW }), createElement(ToastContainer))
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

function button(name: string): HTMLButtonElement {
   const found = all<HTMLButtonElement>('button, [role="menuitem"]').find(element => element.textContent === name || element.getAttribute('aria-label') === name)
   if (found === undefined) throw new Error(`no button ${name}, but ${all('button').map(element => element.textContent).join(' | ')}`)
   return found
}

async function click(element: HTMLElement): Promise<void> {
   act(() => { element.focus(); element.click() })
   await settle()
}

const press = (name: string): Promise<void> => click(button(name))

function writeIn(input: HTMLInputElement, value: string): void {
   act(() => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.setSelectionRange(value.length, value.length)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function key(name: string): void {
   act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
}

const row = (name: string): HTMLElement => {
   const found = all('[data-case-row]').find(element => element.querySelector('th button[aria-expanded]:not([aria-label])')?.textContent === name)
   if (found === undefined) throw new Error(`no row ${name}`)
   return found
}
const cellTexts = (name: string): string[] => [...row(name).querySelectorAll('td')].slice(1, -1).map(cell => cell.textContent ?? '')
const answer = (): string => document.querySelector('[data-case-answer] b')?.textContent ?? ''
const json = (index = 0): Record<string, unknown> => JSON.parse(session.getOpen()!.record.samples[index].json) as Record<string, unknown>
const names = (): string[] => session.getOpen()!.record.samples.map(sample => sample.name)
const fieldOf = (name: string): DataField | undefined => session.getOpen()!.record.draft.find(field => field.key === name)

const addSample = (): Promise<void> => click(document.querySelector<HTMLElement>('th button[aria-label="New sample"]')!)

async function undo(): Promise<void> {
   await press('Undo')
}

/** Opens a cell, types in it and leaves it by Enter. */
async function writeCell(name: string, value: string, index = 0): Promise<void> {
   await click(row(name).querySelectorAll('td')[index + 1].querySelector('button')!)
   writeIn(document.querySelector<HTMLInputElement>('[data-case-editor] input')!, value)
   key('Enter')
   await settle()
}

async function openWithSample(): Promise<void> {
   vi.mocked(openTextFile).mockResolvedValue({ name: 'lumen.json', text: INVOICE_JSON })
   await press('Read fields from a JSON...')
   writeIn(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, 'Invoice')
}

async function openCases(): Promise<void> {
   await render()
   await openWithSample()
   await press('Cases')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   disk.reset(TEST_BINDER)
   const store = schemaTestBackend()
   backend = { ...store.backend, listDocuments: async () => [], listTemplates: async () => [] } as unknown as BinderBackend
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

// Many clicks through the page: over the default limit on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

describe('the switch between the views', () => {
   it('shows the three views, stores the choice and hides the sample picker over the table', async () => {
      await render()
      await openWithSample()
      expect(all('[role="radiogroup"][aria-label="View"] button').map(option => option.textContent)).toEqual(['Map', 'Written', 'Cases'])
      expect(document.querySelector('[aria-label="Sample shown"]')).not.toBeNull()
      await press('Cases')
      expect(document.querySelector('[aria-label="Sample shown"]')).toBeNull()
      await act(async () => { await session.flush() })
      expect(schemaOnDisk('invoice').view).toBe('cases')
   })

   it('opens a new schema on its map, and one that was left on another view there', async () => {
      await render()
      await openWithSample()
      expect(all('[data-map-card]')).toHaveLength(3)
      await press('Written')
      await press('Schemas')
      await act(async () => { await session.open(schemaOnDisk('invoice').id) })
      await settle()
      expect(document.querySelector('[data-written-lines]')).not.toBeNull()
      await press('Schemas')
      changeSchemaOnDisk('invoice', schema => ({ ...schema, view: 'map' }))
      await act(async () => { await session.open(schemaOnDisk('invoice').id) })
      await settle()
      expect(document.querySelector('[data-map-card]')).not.toBeNull()
      await press('Map')
      expect(session.isSaved()).toBe(true)
   })

   it('keeps the line being written, as one step, and opens its field in the table', async () => {
      await render()
      await openWithSample()
      await press('Written')
      await click(document.querySelector<HTMLElement>('[data-line][aria-label="total"]')!)
      writeIn(document.querySelector<HTMLInputElement>('[data-active] input')!, 'total number, EUR')
      await press('Cases')
      expect(fieldOf('total')?.format).toBe('money')
      expect(document.querySelector('[data-case-settings]')?.previousElementSibling).toBe(row('total'))
      await press('Written')
      expect(document.querySelector<HTMLInputElement>('[data-active] input')?.value).toMatch(/^total +number, EUR$/)
      await undo()
      expect(fieldOf('total')?.format).toBeUndefined()
   })

   it('carries the fold', async () => {
      await openCases()
      await click(row('client').querySelector<HTMLElement>('button[aria-label="Fold"]')!)
      expect(all('[data-case-row]')).toHaveLength(7)
      await press('Written')
      expect(document.querySelector('[data-line][aria-label="client.name"]')).toBeNull()
   })
})

describe('the Cases view', () => {
   it('writes one sample, a cell as one step', async () => {
      await openCases()
      await addSample()
      expect(names()).toEqual(['lumen', 'New sample'])
      expect(answer()).toBe('4 fields are empty in at least one sample.')
      const first = session.getOpen()!.record.samples[0].json
      await writeCell('name', 'Mme Ortel', 1)
      expect(json(1)).toEqual({ client: { name: 'Mme Ortel' } })
      expect(session.getOpen()!.record.samples[0].json).toBe(first)
      expect(document.querySelector('[data-case-editor]')).toBeNull()
      expect(cellTexts('name')).toEqual(['Brasserie Lumen', 'Mme Ortel'])
      await writeCell('total', '12', 1)
      expect(json(1).total).toBe(12)
      await undo()
      expect(json(1).total).toBeUndefined()
      await undo()
      expect(json(1)).toEqual({})
   })

   it('leaves the value as it was on Escape, and gives a list cell no input', async () => {
      await openCases()
      await click(row('number').querySelectorAll('td')[1].querySelector('button')!)
      writeIn(document.querySelector<HTMLInputElement>('[data-case-editor] input')!, 'other')
      key('Escape')
      await settle()
      expect(json().number).toBe('2026-043')
      expect(document.querySelector('[data-case-editor]')).toBeNull()
      expect(row('label').querySelector('td button')).toBeNull()
      expect(cellTexts('lines')).toEqual(['1 item'])
      expect(all('[data-case-row] input')).toEqual([])
   })

   it('adds, renames and deletes a sample, each a step of undo', async () => {
      await openCases()
      await addSample()
      await addSample()
      expect(names()).toEqual(['lumen', 'New sample', 'New sample 2'])
      await press('New sample 2')
      await press('Rename...')
      writeIn(document.querySelector<HTMLInputElement>('[role="dialog"] input')!, 'Credit note')
      await press('Rename')
      expect(names().at(-1)).toBe('Credit note')
      await press('Credit note')
      await press('Delete')
      expect(names()).toEqual(['lumen', 'New sample'])
      await undo()
      await undo()
      expect(names()).toEqual(['lumen', 'New sample', 'New sample 2'])
      await undo()
      expect(names()).toEqual(['lumen', 'New sample'])
   })

   it('gives a schema without a sample a first column, written into as it is used', async () => {
      await render()
      await press('New schema')
      await press('Cases')
      expect(container.textContent).toContain('First sample')
      await press('Add field')
      expect(document.activeElement).toBe(document.querySelector('[data-case-settings] input'))
      expect(names()).toEqual([])
      await writeCell('field', 'Lyon')
      expect(names()).toEqual(['First sample'])
      expect(json()).toEqual({ field: 'Lyon' })
   })

   it('says which value does not fit, and makes the field a String', async () => {
      await openCases()
      await click(row('due').querySelector<HTMLElement>('th button')!)
      const type = (label: string): HTMLButtonElement => all<HTMLButtonElement>('[data-case-settings] [role="radio"]').find(option => option.textContent?.startsWith(label))!
      expect(type('Number').textContent).toBe('Number0/1')
      await click(type('Date'))
      expect(answer()).toBe('1 holds a value that does not fit.')
      await click(row('due').querySelector<HTMLElement>('th button')!)
      expect(document.querySelector('[data-case-misfit]')?.textContent).toContain('lumen: "end of January" is not a date (YYYY-MM-DD).')
      await press('Make the field a String')
      expect(fieldOf('due')?.type).toBe('string')
      expect(document.querySelector('[data-case-misfit]')).toBeNull()
   })

   it('loses nothing to a type passed through', async () => {
      await openCases()
      await click(row('client').querySelector<HTMLElement>('th button[aria-expanded]:not([aria-label])')!)
      const type = (label: string): HTMLButtonElement => all<HTMLButtonElement>('[data-case-settings] [role="radio"]').find(option => option.textContent === label)!
      await click(type('String'))
      expect(fieldOf('client')?.fields).toBeUndefined()
      await click(type('Object'))
      expect(fieldOf('client')?.fields?.map(field => field.key)).toEqual(['name'])
      expect(json().client).toEqual({ name: 'Brasserie Lumen' })
   })

   it('renames to a free name, takes a format and deletes from the settings', async () => {
      await openCases()
      await click(row('total').querySelector<HTMLElement>('th button')!)
      const name = document.querySelector<HTMLInputElement>('[data-case-settings] input')!
      writeIn(name, 'number')
      key('Enter')
      expect(document.querySelector('[data-case-settings]')?.textContent).toContain('Already a field here.')
      writeIn(name, 'amount due')
      key('Enter')
      await settle()
      expect(json().amount_due).toBe(1380)
      await click(document.querySelector<HTMLElement>('[data-case-format="money"] button')!)
      expect(fieldOf('amount_due')?.format).toBe('money')
      await press('Delete')
      expect(fieldOf('amount_due')).toBeUndefined()
      expect(document.querySelector('[data-case-settings]')).toBeNull()
   })

   it('says the setting of a field over what the samples show', async () => {
      await openCases()
      const settings = (): string => document.querySelector('[data-case-settings]')?.textContent ?? ''
      await click(row('number').querySelector<HTMLElement>('th button[aria-expanded]:not([aria-label])')!)
      expect(settings()).toContain('Required: every sample has it.')
      act(() => { session.edit(draft => patchRow(draft, fieldOf('number')!.schemaFieldId!, { required: false })) })
      expect(settings()).toContain('Optional, though every sample has it.')
      await addSample()
      act(() => { session.edit(draft => patchRow(draft, fieldOf('number')!.schemaFieldId!, { required: true })) })
      expect(settings()).toContain('Required, but New sample has none.')
   })

   it('shows only the rows behind the sentence, by their paths', async () => {
      await openCases()
      await addSample()
      await click(document.querySelector<HTMLElement>('[data-case-answer] [role="checkbox"]')!)
      expect(all('[data-case-row] th button[aria-expanded]:not([aria-label])').map(element => element.textContent)).toContain('client.name')
      expect(all('[data-case-row]')).toHaveLength(4)
   })

   it('speaks French', async () => {
      await render('fr')
      await press('Nouveau schéma')
      await press('Cas')
      expect(container.textContent).toContain('Premier exemple')
      expect(container.textContent).toContain('Une ligne par champ, une colonne par document attendu')
   })
})
