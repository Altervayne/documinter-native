// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { mkSection } from './lib/document'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'

// The save bookkeeping of an edit on a saved tab: the tab shows its unsaved changes, autosave writes them, and the
// stored tab set is written when the tabs change, never on an edit that leaves the set as it was.

vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const BINDER = 'C:\\Binders\\Save'
const AUTOSAVE_WAIT_MS = 1700

let container: HTMLDivElement
let root: Root

function loadedDocument(title: string): LoadedDocument {
   return {
      kind: 'documint', meta: { title, fields: [] }, sections: [mkSection('Intro')],
      docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-10-01T00:00:00.000Z',
   }
}

function fakeBinder(documents: Record<string, LoadedDocument>): { backend: BinderBackend; save: ReturnType<typeof vi.fn> } {
   const save = vi.fn(async (_state: unknown, _presentation: unknown, existingId?: string) => existingId ?? 'saved-id')
   const backend = {
      loadDocument:        async (id: string) => documents[id] ?? null,
      saveDocument:        save,
      listDocuments:       async () => [],
      listAllFolders:      async () => [],
      listTemplates:       async () => [],
      getDocumentRecord:   async () => null,
      getDocumentFolderId: async () => null,
      getFolder:           async () => null,
      getFolderChildren:   async () => [],
      getFolderAncestors:  async () => [],
      importTin:           async () => ({ templates: 0, folders: 0, documents: 0 }),
      subscribe:           () => () => {},
      subscribePreviews: () => () => {},
   } as unknown as BinderBackend
   return { backend, save }
}

function controls(): NativeBinderControls {
   return {
      activePath: BINDER, activeName: 'Save', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   }
}

async function renderApp(backend: BinderBackend): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend, children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
}

async function settle(milliseconds = 0): Promise<void> {
   for (let round = 0; round < 5; round++) await act(async () => { await new Promise(resolve => setTimeout(resolve, milliseconds)) })
}

function storedSet(): { documentIds: string[]; activeDocumentId: string | null } | undefined {
   const sets = JSON.parse(localStorage.getItem(BINDER_TABS_KEY) ?? '{}') as Record<string, { documentIds: string[]; activeDocumentId: string | null }>
   return sets[BINDER]
}

const tabTitles = () => [...container.querySelectorAll('[aria-label="Close tab"]')].map(button => button.parentElement?.textContent ?? '')
const closeButtons = () => [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Close tab"]')]
const showsUnsaved = (index: number) => closeButtons()[index]?.querySelector('.bg-yellow') !== null

/** Renames the active tab through the title bar's inline edit: an edit through the one commit path. */
async function renameActiveTab(title: string): Promise<void> {
   const activeTitle = [...container.querySelectorAll<HTMLElement>('[data-tab-key] span')].find(span => span.className.includes('font-semibold'))
   if (activeTitle === undefined) throw new Error('no active tab title')
   act(() => { activeTitle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
   const input = container.querySelector<HTMLInputElement>('input[aria-label="Document title"]')
   if (input === null) throw new Error('no title input')
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, title)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
   act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
   await settle()
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [BINDER]: { documentIds: ['doc-1', 'doc-2'], activeDocumentId: 'doc-1' } }))
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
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

describe('an edit on a saved tab', () => {
   it('restores the stored tabs', async () => {
      await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') }).backend)
      expect(tabTitles()).toEqual(['Report', 'Minutes'])
      expect(storedSet()).toEqual({ documentIds: ['doc-1', 'doc-2'], activeDocumentId: 'doc-1' })
   })

   it('shows the unsaved changes, then autosaves them', async () => {
      const binder = fakeBinder({ 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') })
      await renderApp(binder.backend)
      expect(showsUnsaved(0)).toBe(false)
      await renameActiveTab('Annual report')
      expect(tabTitles()[0]).toBe('Annual report')
      expect(showsUnsaved(0)).toBe(true)
      expect(binder.save).not.toHaveBeenCalled()
      await settle(AUTOSAVE_WAIT_MS / 5)
      expect(binder.save).toHaveBeenCalledTimes(1)
      expect(binder.save.mock.calls[0][0]).toMatchObject({ meta: { title: 'Annual report' } })
      expect(binder.save.mock.calls[0][2]).toBe('doc-1')
   })

   it('takes a change told of while its own save is returning for that save, not for another program\'s', async () => {
      const binder = fakeBinder({ 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') })
      const listeners = new Set<() => void>()
      let release: (() => void) | null = null
      let updatedAt = '2026-10-01T00:00:00.000Z'
      let isHeld = false
      binder.save.mockImplementation(async (_state: unknown, _presentation: unknown, existingId?: string) => {
         updatedAt = '2026-10-02T00:00:00.000Z'
         isHeld = true
         return existingId ?? 'saved-id'
      })
      Object.assign(binder.backend, {
         getDocumentRecord: async (id: string) => {
            const record = { id, updatedAt: id === 'doc-1' ? updatedAt : '2026-10-01T00:00:00.000Z', meta: { title: '', fields: [] } }
            // The record the save reads back comes last.
            if (isHeld) {
               isHeld = false
               await new Promise<void>(resolve => { release = resolve })
            }
            return record
         },
         subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      })
      await renderApp(binder.backend)
      await renameActiveTab('Annual report')
      await settle(AUTOSAVE_WAIT_MS / 5)
      expect(release).not.toBeNull()
      act(() => { for (const listener of listeners) listener() })
      await settle()
      act(() => release!())
      await settle()
      expect(document.body.textContent).not.toContain('Changed on disk')
      expect(tabTitles()[0]).toBe('Annual report')
      expect(binder.save).toHaveBeenCalledTimes(1)

      // A later change by another program is still asked about.
      updatedAt = '2026-10-03T00:00:00.000Z'
      await renameActiveTab('My report')
      act(() => { for (const listener of listeners) listener() })
      await settle()
      expect(document.body.textContent).toContain('Changed on disk')
   })

   it('still checks the other tabs while the save of one does not return', async () => {
      const documents = { 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') }
      const binder = fakeBinder(documents)
      const listeners = new Set<() => void>()
      binder.save.mockImplementation(() => new Promise<string>(() => {}))
      Object.assign(binder.backend, {
         getDocumentRecord: async (id: 'doc-1' | 'doc-2') => ({ id, updatedAt: documents[id].updatedAt, meta: documents[id].meta }),
         subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      })
      await renderApp(binder.backend)
      await renameActiveTab('Annual report')
      await settle(AUTOSAVE_WAIT_MS / 5)
      expect(binder.save).toHaveBeenCalledTimes(1)
      documents['doc-2'] = { ...loadedDocument('Minutes of May'), updatedAt: '2026-10-05T00:00:00.000Z' }
      act(() => { for (const listener of listeners) listener() })
      await settle()
      expect(tabTitles()[1]).toBe('Minutes of May')
   })

   it('leaves the stored tab set alone, and writes it once the tabs change', async () => {
      await renderApp(fakeBinder({ 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes') }).backend)
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const tabSetWrites = () => setItem.mock.calls.filter(([key]) => key === BINDER_TABS_KEY).length
      await renameActiveTab('Annual report')
      await renameActiveTab('Annual report 2026')
      expect(tabSetWrites()).toBe(0)
      act(() => { closeButtons()[1].click() })
      await settle()
      expect(tabTitles()).toEqual(['Annual report 2026'])
      expect(tabSetWrites()).toBe(1)
      expect(storedSet()).toEqual({ documentIds: ['doc-1'], activeDocumentId: 'doc-1' })
   })
})
