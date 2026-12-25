// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls, type PendingLaunchOpen } from './contexts/NativeBinderContext'
import { mkSection } from './lib/document'
import { writeLaunchTabs, type LaunchTabs } from './lib/appSettings'
import { clearErrorLog, getErrorAttention, openErrorLog, reportError } from './lib/errors'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'
import type { TinFile } from './lib/tinFile'

// App with no tab open: every path that empties the tab list lands on Home (closing the last tab, a Tin replace, a
// launch with nothing to open, a Binder switch), the "Tabs at launch" setting at launch and on a switch, the
// hydration flag that keeps Home from showing before the restored tabs land, and the shortcuts with no document.
// Nothing open is the Main menu on Home, so the Main menu's entries, its way back and the sections a store opens
// (the error log) are tested here too.

vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))

const LAUNCHED_TIN: TinFile = { format: 'documinter-tin', version: 1, exportedAt: '2026-10-01T00:00:00.000Z', templates: [], folders: [], documents: [] } as unknown as TinFile
vi.mock('./lib/tinFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/tinFile')>(),
   gunzipToString: async () => '{}',
   parseTin:       () => LAUNCHED_TIN,
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const BINDER_A = 'C:\\Binders\\A'
const BINDER_B = 'C:\\Binders\\B'

function loadedDocument(title: string): LoadedDocument {
   return {
      kind: 'documint', meta: { title, fields: [] }, sections: [mkSection('Intro')],
      docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-10-01T00:00:00.000Z',
   }
}

interface FakeBinder {
   backend:  BinderBackend
   load:     ReturnType<typeof vi.fn>
   save:     ReturnType<typeof vi.fn>
   importTin: ReturnType<typeof vi.fn>
}

function fakeBinder(documents: Record<string, LoadedDocument>, load?: (id: string) => Promise<LoadedDocument | null>): FakeBinder {
   const loadFn      = vi.fn(load ?? (async (id: string) => documents[id] ?? null))
   const saveFn      = vi.fn(async () => 'saved-id')
   const importTinFn = vi.fn(async () => ({ templates: 0, folders: 0, documents: 0 }))
   const backend = {
      loadDocument:       loadFn,
      saveDocument:       saveFn,
      listDocuments:      async () => [],
      listAllFolders:     async () => [],
      listTemplates:      async () => [],
      getDocumentRecord:  async () => null,
      getDocumentFolderId: async () => null,
      getFolder:          async () => null,
      getFolderChildren:  async () => [],
      getFolderAncestors: async () => [],
      importTin:          importTinFn,
      subscribe:          () => () => {},
      subscribePreviews: () => () => {},
   } as unknown as BinderBackend
   return { backend, load: loadFn, save: saveFn, importTin: importTinFn }
}

function controls(activePath: string, pendingLaunchOpen: PendingLaunchOpen | null = null): NativeBinderControls {
   return {
      activePath, activeName: activePath === BINDER_A ? 'Client work' : 'Archive', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen, consumeLaunchOpen: vi.fn(),
   }
}

/** Renders App the way the native host does: keyed by Binder, under its backend and controls. */
async function renderApp(binder: FakeBinder, activePath = BINDER_A, pendingLaunchOpen: PendingLaunchOpen | null = null): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { key: activePath, backend: binder.backend, children:
         createElement(NativeBinderProvider, { value: controls(activePath, pendingLaunchOpen), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
}

async function settle(): Promise<void> {
   for (let round = 0; round < 5; round++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

function storeTabs(binderPath: string, documentIds: string[]): void {
   const sets = JSON.parse(localStorage.getItem(BINDER_TABS_KEY) ?? '{}') as Record<string, unknown>
   sets[binderPath] = { documentIds, activeDocumentId: documentIds[0] ?? null }
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify(sets))
}

function storedTabs(binderPath: string): string[] | undefined {
   const sets = JSON.parse(localStorage.getItem(BINDER_TABS_KEY) ?? '{}') as Record<string, { documentIds: string[] }>
   return sets[binderPath]?.documentIds
}

function setLaunch(setting: LaunchTabs): void {
   writeLaunchTabs(setting)
}

const startSurface = () => container.querySelector('[data-start-surface]')
const sectionPage = () => container.querySelector('[data-main-menu-page]')?.getAttribute('data-main-menu-page') ?? null
const tabTitles = () => [...container.querySelectorAll('[aria-label="Close tab"]')].map(button => button.parentElement?.textContent ?? '')

function press(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true, ...options })
   act(() => { document.dispatchEvent(event) })
   return event
}

function buttonByText(text: string): HTMLButtonElement {
   const found = [...document.querySelectorAll('button')].find(button => button.textContent?.trim().startsWith(text))
   if (found === undefined) throw new Error(`no "${text}" button`)
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

describe('launch', () => {
   it('lands on Home when the Binder has no tabs to restore', async () => {
      await renderApp(fakeBinder({}))
      expect(startSurface()).not.toBeNull()
      expect(tabTitles()).toEqual([])
      expect(container.textContent).toContain('No document open')
      expect(container.textContent).toContain('Recent in Client work')
   })

   it('shows no start surface while the restored tabs are still loading', async () => {
      storeTabs(BINDER_A, ['doc-1'])
      let finishLoad: (loaded: LoadedDocument | null) => void = () => {}
      const binder = fakeBinder({}, () => new Promise(resolve => { finishLoad = resolve }))
      await renderApp(binder)
      expect(startSurface()).toBeNull()
      expect(container.querySelector('[data-no-document-panel]')).toBeNull()
      await act(async () => { finishLoad(loadedDocument('Report')) })
      await settle()
      expect(startSurface()).toBeNull()
      expect(tabTitles()).toEqual(['Report'])
   })

   it('lands on the start surface when every stored document is gone', async () => {
      storeTabs(BINDER_A, ['gone'])
      await renderApp(fakeBinder({}))
      expect(startSurface()).not.toBeNull()
   })

   it('Restore reopens the stored tabs', async () => {
      storeTabs(BINDER_A, ['doc-1', 'doc-2'])
      await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') }))
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
      expect(startSurface()).toBeNull()
   })

   it('None opens nothing and reads no stored document', async () => {
      setLaunch('none')
      storeTabs(BINDER_A, ['doc-1'])
      const binder = fakeBinder({ 'doc-1': loadedDocument('Report') })
      await renderApp(binder)
      expect(binder.load).not.toHaveBeenCalled()
      expect(tabTitles()).toEqual([])
      expect(startSurface()).not.toBeNull()
   })

   it('New document opens one untitled document and no stored tab', async () => {
      setLaunch('new')
      storeTabs(BINDER_A, ['doc-1'])
      await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report') }))
      expect(tabTitles()).toEqual(['Untitled document'])
      expect(startSurface()).toBeNull()
   })
})

describe('closing tabs', () => {
   it('closing the last tab lands on Home, with no workspace under it, and keeps an empty set', async () => {
      storeTabs(BINDER_A, ['doc-1'])
      await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report') }))
      const close = container.querySelector<HTMLButtonElement>('[aria-label="Close tab"]')
      act(() => { close?.click() })
      await settle()
      expect(tabTitles()).toEqual([])
      expect(startSurface()).not.toBeNull()
      expect(sectionPage()).toBe('home')
      expect(container.querySelector('[data-no-document-panel]')).toBeNull()
      expect(storedTabs(BINDER_A)).toEqual([])
   })
})

describe('Tin replace', () => {
   it('closes every tab and lands on the start surface', async () => {
      storeTabs(BINDER_A, ['doc-1'])
      const binder = fakeBinder({ 'doc-1': loadedDocument('Report') })
      await renderApp(binder, BINDER_A, { kind: 'tin', filePath: 'C:\\bundle.tin' })
      act(() => { buttonByText('Replace the whole binder').click() })
      await settle()
      act(() => { buttonByText('Erase and restore').click() })
      await settle()
      expect(binder.importTin).toHaveBeenCalledWith(LAUNCHED_TIN, 'replace', '0', undefined)
      expect(tabTitles()).toEqual([])
      expect(startSurface()).not.toBeNull()
   })
})

describe('Binder switch', () => {
   it('each Binder opens its own tabs, and a Binder with none opens on the start surface', async () => {
      storeTabs(BINDER_A, ['doc-1'])
      const binderA = fakeBinder({ 'doc-1': loadedDocument('Report') })
      await renderApp(binderA, BINDER_A)
      expect(tabTitles()).toEqual(['Report'])
      await renderApp(fakeBinder({}), BINDER_B)
      expect(tabTitles()).toEqual([])
      expect(startSurface()).not.toBeNull()
      expect(container.textContent).toContain('Recent in Archive')
      await renderApp(binderA, BINDER_A)
      expect(tabTitles()).toEqual(['Report'])
   })

   it('None applies on a switch too', async () => {
      storeTabs(BINDER_A, ['doc-1'])
      storeTabs(BINDER_B, ['doc-2'])
      await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report') }), BINDER_A)
      setLaunch('none')
      await renderApp(fakeBinder({ 'doc-2': loadedDocument('Minutes') }), BINDER_B)
      expect(tabTitles()).toEqual([])
      expect(startSurface()).not.toBeNull()
   })
})

describe('shortcuts with no document', () => {
   it('Ctrl+S saves nothing, Ctrl+E opens no export, and both keep the webview from acting', async () => {
      const binder = fakeBinder({})
      await renderApp(binder)
      expect(press('s').defaultPrevented).toBe(true)
      expect(press('e').defaultPrevented).toBe(true)
      await settle()
      expect(binder.save).not.toHaveBeenCalled()
      expect(document.querySelector('[aria-modal="true"]')).toBeNull()
   })

   it('Ctrl+N opens the New document dialog and Ctrl+O the Binder', async () => {
      await renderApp(fakeBinder({}))
      expect(press('n').defaultPrevented).toBe(true)
      await settle()
      expect(document.querySelector('[data-new-document-dialog]')).not.toBeNull()
      act(() => { buttonByText('Cancel').click() })
      press('o')
      await settle()
      expect(startSurface()).toBeNull()
   })

   it('the start surface opens the New document dialog on the type asked for', async () => {
      await renderApp(fakeBinder({}))
      act(() => { buttonByText('New Typst document').click() })
      await settle()
      expect(document.querySelector('[data-new-document-body]')?.getAttribute('data-new-document-body')).toBe('typst')
   })

   it('nothing open is the Main menu on Home: no Document menu, no pane toggles, and Esc has nowhere to go', async () => {
      await renderApp(fakeBinder({}))
      expect([...document.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Document')).toBe(false)
      expect(press('D', { shiftKey: true }).defaultPrevented).toBe(true)
      expect(escape().defaultPrevented).toBe(false)
      expect(startSurface()).not.toBeNull()
      expect(container.querySelector('[data-main-menu-no-document]')?.textContent).toBe('No document open')
      expect(container.querySelector('[data-main-menu-back]')).toBeNull()
   })
})

// ==== The Main menu with documents open ====

const sectionShown = () => container.querySelector('[data-main-menu-section]')?.getAttribute('data-main-menu-section') ?? null
const backButton = () => container.querySelector<HTMLButtonElement>('[data-main-menu-back]')

function escape(): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
   act(() => { document.dispatchEvent(event) })
   return event
}

async function renderTwoTabs(): Promise<void> {
   storeTabs(BINDER_A, ['doc-1', 'doc-2'])
   await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') }))
}

describe('the Main menu', () => {
   it('Ctrl+O opens the Binder and closes it again on the tab that was left', async () => {
      await renderTwoTabs()
      expect(sectionShown()).toBeNull()
      press('o')
      await settle()
      expect(sectionShown()).toBe('binder')
      expect(tabTitles()).toEqual([])
      press('o')
      await settle()
      expect(sectionShown()).toBeNull()
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
   })

   it('Back names the tab it returns to and counts the open tabs', async () => {
      await renderTwoTabs()
      press('o')
      await settle()
      const back = backButton()
      expect(back?.textContent).toBe('Back to documents2')
      expect(back?.title).toBe('Back to "Report" (Esc)')
      act(() => { back?.click() })
      await settle()
      expect(sectionShown()).toBeNull()
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
   })

   it('Esc goes back, and the Main menu button opens the last section visited', async () => {
      await renderTwoTabs()
      press(',')
      await settle()
      expect(sectionShown()).toBe('settings')
      expect(escape().defaultPrevented).toBe(true)
      await settle()
      expect(sectionShown()).toBeNull()
      act(() => { buttonByText('Main menu').click() })
      await settle()
      expect(sectionShown()).toBe('settings')
      act(() => { buttonByText('Main menu').click() })
      await settle()
      expect(sectionShown()).toBeNull()
   })

   it('stands the document shortcuts down while it shows', async () => {
      const binder = fakeBinder({ 'doc-1': loadedDocument('Report') })
      storeTabs(BINDER_A, ['doc-1'])
      await renderApp(binder)
      press('o')
      await settle()
      expect(press('e').defaultPrevented).toBe(true)
      await settle()
      expect(document.querySelector('[aria-modal="true"]')).toBeNull()
      expect(sectionShown()).toBe('binder')
   })
})

describe('the Main menu sections', () => {
   it('the first press of the Main menu button lands on Home, which lists the open documents', async () => {
      await renderTwoTabs()
      act(() => { buttonByText('Main menu').click() })
      await settle()
      expect(sectionShown()).toBe('home')
      expect(container.textContent).toContain('2 documents open')
      expect(container.querySelectorAll('[data-open-tab]')).toHaveLength(2)
   })

   it('a Home row makes that tab the active one and returns to the workspace', async () => {
      await renderTwoTabs()
      act(() => { buttonByText('Main menu').click() })
      await settle()
      act(() => { container.querySelectorAll<HTMLElement>('[data-open-tab]')[1].click() })
      await settle()
      expect(sectionShown()).toBeNull()
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
      // The tab left is the one clicked: Back names it.
      act(() => { buttonByText('Main menu').click() })
      await settle()
      expect(backButton()?.title).toBe('Back to "Minutes" (Esc)')
   })

   it('the rail moves between sections without touching the tabs, and Back returns to the tab left', async () => {
      await renderTwoTabs()
      press('o')
      await settle()
      expect(sectionShown()).toBe('binder')
      for (const section of ['home', 'errorLog', 'recovery', 'about']) {
         act(() => { container.querySelector<HTMLElement>(`[data-rail-section="${section}"]`)?.click() })
         await settle()
         expect(sectionPage()).toBe(section)
      }
      act(() => { backButton()?.click() })
      await settle()
      expect(sectionShown()).toBeNull()
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
   })

   it('Templates opens the Binder on its Templates tab', async () => {
      await renderTwoTabs()
      press('o')
      await settle()
      act(() => { container.querySelector<HTMLElement>('[data-rail-section="templates"]')?.click() })
      await settle()
      expect(sectionPage()).toBe('templates')
      expect(sectionShown()).toBe('templates')
   })
})

describe('openErrorLog() reaches the Error log section', () => {
   afterEach(() => { clearErrorLog() })

   it('shows the section whatever was on screen, marks the failures seen, and closes the log when Back leaves it', async () => {
      await renderTwoTabs()
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save.' }) })
      expect(getErrorAttention()).toMatchObject({ unseen: 1, logOpen: false })
      act(() => { openErrorLog() })
      await settle()
      expect(sectionPage()).toBe('errorLog')
      expect(sectionShown()).toBe('errorLog')
      expect(getErrorAttention()).toMatchObject({ unseen: 0, logOpen: true })
      expect(tabTitles()).toEqual([])
      act(() => { backButton()?.click() })
      await settle()
      expect(sectionShown()).toBeNull()
      expect(getErrorAttention().logOpen).toBe(false)
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
   })

   it('opens from the band\'s count of failures, and Esc leaves', async () => {
      await renderTwoTabs()
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save.' }) })
      const count = [...document.querySelectorAll<HTMLButtonElement>('button[title]')].find(element => element.title.includes('not seen yet') || element.title.includes('error'))
      act(() => { count?.click() })
      await settle()
      expect(sectionPage()).toBe('errorLog')
      expect(escape().defaultPrevented).toBe(true)
      await settle()
      expect(sectionShown()).toBeNull()
      expect(getErrorAttention().logOpen).toBe(false)
   })

   it('opens on the Error log with nothing open too, and a rail click away closes the log', async () => {
      await renderApp(fakeBinder({}))
      act(() => { openErrorLog() })
      await settle()
      expect(sectionPage()).toBe('errorLog')
      act(() => { container.querySelector<HTMLElement>('[data-rail-section="home"]')?.click() })
      await settle()
      expect(sectionPage()).toBe('home')
      expect(getErrorAttention().logOpen).toBe(false)
   })

   it('opens from the rail without the store being called first, and still marks the failures seen', async () => {
      await renderTwoTabs()
      press('o')
      await settle()
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save.' }) })
      expect(getErrorAttention().unseen).toBe(1)
      act(() => { container.querySelector<HTMLElement>('[data-rail-section="errorLog"]')?.click() })
      await settle()
      expect(getErrorAttention()).toMatchObject({ unseen: 0, logOpen: true })
   })
})
