// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from './lib/filesystem/fakeDisk'
import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { serializeSchemaFile } from './lib/filesystem/schemaFile'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { newSchemaRecord } from './lib/schemaRecord'
import { TEST_BINDER, schemaTestBackend } from './lib/schemaTestBackend'
import { blankTypstDocument } from './lib/typst/model/blank'
import { sequentialIds } from './lib/typst/model/fixtures'
import { withPress } from './lib/typst/model/pressLayer'
import { captureTypstTemplate } from './lib/typst/templateLibrary/typstTemplate'
import type { BinderBackend } from './lib/binderBackend'
import type { DataField, SchemaLink, TypstDocument } from './lib/typst/model/types'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))
// No compiler under jsdom: the page shows nothing, which neither the Data panel nor the picker reads.
vi.mock('./hooks/useTypstCompile', async importOriginal => {
   const actual = await importOriginal<typeof import('./hooks/useTypstCompile')>()
   const state = { progress: actual.createCompileProgressStore(), result: null, resultDocument: null, lastGoodResult: null, lastGoodDocument: null, recompile: () => {} }
   return { ...actual, useTypstCompile: () => state }
})

// The schema picker, from the Data panel of an open document and from the New document dialog.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const string = (key: string, id?: string): DataField => ({ key, type: 'string', ...(id === undefined ? {} : { schemaFieldId: id }) })
const OWN = [string('number'), string('client')]
const LUMEN = { id: 's1', name: 'Lumen', json: '{"number": "18", "client": "Lumen"}' }

let container: HTMLDivElement
let root: Root
const save = vi.fn(async (_state: { typst: TypstDocument }) => 'doc-1')

function typstWith(fields: DataField[], schema?: SchemaLink): TypstDocument {
   const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
   return fields.length === 0 ? blank : withPress(blank, { fields, samples: [LUMEN], activeSample: LUMEN.id, ...(schema === undefined ? {} : { schema }) })
}

function template(name: string, fields: DataField[]) {
   return captureTypstTemplate({
      name, source: { typst: typstWith(fields), docTheme: 'light', docAccent: '#2dcea8' }, startsWith: 'pageTemplateAndText',
      thumbnail: null, id: name, createdAt: 1, now: 1, newId: sequentialIds(name),
   })
}

function writeSchema(name: string, version: number, fields: DataField[]): void {
   const record = { ...newSchemaRecord(`${name}-id`, name, '2026-12-01T00:00:00.000Z'), draft: fields, samples: [{ id: 's9', name: 'Case one', json: '{"number": "9"}' }] }
   const saved = version === 0 ? record : { ...record, version, revision: `${name}-${version}`, savedOn: '2026-12-01T00:00:00.000Z', published: fields }
   disk.files.set(`${TEST_BINDER}/.schemas/${name}.mintschema`, serializeSchemaFile(saved))
}

function fakeBinder(typst: TypstDocument): BinderBackend {
   return {
      loadDocument:        async () => ({ kind: 'typst', meta: { title: 'Invoice 2026-018', fields: [] }, typst, docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-12-01T00:00:00.000Z' }),
      saveDocument:        save,
      listDocuments:       async () => [],
      listAllFolders:      async () => [],
      listTemplates:       async () => [template('Plain', []), template('Priced', [string('price')])],
      getDocumentRecord:   async () => null,
      getDocumentFolderId: async () => null,
      getFolder:           async () => null,
      getFolderChildren:   async () => [],
      getFolderAncestors:  async () => [],
      subscribePreviews:   () => () => {},
      ...schemaTestBackend().backend,
   } as unknown as BinderBackend
}

function controls(): NativeBinderControls {
   return {
      activePath: TEST_BINDER, activeName: 'Test', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   } as unknown as NativeBinderControls
}

async function settle(): Promise<void> {
   for (let round = 0; round < 8; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function click(find: () => HTMLElement | null | undefined): Promise<void> {
   const element = find()
   if (element === null || element === undefined) throw new Error(`nothing to click for ${find.toString()}: ${document.body.textContent}`)
   act(() => element.click())
   await settle()
}

async function press(key: string, options: KeyboardEventInit = {}): Promise<void> {
   act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })) })
   await settle()
}

const at = (selector: string) => () => document.querySelector<HTMLElement>(selector)
const text = (selector: string): string | null => document.querySelector(selector)?.textContent ?? null
const named = (name: string) => () => [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].find(button => button.textContent === name || button.getAttribute('aria-label') === name)
const picker = (): Element | null => document.querySelector('[data-schema-picker]')
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-picker-row]')]
const chosen = (): string | null => text('[data-picker-row][aria-selected="true"] b')
const row = (name: string) => () => rows().find(each => each.querySelector('b')?.textContent === name)
const verb = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-picker-verb] button')!
const fieldRows = (): (string | null)[] => [...document.querySelectorAll('[data-field-row]')].map(each => each.getAttribute('data-field-row'))
const search = (): HTMLInputElement => document.querySelector<HTMLInputElement>('[data-picker-search]')!

async function type(value: string): Promise<void> {
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search(), value)
      search().dispatchEvent(new Event('input', { bubbles: true }))
   })
   await settle()
}

async function saved(): Promise<TypstDocument> {
   save.mockClear()
   await press('s', { ctrlKey: true })
   return save.mock.calls[0][0].typst
}

async function open(typst: TypstDocument): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: fakeBinder(typst), children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
}

async function openPicker(): Promise<void> {
   await click(at('[data-fields-menu]'))
   await click(named('Add from a schema...'))
}

async function openNewDocument(): Promise<void> {
   await press('n', { ctrlKey: true })
   await click(at('[data-new-document-kind="typst"]'))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [TEST_BINDER]: { documentIds: ['doc-1'], activeDocumentId: 'doc-1' } }))
   localStorage.setItem('documinter-dock-panels', JSON.stringify({
      activeLayout: { left: { width: 300, groups: [{ id: 'group-data', panels: ['data'], activePanel: 'data', flex: 1 }] }, right: { width: 300, groups: [] } },
      closedPanels: {}, floatingPanels: {},
   }))
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   Element.prototype.scrollIntoView = vi.fn()
   disk.reset(TEST_BINDER)
   disk.directories.add(`${TEST_BINDER}/.schemas`)
   writeSchema('Invoice', 3, [string('number', 'a'), string('due', 'b'), string('client', 'c')])
   writeSchema('Label', 1, [string('width', 'd')])
   writeSchema('Same', 1, [string('number', 'e'), string('client', 'f')])
   writeSchema('Unsaved', 0, [string('number', 'g')])
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

// The whole app, clicked through: over the default limit on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

describe('adding from a schema to the open document', () => {
   it('offers saved versions only, best fit first, and adds the missing fields and the link as one undo step', async () => {
      await open(typstWith(OWN))
      await openPicker()
      expect(rows().map(each => each.querySelector('b')?.textContent)).toEqual(['Same', 'Invoice', 'Label'])
      expect(text('[data-schema-waiting]')).toContain('Unsaved')
      await click(row('Invoice'))
      expect(verb().textContent).toBe('Add 1 field')
      await click(verb)
      expect(picker()).toBeNull()
      expect(fieldRows()).toEqual(['number', 'due', 'client'])
      expect(text('[data-schema-line]')).toContain('Invoiceversion 3')
      expect(document.body.textContent).toContain('1 field added.')

      const { press: added } = await saved()
      expect(added?.schema).toMatchObject({ id: 'Invoice-id', version: 3, revision: 'Invoice-3' })
      expect(added?.fields.map(field => field.schemaFieldId)).toEqual(['a', 'b', 'c'])
      expect(added?.samples).toEqual([LUMEN])

      await press('z', { ctrlKey: true })
      expect(fieldRows()).toEqual(['number', 'client'])
      expect(text('[data-schema-line]')).toBeNull()
      expect((await saved()).press).toEqual(typstWith(OWN).press)
   })

   it('says when the schemas could not be read, and reads them again', async () => {
      await open(typstWith(OWN))
      vi.spyOn(console, 'error').mockImplementation(() => {})
      disk.failOn = (call, path) => call === 'readDir' && path.endsWith('.schemas')
      await openPicker()
      expect(text('[data-schema-list-failure]')).toContain('Couldn\'t list the schemas.')
      expect(document.querySelector('[data-picker-none]')).toBeNull()
      disk.failOn = null
      await click(at('[data-schema-list-failure] button'))
      expect(rows()).toHaveLength(3)
   })

   it('links a document whose fields are those of a schema already', async () => {
      await open(typstWith(OWN))
      await openPicker()
      expect(chosen()).toBe('Same')
      await click(verb)
      expect(fieldRows()).toEqual(['number', 'client'])
      expect(text('[data-schema-line]')).toContain('Sameversion 1')
   })

   it('switches to another schema: every field stays, and those of the schema left become the document\'s own', async () => {
      const followed = [string('number', 'e'), string('client', 'f'), string('note', 'x')]
      await open(typstWith(followed, { id: 'Same-id', name: 'Same', version: 1, revision: 'Same-1', base: [string('number', 'e'), string('client', 'f')] }))
      await openPicker()
      await click(row('Same'))
      expect(verb().disabled).toBe(true)
      await click(row('Label'))
      expect(text('[data-picker-switch]')).toContain('This document follows Same, version 1. It will follow Label instead.')
      expect(verb().textContent).toBe('Add 1 field and switch')
      await click(verb)
      const { press: switched } = await saved()
      expect(switched?.fields.map(field => [field.key, field.schemaFieldId])).toEqual([['width', 'd'], ['number', undefined], ['client', undefined], ['note', undefined]])
      expect(switched?.schema?.name).toBe('Label')
      await press('z', { ctrlKey: true })
      expect((await saved()).press?.schema?.name).toBe('Same')
   })

   it('is reached from a document with no field, and leaves the keyboard on the fields menu', async () => {
      await open(typstWith([]))
      await click(at('[data-start-from-schema]'))
      await click(row('Label'))
      await click(verb)
      expect(fieldRows()).toEqual(['width'])
      expect(document.activeElement?.hasAttribute('data-fields-menu')).toBe(true)
   })

   it('goes by keyboard: search, the arrows, Enter to the button, Enter again', async () => {
      await open(typstWith(OWN))
      await openPicker()
      expect(document.activeElement).toBe(search())
      await press('ArrowDown')
      expect(chosen()).toBe('Invoice')
      await type('width')
      expect(rows()).toHaveLength(1)
      expect(chosen()).toBe('Label')
      await press('Escape')
      expect(search().value).toBe('')
      expect(rows()).toHaveLength(3)
      await type('due')
      await press('Enter')
      expect(document.activeElement).toBe(verb())
      expect(picker()).not.toBeNull()
      act(() => search().focus())
      await type('')
      await press('Escape')
      expect(picker()).toBeNull()
      expect(fieldRows()).toEqual(['number', 'client'])
      expect(document.activeElement?.hasAttribute('data-fields-menu')).toBe(true)
   })
})

describe('starting a new document from a schema', () => {
   it('gives the document the fields and the link, and no sample; Escape in the picker leaves the dialog open', async () => {
      await open(typstWith(OWN))
      await openNewDocument()
      await click(at('[data-choose-schema]'))
      await press('Escape')
      expect(picker()).toBeNull()
      expect(document.querySelector('[data-new-document-dialog]')).not.toBeNull()

      await click(at('[data-choose-schema]'))
      await click(row('Invoice'))
      expect(verb().textContent).toBe('Use Invoice')
      await click(verb)
      expect(text('[data-new-document-fields]')).toContain('Invoiceversion 3, 3 fields')
      await click(named('Create'))
      expect(document.querySelector('[data-new-document-dialog]')).toBeNull()
      expect(fieldRows()).toEqual(['number', 'due', 'client'])
      expect(text('[data-schema-line]')).toContain('Invoiceversion 3Up to date')
      expect(document.body.textContent).not.toContain('Case one')
   })

   it('leaves nothing to choose with a template that has fields, and keeps the choice for one that has none', async () => {
      await open(typstWith(OWN))
      await openNewDocument()
      await click(at('[data-choose-schema]'))
      await click(row('Label'))
      await click(verb)
      const templateRow = (name: string) => () => [...document.querySelectorAll<HTMLElement>('[data-new-document-library] button, [data-new-document-library] [role="option"], [data-new-document-library] [role="radio"]')].find(each => each.textContent?.startsWith(name))
      await click(templateRow('Priced'))
      expect(text('[data-new-document-fields]')).toContain('This template brings its own data fields.')
      expect(at('[data-choose-schema]')()).toHaveProperty('disabled', true)
      await click(templateRow('Plain'))
      expect(text('[data-new-document-fields]')).toContain('Label')
      await click(templateRow('Priced'))
      await click(named('Create'))
      expect(fieldRows()).toEqual(['price'])
      expect(text('[data-schema-line]')).toBeNull()
   })
})
