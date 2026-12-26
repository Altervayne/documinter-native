// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from './lib/filesystem/fakeDisk'
import { isAvailable, resetDatabases } from './lib/filesystem/fakeDatabase'
import { serializeSchemaFile } from './lib/filesystem/schemaFile'
import { parseMint } from './lib/filesystem/mintFile'
import { serializeTemplateFile } from './lib/filesystem/templateFile'
import { documentFile, followingDocument, invoiceSchema } from './lib/filesystem/schemaTestSupport'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { TEST_BINDER, schemaOnDisk } from './lib/schemaTestBackend'
import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { createFilesystemBackend } from './lib/filesystem/filesystemBackend'

import type { TypstDocument } from './lib/typst/model/types'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./lib/filesystem/fakeDisk')).fakeFileSystem, watch: async () => () => {} }))
vi.mock('@tauri-apps/plugin-sql', async () => ({ default: (await import('./lib/filesystem/fakeDatabase')).default }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => {} }))
// No compiler under jsdom: the page shows nothing, which the Data panel does not read.
vi.mock('./hooks/useTypstCompile', async importOriginal => {
   const actual = await importOriginal<typeof import('./hooks/useTypstCompile')>()
   const state = { progress: actual.createCompileProgressStore(), result: null, resultDocument: null, lastGoodResult: null, lastGoodDocument: null, recompile: () => {} }
   return { ...actual, useTypstCompile: () => state }
})

// Documents open in tabs, updated from the Review page: each in its own history, with its unsaved edits, and what is in
// the files afterwards.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const before = invoiceSchema({ samples: [], images: [], assets: {} })
const schema = { ...before, version: 3, revision: 'revision-3', published: [...before.published, { key: 'reference', type: 'string' as const, schemaFieldId: 'id:reference' }] }
schema.draft = schema.published
const plain = followingDocument(before, 2)

const pathOf = (title: string): string => `${TEST_BINDER}/${title}.mint`
function typstIn(title: string): TypstDocument {
   const loaded = parseMint(disk.files.get(pathOf(title)) ?? '')?.loaded
   if (loaded?.kind !== 'typst') throw new Error(`${title} is not a document`)
   return loaded.typst
}
const keysIn = (title: string): string[] => typstIn(title).press!.fields.map(field => field.key)
const revisionIn = (title: string): string | undefined => typstIn(title).press?.schema?.revision

function controls(): NativeBinderControls {
   return {
      activePath: TEST_BINDER, activeName: 'Test', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}), deleteBinder: vi.fn(async () => {}),
      registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   } as unknown as NativeBinderControls
}

async function settle(): Promise<void> {
   for (let round = 0; round < 8; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

const until = (check: () => void): Promise<void> => act(async () => { await vi.waitFor(check, 5000) })

async function click(find: () => Element | null | undefined): Promise<void> {
   const element = find()
   if (!(element instanceof HTMLElement)) throw new Error(`nothing to click for ${find.toString()}: ${document.body.textContent}`)
   act(() => element.click())
   await settle()
}

const named = (name: string) => () => [...document.querySelectorAll('button, [role="menuitem"]')].find(button => button.textContent === name || button.getAttribute('aria-label') === name)
const starting = (text: string) => () => [...document.querySelectorAll('button')].find(button => button.textContent?.startsWith(text))
const line = (): string | null => document.querySelector('[data-schema-line]')?.textContent ?? null
const fieldRows = (): string[] => [...document.querySelectorAll('[data-field-row]')].map(row => row.getAttribute('data-field-row')!)
const pane = (): string => document.querySelector('[data-review-pane]')?.textContent ?? ''
const listed = (state: string): string[] => [...document.querySelectorAll(`[data-review-group="${state}"] b`)].map(title => title.textContent ?? '')
const reviewRead = (): Promise<void> => until(() => { if (document.querySelector('[data-review-pane]')?.childElementCount === 0 || document.body.textContent?.includes('Reading the documents')) throw new Error('still reading') })

async function press(key: string): Promise<void> {
   act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true })) })
   await settle()
}

const tabOf = (title: string): Element | undefined => [...document.querySelectorAll('[data-tab-key]')].find(candidate => candidate.textContent?.includes(title))
const showTab = (title: string): Promise<void> => click(() => tabOf(title))
const toDocuments = (): Promise<void> => click(starting('Back to documents'))

/** From the library's card to the review of every document. */
async function openReviewFromCard(): Promise<void> {
   await click(named('Main menu'))
   await click(() => document.querySelector('[data-rail-section="schemas"]'))
   await click(starting('3 behind'))
   await reviewRead()
}

async function start(openIds: string[], active: string): Promise<void> {
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [TEST_BINDER]: { documentIds: openIds, activeDocumentId: active } }))
   const backend = await createFilesystemBackend(TEST_BINDER)
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend, children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem('documinter-dock-layout', JSON.stringify({
      activeLayout: { left: { width: 300, groups: [{ id: 'group-data', panels: ['data'], activePanel: 'data', flex: 1 }] }, right: { width: 300, groups: [] } },
      closedPanels: {}, floatingPanels: {},
   }))
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   disk.reset(TEST_BINDER)
   resetDatabases()
   disk.directories.add(`${TEST_BINDER}/.schemas`)
   disk.files.set(`${TEST_BINDER}/.schemas/invoice.mintschema`, serializeSchemaFile(schema))
   for (const title of ['One', 'Two', 'Three']) disk.files.set(pathOf(title), documentFile(title.toLowerCase(), title, plain))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

const describeWithIndex = isAvailable ? describe : describe.skip

// The whole app, clicked through: over the default limit on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

describeWithIndex('updating documents from the Review page', () => {
   it('updates the open ones in their tabs and the closed one in its file, each open one a single undo step of its own', async () => {
      await start(['one', 'two'], 'one')
      // An edit not saved yet, in the tab that will be in the background.
      await click(named('Add field'))
      await showTab('Two')
      expect(line()).toContain('Invoice has a newer version.')

      await openReviewFromCard()
      expect(listed('ready')).toEqual(['One', 'Three', 'Two'])
      expect(pane()).toContain('3 documents are ready')
      await click(named('Update 3 documents'))
      await until(() => { if (!pane().includes('3 documents updated')) throw new Error(pane()) })
      expect(['One', 'Two', 'Three'].map(revisionIn)).toEqual(['revision-3', 'revision-3', 'revision-3'])
      expect(keysIn('One')).toEqual(expect.arrayContaining(['field', 'reference']))

      await toDocuments()
      expect(line()).toBe('Invoiceversion 3Up to date')
      await showTab('One')
      expect(line()).toBe('Invoiceversion 3Up to date')
      expect(fieldRows()).toEqual(expect.arrayContaining(['field', 'reference']))
      await press('z')
      expect(line()).toContain('Invoice has a newer version.')
      expect(fieldRows()).toContain('field')
      expect(fieldRows()).not.toContain('reference')
      await press('z')
      expect(fieldRows()).not.toContain('field')
      await press('y')
      await press('y')
      expect(line()).toBe('Invoiceversion 3Up to date')
      await showTab('Two')
      expect(fieldRows()).toContain('reference')

      // What is saved after the update holds both.
      await click(named('Add field'))
      await press('s')
      expect(keysIn('Two')).toEqual(expect.arrayContaining(['field', 'reference']))
      expect(revisionIn('Two')).toBe('revision-3')
   })

   it('opens from the line on the document shown, and takes an edit made just before', async () => {
      await start(['one'], 'one')
      await click(named('Add field'))
      await click(named('Review'))
      await reviewRead()
      expect(document.querySelector('[data-review-pane]')?.getAttribute('data-review-pane')).toBe('document:one')
      expect(pane()).toContain('One')
      await click(named('Update this document'))
      await until(() => { if (!pane().includes('At version 3, up to date.')) throw new Error(pane()) })
      expect(keysIn('One')).toEqual(expect.arrayContaining(['field', 'reference']))
      expect(revisionIn('Two')).toBe('revision-2')
      await click(named('Go to the document'))
      expect(line()).toBe('Invoiceversion 3Up to date')
   })

   it('keeps an update that could not be saved as unsaved work when its tab is shown, saves it, and asks before closing it', async () => {
      await start(['one', 'two'], 'two')
      await openReviewFromCard()
      disk.failOn = (call, path) => call === 'writeTextFile' && path === pathOf('One')
      await click(() => [...document.querySelectorAll('[data-review-group="ready"] button')].find(button => button.textContent?.includes('One')))
      await click(named('Update this document'))
      await until(() => { if (!pane().includes('not saved')) throw new Error(pane()) })
      expect(revisionIn('One')).toBe('revision-2')
      await click(named('Go to the document'))
      expect(line()).toBe('Invoiceversion 3Up to date')

      await click(() => tabOf('One')?.querySelector('button'))
      expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).not.toBeNull()
      expect(tabOf('One')).toBeDefined()
      await click(named('Cancel'))

      // On a slow run the autosave has already failed once: showing the tab again starts a new one.
      disk.failOn = null
      await showTab('Two')
      await showTab('One')
      await until(() => { if (revisionIn('One') !== 'revision-3') throw new Error('not saved') })
      expect(keysIn('One')).toContain('reference')
   })

   it('shows a tab with nothing to save without saving it', async () => {
      await start(['one', 'two'], 'one')
      const files = [disk.files.get(pathOf('One')), disk.files.get(pathOf('Two'))]
      disk.events = []
      await showTab('Two')
      await showTab('One')
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 1800)) })
      expect(disk.events.filter(event => event.startsWith('write'))).toEqual([])
      expect([disk.files.get(pathOf('One')), disk.files.get(pathOf('Two'))]).toEqual(files)
   })

   it.each([['with a new date', '2026-06-01T00:00:00.000Z'], ['with its date kept', '2026-01-01T00:00:00.000Z']])('leaves a file another program changed under its open tab as it is, %s', async (_date, date) => {
      await start(['one'], 'one')
      const theirs = documentFile('one', 'One', { ...plain, flow: [] }).replaceAll('2026-01-01T00:00:00.000Z', date)
      await click(named('Review'))
      await reviewRead()
      disk.files.set(pathOf('One'), theirs)
      await click(named('Update this document'))
      await until(() => { if (!pane().includes('Another program changed this file.')) throw new Error(pane()) })
      expect(disk.files.get(pathOf('One'))).toBe(theirs)
   })

   it('says at once that a version is skipped, from the line and from the page', async () => {
      await start(['one', 'two'], 'one')
      await click(named('Skip this version'))
      expect(line()).toContain('Version 3 skipped')
      expect(schemaOnDisk('invoice').skipped).toEqual({ one: 'revision-3' })
      await showTab('Two')
      await click(named('Review'))
      await reviewRead()
      expect(listed('skipped')).toEqual(['One'])
      await click(named('Skip this version'))
      await toDocuments()
      expect(line()).toContain('Version 3 skipped')
   })

   it('keeps the skip of a document never saved in its tab, and writes it with the first save', async () => {
      disk.directories.add(`${TEST_BINDER}/.templates`)
      disk.files.set(`${TEST_BINDER}/.templates/monthly.mintplate`, serializeTemplateFile({
         kind: 'typst', id: 'monthly', name: 'Monthly', createdAt: 1, updatedAt: 2, startsWith: 'pageTemplateAndText', docTheme: 'light', docAccent: '#2dcea8', typst: plain,
      }))
      await start(['one'], 'one')
      await click(named('Main menu'))
      await click(() => document.querySelector('[data-rail-section="templates"]'))
      await click(() => document.querySelector('[data-template-card="monthly"] button'))
      expect(line()).toContain('Invoice has a newer version.')
      await click(named('Skip this version'))
      expect(line()).toContain('Version 3 skipped')
      expect(schemaOnDisk('invoice').skipped).toEqual({})

      const files = disk.under(TEST_BINDER)
      await press('s')
      await until(() => { if (Object.keys(schemaOnDisk('invoice').skipped).length === 0) throw new Error('not written') })
      const saved = disk.under(TEST_BINDER).find(path => path.endsWith('.mint') && !files.includes(path))
      expect(schemaOnDisk('invoice').skipped).toEqual({ [String(parseMint(disk.files.get(saved!)!)!.id)]: 'revision-3' })
      await settle()
      expect(line()).toContain('Version 3 skipped')
   })

   it('goes to the schema from its name', async () => {
      await start(['one'], 'one')
      await click(named('Review'))
      await reviewRead()
      await click(named('Invoice'))
      expect(document.querySelector('[data-schema-editor]')).not.toBeNull()
      expect(document.querySelector('[data-schema-review]')).toBeNull()
   })

   it('closes with Esc before the menu does', async () => {
      await start(['one'], 'one')
      await click(named('Review'))
      await reviewRead()
      act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
      await settle()
      expect(document.querySelector('[data-schema-review]')).toBeNull()
      expect(document.querySelector('[data-schemas-page]')).not.toBeNull()
   })
})
