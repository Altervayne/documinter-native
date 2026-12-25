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
import { blankTypstDocument } from './lib/typst/model/blank'
import { sequentialIds } from './lib/typst/model/fixtures'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'

// Edits made while a save is being written: the tab is saved only up to what was written, so the edit is still there
// to save, to flush when the tab is left, and to ask about when it is closed. A new document saved several times gets
// one file, and a tab whose file another program changed is written only once the question about it is answered.

vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))
vi.mock('./hooks/useTypstCompile', async importOriginal => {
   const actual = await importOriginal<typeof import('./hooks/useTypstCompile')>()
   const state = { progress: actual.createCompileProgressStore(), result: null, resultDocument: null, lastGoodResult: null, lastGoodDocument: null, recompile: () => {} }
   return { ...actual, useTypstCompile: () => state }
})

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

type Kind = LoadedDocument['kind']

const BINDER = 'C:\\Binders\\Save'
const AUTOSAVE_WAIT_MS = 1700

let container: HTMLDivElement
let root: Root
let switchFlush: { prepare: () => Promise<boolean> } | null

function loadedDocument(kind: Kind, title: string, updatedAt = '2026-10-01T00:00:00.000Z'): LoadedDocument {
   const common = { meta: { title, fields: [] }, docTheme: 'light' as const, docAccent: '#2dcea8', updatedAt }
   if (kind === 'typst') return { ...common, kind, typst: blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') }) }
   return { ...common, kind, sections: [mkSection('Intro')] }
}

/** A Binder whose saves wait for `land`, in the order they were asked for. */
function heldBinder(kind: Kind) {
   const documents: Record<string, LoadedDocument> = { 'doc-1': loadedDocument(kind, 'Report'), 'doc-2': loadedDocument(kind, 'Minutes') }
   const files = new Map<string, { title: string; updatedAt: string }>()
   const waiting: (() => void)[] = []
   const listeners = new Set<() => void>()
   let isHeld = true
   let count = 0
   let refusals = 0
   const save = vi.fn((state: { meta: { title: string } }, _presentation: unknown, existingId?: string) => {
      count += 1
      const id = existingId ?? `new-${count}`
      const updatedAt = `2026-10-02T00:00:0${count}.000Z`
      return new Promise<string>((resolve, reject) => {
         if (refusals > 0) {
            refusals -= 1
            waiting.push(() => reject(new Error('locked')))
            return
         }
         const land = (): void => { files.set(id, { title: state.meta.title, updatedAt }); resolve(id) }
         if (isHeld) waiting.push(land)
         else land()
      })
   })
   const loadDocument = vi.fn(async (id: string): Promise<LoadedDocument | null> => documents[id] ?? null)
   const getDocumentRecord = vi.fn(async (id: string) => {
      const file = files.get(id)
      return { id, updatedAt: file?.updatedAt ?? documents[id].updatedAt, meta: { title: file?.title ?? documents[id].meta.title, fields: [] } }
   })
   const backend = {
      loadDocument,
      saveDocument:        save,
      listDocuments:       async () => [],
      listAllFolders:      async () => [],
      listTemplates:       async () => [],
      listSchemas:         async () => [],
      getDocumentRecord,
      getDocumentFolderId: async () => null,
      getFolder:           async () => null,
      getFolderChildren:   async () => [],
      getFolderAncestors:  async () => [],
      subscribe:           (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      subscribePreviews:   () => () => {},
      subscribeSchemas:    () => () => {},
   } as unknown as BinderBackend
   return {
      backend, save, loadDocument, getDocumentRecord, documents,
      /** The next saves asked for fail when they land. */
      refuse:  (times: number) => { refusals = times },
      /** Another program writes the document. */
      rewrite: (id: string, title: string) => { files.delete(id); documents[id] = loadedDocument(kind, title, '2026-11-01T00:00:00.000Z') },
      titleIn: (id: string) => files.get(id)?.title,
      tell:    () => act(() => { for (const listener of listeners) listener() }),
      landNow: () => waiting.shift()?.(),
      land:    async () => { act(() => waiting.shift()?.()); await settle() },
      landAll: async () => { isHeld = false; act(() => { for (const land of waiting.splice(0)) land() }); await settle() },
   }
}

function controls(): NativeBinderControls {
   return {
      activePath: BINDER, activeName: 'Save', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}),
      registerSwitchFlush: (flush: { prepare: () => Promise<boolean> }) => { switchFlush = flush; return () => {} },
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   } as unknown as NativeBinderControls
}

async function settle(milliseconds = 0): Promise<void> {
   for (let round = 0; round < 6; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, milliseconds)) })
}

const autosaveFires = (): Promise<void> => settle(AUTOSAVE_WAIT_MS / 6)

async function start(kind: Kind) {
   const binder = heldBinder(kind)
   const nativeControls = controls()
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: binder.backend, children:
         createElement(NativeBinderProvider, { value: nativeControls, children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
   return binder
}

const closeButtons = () => [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Close tab"]')]
const tabTitles = () => closeButtons().map(button => button.parentElement?.textContent ?? '')
/** The word on the shown tab. */
const showsUnsaved = () => container.textContent?.includes('Unsaved changes') === true

async function showTab(index: number): Promise<void> {
   act(() => { container.querySelectorAll<HTMLElement>('[data-tab-key]')[index].click() })
   await settle()
}

function sendSave(): void {
   document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
}

async function pressSave(): Promise<void> {
   act(sendSave)
   await settle()
}

const isAsked = () => document.body.textContent?.includes('Changed on disk') === true

async function answer(name: string): Promise<void> {
   act(() => { [...document.querySelectorAll('button')].find(button => button.textContent === name)!.click() })
   await settle()
}

/** A launch on a new document, never saved. */
async function startNew() {
   localStorage.removeItem(BINDER_TABS_KEY)
   localStorage.setItem('documinter-launch-tabs', '"new"')
   const binder = await start('documint')
   await rename('First')
   return binder
}

/** Renames the active tab in the title bar: an edit through the one commit path. */
async function rename(title: string): Promise<void> {
   const activeTitle = [...container.querySelectorAll<HTMLElement>('[data-tab-key] span')].find(span => span.className.includes('font-semibold'))
   act(() => { activeTitle!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
   const input = container.querySelector<HTMLInputElement>('input[aria-label="Document title"]')!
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
   switchFlush = null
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

vi.setConfig({ testTimeout: 30_000 })

describe.each<Kind>(['documint', 'typst'])('an edit made while a %s tab is saved', kind => {
   it('stays unsaved when the save lands, and is autosaved', async () => {
      const binder = await start(kind)
      await rename('First')
      await autosaveFires()
      expect(binder.save).toHaveBeenCalledTimes(1)
      await rename('Second')
      await binder.land()
      expect(binder.titleIn('doc-1')).toBe('First')
      expect(showsUnsaved()).toBe(true)
      await autosaveFires()
      await binder.landAll()
      expect(binder.titleIn('doc-1')).toBe('Second')
      expect(showsUnsaved()).toBe(false)
   })

   it('is written when the tab is left, and asked about when it is closed', async () => {
      const binder = await start(kind)
      await rename('First')
      await pressSave()
      await rename('Second')
      await binder.land()
      act(() => closeButtons()[0].click())
      await settle()
      expect(tabTitles()).toHaveLength(2)
      expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).not.toBeNull()
      act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      await showTab(1)
      await binder.landAll()
      expect(binder.titleIn('doc-1')).toBe('Second')
   })
})

describe('a tab left or saved again during a save', () => {
   it('is written again when it was edited during the write that lets it go', async () => {
      const binder = await start('documint')
      await rename('First')
      await showTab(1)
      expect(binder.save).toHaveBeenCalledTimes(1)
      await rename('Second')
      await binder.landAll()
      expect(binder.titleIn('doc-1')).toBe('Second')
      await showTab(0)
      expect(showsUnsaved()).toBe(false)
   })

   it('is written before the Binder is left, also when it is not the one shown', async () => {
      const binder = await start('documint')
      await rename('First')
      binder.save.mockRejectedValueOnce(new Error('locked'))
      await showTab(1)
      await binder.landAll()
      expect(binder.titleIn('doc-1')).toBeUndefined()
      let isReady = false
      await act(async () => { isReady = await switchFlush!.prepare() })
      expect(isReady).toBe(true)
      expect(binder.titleIn('doc-1')).toBe('First')
   })

   it('saves what was typed during the first save of a new document, in the same file', async () => {
      localStorage.removeItem(BINDER_TABS_KEY)
      localStorage.setItem('documinter-launch-tabs', '"new"')
      const binder = await start('documint')
      await rename('First')
      await pressSave()
      expect(binder.save).toHaveBeenCalledTimes(1)
      await rename('Second')
      await binder.land()
      expect(showsUnsaved()).toBe(true)
      await autosaveFires()
      await binder.landAll()
      expect(binder.titleIn('new-1')).toBe('Second')
      expect(binder.save.mock.calls.map(call => call[2])).toEqual([undefined, 'new-1'])
   })

   it('makes one file when a new document is saved twice before the first save lands', async () => {
      localStorage.removeItem(BINDER_TABS_KEY)
      localStorage.setItem('documinter-launch-tabs', '"new"')
      const binder = await start('documint')
      await rename('First')
      await pressSave()
      await rename('Second')
      await pressSave()
      await binder.landAll()
      expect(binder.save.mock.calls.map(call => call[2])).toEqual([undefined, 'new-1'])
      expect(binder.titleIn('new-1')).toBe('Second')
      expect(showsUnsaved()).toBe(false)
      await autosaveFires()
      expect(binder.save).toHaveBeenCalledTimes(2)
   })

   it('keeps an edit made while the version on disk is read, and asks', async () => {
      const binder = await start('documint')
      let finish: (document: LoadedDocument) => void = () => {}
      binder.documents['doc-1'] = loadedDocument('documint', 'Report', '2026-11-01T00:00:00.000Z')
      binder.loadDocument.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      binder.tell()
      await settle()
      await rename('Mine')
      act(() => finish(loadedDocument('documint', 'Theirs', '2026-11-01T00:00:00.000Z')))
      await settle()
      expect(tabTitles()[0]).toBe('Mine')
      expect(document.body.textContent).toContain('Changed on disk')
   })
})

describe('a new document saved several times', () => {
   it('keeps to its file when a save is asked for as the first one lands', async () => {
      const binder = await startNew()
      await pressSave()
      const { calls } = binder.save.mock
      // Asked for at each step between the write and the render that gives the tab its file.
      await act(async () => {
         binder.landNow()
         for (let step = 0; step < 40; step += 1) {
            sendSave()
            await Promise.resolve()
         }
      })
      await binder.landAll()
      expect(calls.length).toBeGreaterThan(1)
      expect(calls.filter(call => call[2] === undefined)).toHaveLength(1)
   })

   it('makes one file when the first write is refused and two more saves wait', async () => {
      const binder = await startNew()
      binder.refuse(1)
      await pressSave()
      await pressSave()
      await pressSave()
      expect(binder.save).toHaveBeenCalledTimes(1)
      await binder.landAll()
      expect(binder.save.mock.calls.map(call => call[2])).toEqual([undefined, undefined, 'new-2'])
      expect(showsUnsaved()).toBe(false)
   })
})

describe.each<Kind>(['documint', 'typst'])('a %s tab whose file another program changed', kind => {
   async function askedAbout() {
      const binder = await start(kind)
      await binder.landAll()
      await rename('Mine')
      binder.rewrite('doc-1', 'Theirs')
      binder.tell()
      await settle()
      expect(isAsked()).toBe(true)
      return binder
   }

   it('is not written until the question is answered', async () => {
      const binder = await askedAbout()
      await autosaveFires()
      await pressSave()
      let isReady = true
      await act(async () => { isReady = await switchFlush!.prepare() })
      await showTab(1)
      expect(isReady).toBe(false)
      expect(isAsked()).toBe(true)
      await showTab(0)
      await autosaveFires()
      expect(binder.save).not.toHaveBeenCalled()
      expect(showsUnsaved()).toBe(true)
   })

   it('is written at once when it is kept', async () => {
      const binder = await askedAbout()
      await answer('Keep my version')
      expect(binder.titleIn('doc-1')).toBe('Mine')
      expect(isAsked()).toBe(false)
      expect(showsUnsaved()).toBe(false)
   })

   it('takes the other version when that one is loaded', async () => {
      const binder = await askedAbout()
      await autosaveFires()
      await answer('Load disk version')
      expect(tabTitles()[0]).toBe('Theirs')
      await autosaveFires()
      expect(binder.save).not.toHaveBeenCalled()
      expect(isAsked()).toBe(false)
   })

   it.each(['autosave', 'Ctrl+S', 'tab left', 'Binder left'])('is not written while the change is looked at (%s)', async way => {
      const binder = await start(kind)
      await binder.landAll()
      await rename('Mine')
      binder.rewrite('doc-1', 'Theirs')
      let look: () => void = () => {}
      const looked = new Promise<void>(resolve => { look = resolve })
      const read = binder.getDocumentRecord.getMockImplementation()!
      binder.getDocumentRecord.mockImplementation(async id => { await looked; return read(id) })
      binder.tell()
      let left: Promise<boolean> | null = null
      if (way === 'autosave') await autosaveFires()
      else if (way === 'Ctrl+S') await pressSave()
      else if (way === 'tab left') await showTab(1)
      else act(() => { left = switchFlush!.prepare() })
      await settle()
      expect(isAsked()).toBe(false)
      look()
      await settle()
      expect(binder.save).not.toHaveBeenCalled()
      expect(isAsked()).toBe(true)
      if (left !== null) expect(await left).toBe(false)
   })
})

describe('a Binder left', () => {
   it('goes on when a tab it waits for is closed meanwhile', async () => {
      const binder = await start('documint')
      binder.refuse(1)
      await rename('First')
      act(() => { container.querySelectorAll<HTMLElement>('[data-tab-key]')[1].click() })
      await binder.land()
      await rename('Second')
      let left: Promise<boolean> | null = null
      act(() => { left = switchFlush!.prepare() })
      await settle()
      act(() => closeButtons()[1].click())
      await settle()
      await answer('Proceed anyway')
      expect(tabTitles()).toHaveLength(1)
      await binder.landAll()
      expect(await left).toBe(true)
      expect(binder.titleIn('doc-1')).toBe('First')
   })
})
