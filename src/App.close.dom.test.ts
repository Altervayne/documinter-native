// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from './lib/filesystem/fakeDisk'
import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls, type SwitchFlush } from './contexts/NativeBinderContext'
import { mkSection } from './lib/document'
import { writeBinderRegistry } from './lib/native/binderRegistry'
import { parseRecoveryCopy, type RecoveryCopy } from './lib/recovery/recoveryCopy'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { TEST_BINDER, schemaOnDisk, schemaTestBackend } from './lib/schemaTestBackend'
import { serializeTin } from './lib/tinFile'
import { readBeforeInstall } from './lib/updater/beforeInstall'
import { editText } from './lib/typst/model/textEdits'
import { buildMemoirDocument } from './lib/typst/typingFixtures'
import type { TypstEditing } from './contexts/TypstEditingContext'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'

// Closing the window, and installing an update: what is not saved is saved first, and what has no file is kept as a
// recovery copy. A close that cannot save everything keeps the window open, says why, and goes through once the writer
// was told what would be lost.

type CloseHandler = (event: { preventDefault: () => void }) => Promise<void>

/** The window, the recovery copies on disk, and the Tin the picker hands over. */
const native = vi.hoisted(() => {
   (window as Window & { isTauri?: boolean }).isTauri = true
   return {
      closeHandlers: new Set<unknown>(),
      destroyed:     0,
      copies:        new Map<string, string>(),
      copyWrites:    [] as string[],
      refusesCopies: false,
      holdsDeletes:  Promise.resolve() as Promise<void>,
      isMinimized:   false,
      tinText:       '',
      editing:       null as unknown,
   }
})

vi.mock('@tauri-apps/api/window', () => ({
   getCurrentWindow: () => ({
      isMaximized: async () => false, onResized: async () => () => {}, minimize: () => {}, toggleMaximize: () => {}, close: () => {},
      isMinimized: async () => native.isMinimized, unminimize: async () => { native.isMinimized = false },
      onCloseRequested: async (handler: unknown) => { native.closeHandlers.add(handler); return () => { native.closeHandlers.delete(handler) } },
   }),
}))
vi.mock('@tauri-apps/api/core', () => ({
   invoke: async (command: string, args: { name: string; contents: string }) => {
      if (command === 'read_recovery_copies') return Array.from(native.copies, ([name, contents]) => ({ name, contents }))
      if (command === 'write_recovery_copy') {
         if (native.refusesCopies) throw new Error('disk full')
         native.copyWrites.push(args.name)
         native.copies.set(args.name, args.contents)
      }
      if (command === 'delete_recovery_copy') {
         await native.holdsDeletes
         native.copies.delete(args.name)
      }
      return undefined
   },
}))
vi.mock('@tauri-apps/api/path', () => ({ sep: () => '\\' }))
vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('./lib/platform/fileTransfer', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/platform/fileTransfer')>(),
   openBinaryFile: async () => ({ name: 'work.tin', bytes: new Uint8Array([1]) }),
}))
vi.mock('./lib/tinFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/tinFile')>(),
   gunzipToString: async () => native.tinText,
}))

vi.mock('./hooks/useTypstCompile', async importOriginal => {
   const actual = await importOriginal<typeof import('./hooks/useTypstCompile')>()
   const state = { progress: actual.createCompileProgressStore(), result: null, resultDocument: null, lastGoodResult: null, lastGoodDocument: null, recompile: () => {} }
   return { ...actual, useTypstCompile: () => state }
})
vi.mock('./contexts/TypstEditingContext', async importOriginal => {
   const actual = await importOriginal<typeof import('./contexts/TypstEditingContext')>()
   return { ...actual, TypstEditingProvider: ({ value, children }: { value: unknown; children?: unknown }) => {
      native.editing = value
      return createElement(actual.TypstEditingProvider, { value, children } as never)
   } }
})

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let switchFlush: SwitchFlush

function loadedDocument(title: string, updatedAt = '2026-10-01T00:00:00.000Z'): LoadedDocument {
   return { kind: 'documint', meta: { title, fields: [] }, sections: [mkSection('Intro')], docTheme: 'light', docAccent: '#2dcea8', updatedAt }
}

function typstDocument(title: string): LoadedDocument {
   const { meta, docTheme, docAccent, updatedAt } = loadedDocument(title)
   return { kind: 'typst', meta, docTheme, docAccent, updatedAt, typst: buildMemoirDocument(20) }
}

/** A Binder of two documents. `hold` keeps the saves and the imports waiting until it resolves. */
function fakeBinder(own: Record<string, LoadedDocument>) {
   const documents: Record<string, LoadedDocument> = { 'doc-1': loadedDocument('Report'), 'doc-2': loadedDocument('Minutes'), ...own }
   const schemas = schemaTestBackend()
   let count = 0
   const state = { hold: Promise.resolve(), refuses: false }
   const save = vi.fn(async (written: { meta: { title: string } }, _presentation: unknown, existingId?: string) => {
      count += 1
      const id = existingId ?? `new-${count}`
      const updatedAt = `2026-10-02T00:00:0${count}.000Z`
      await state.hold
      if (state.refuses) throw new Error('locked')
      documents[id] = loadedDocument(written.meta.title, updatedAt)
      return id
   })
   const importTin = vi.fn(async () => {
      await state.hold
      return { templates: 0, folders: 0, documents: 0, schemas: 0 }
   })
   const backend = {
      loadDocument:        async (id: string) => documents[id] ?? null,
      saveDocument:        save,
      listDocuments:       async () => [],
      listAllFolders:      async () => [],
      listTemplates:       async () => [],
      getDocumentRecord:   async (id: string) => ({ id, updatedAt: documents[id].updatedAt, meta: documents[id].meta }),
      getDocumentFolderId: async () => null,
      getFolder:           async () => null,
      getFolderChildren:   async () => [],
      getFolderAncestors:  async () => [],
      subscribePreviews:   () => () => {},
      subscribeSchemas:    () => () => {},
      importTin,
      ...schemas.backend,
   } as unknown as BinderBackend
   return {
      backend, save, state, importTin,
      titleIn: (id: string) => documents[id]?.meta.title,
      /** Another program writes the document. */
      rewrite: async (id: string, title: string) => {
         documents[id] = loadedDocument(title, '2026-11-01T00:00:00.000Z')
         act(() => schemas.notify())
         await settle()
      },
   }
}

function controls(): NativeBinderControls {
   return {
      activePath: TEST_BINDER, activeName: 'Test', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}), deleteBinder: vi.fn(async () => {}),
      registerSwitchFlush: (flush: SwitchFlush) => { switchFlush = flush; return () => {} },
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   } as unknown as NativeBinderControls
}

async function settle(milliseconds = 0): Promise<void> {
   for (let round = 0; round < 8; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, milliseconds)) })
}

async function launch(own: Record<string, LoadedDocument> = {}): Promise<ReturnType<typeof fakeBinder>> {
   const binder = fakeBinder(own)
   root = createRoot(container)
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: binder.backend, children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
   return binder
}

/** A launch on a new document, never saved, holding a title. */
async function launchOnDraft(title: string): Promise<ReturnType<typeof fakeBinder>> {
   localStorage.removeItem(BINDER_TABS_KEY)
   localStorage.setItem('documinter-launch-tabs', '"new"')
   const binder = await launch()
   await rename(title)
   localStorage.removeItem('documinter-launch-tabs')
   return binder
}

/** The close as the window API runs it: the window goes unless the handler keeps it. */
async function requestClose(): Promise<void> {
   for (const handler of [...native.closeHandlers] as CloseHandler[]) {
      let isKept = false
      await handler({ preventDefault: () => { isKept = true } })
      if (!isKept) native.destroyed += 1
   }
   if (native.closeHandlers.size === 0) native.destroyed += 1
}

/** Runs outside `act`, which holds every render back until its end: a close waits for some. */
async function unheld(run: () => Promise<unknown>): Promise<void> {
   globalThis.IS_REACT_ACT_ENVIRONMENT = false
   await run()
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   await settle()
}

const pressClose = (): Promise<void> => unheld(requestClose)

const shown = (): string => document.body.textContent ?? ''
const tabTitles = (): string[] => [...container.querySelectorAll('[aria-label="Close tab"]')].map(button => button.parentElement?.textContent ?? '')
const copies = (): RecoveryCopy[] => [...native.copies.values()].map(text => parseRecoveryCopy(text)!)

function write(input: HTMLInputElement, value: string): void {
   act(() => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

/** Types a title in the active tab, and leaves the field focused. */
function typeTitle(title: string): void {
   const activeTitle = [...container.querySelectorAll<HTMLElement>('[data-tab-key] span')].find(span => span.className.includes('font-semibold'))
   act(() => { activeTitle!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
   write(container.querySelector<HTMLInputElement>('input[aria-label="Document title"]')!, title)
}

async function rename(title: string): Promise<void> {
   typeTitle(title)
   act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
   await settle()
}

async function click(find: () => HTMLElement | null | undefined): Promise<void> {
   const element = find()
   if (element === null || element === undefined) throw new Error(`nothing to click for ${find.toString()}`)
   act(() => element.click())
   await settle()
}

const named = (name: string) => () => [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].find(button => button.textContent === name || button.getAttribute('aria-label') === name)

async function openSchemaWithField(): Promise<void> {
   await click(named('Main menu'))
   await click(() => document.querySelector<HTMLElement>('[data-rail-section="schemas"]'))
   await click(named('New schema'))
   write(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, 'Invoice')
   await click(named('Written'))
   await click(named('Add field'))
   write(document.querySelector<HTMLInputElement>('[data-active] input')!, 'number')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [TEST_BINDER]: { documentIds: ['doc-1', 'doc-2'], activeDocumentId: 'doc-1' } }))
   writeBinderRegistry({ activePath: TEST_BINDER, known: [] })
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   vi.spyOn(console, 'error').mockImplementation(() => {})
   disk.reset(TEST_BINDER)
   native.closeHandlers.clear()
   native.copies.clear()
   Object.assign(native, { destroyed: 0, copyWrites: [], refusesCopies: false, holdsDeletes: Promise.resolve(), isMinimized: false })
   container = document.createElement('div')
   document.body.appendChild(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

vi.setConfig({ testTimeout: 30_000 })

describe('closing the window', () => {
   it('goes at once when nothing is unsaved', async () => {
      const binder = await launch()
      expect(native.closeHandlers.size).toBe(1)
      const waits = vi.spyOn(globalThis, 'setTimeout')
      let isOver = false
      void requestClose().then(() => { isOver = true })
      for (let step = 0; step < 100 && !isOver; step += 1) await Promise.resolve()
      // Only the limit was set: no step waited for a timer.
      expect(waits.mock.calls.filter(([, delay]) => (delay ?? 0) < 1000)).toEqual([])
      expect(isOver).toBe(true)
      expect(native.destroyed).toBe(1)
      expect(binder.save).not.toHaveBeenCalled()
      expect(native.copyWrites).toEqual([])
   })

   it('saves what was just typed, still in its field', async () => {
      const binder = await launch()
      typeTitle('Annual report')
      await pressClose()
      expect(binder.titleIn('doc-1')).toBe('Annual report')
      expect(native.destroyed).toBe(1)
      expect(native.copies.size).toBe(0)
   })

   it('saves the letters typed on a Typst page before React has them', async () => {
      const binder = await launch({ 'doc-1': typstDocument('Report') })
      const editing = native.editing as TypstEditing
      const nodeId = editing.document.flow[0].id
      // No frame comes: the letter waits for the next paint.
      vi.stubGlobal('requestAnimationFrame', () => 0)
      act(() => { editing.commit('typing', edited => editText(edited, { nodeId, field: { kind: 'richText' }, splice: { offset: 0, deleteLength: 0, insert: 'Typed' } }), { defersRender: true }) })
      await pressClose()
      expect(native.destroyed).toBe(1)
      expect(JSON.stringify(binder.save.mock.calls.map(call => call[0]))).toContain('Typed')
   })

   it('saves the open schema and the document, in one go', async () => {
      const binder = await launch()
      binder.state.refuses = true
      await rename('Annual report')
      await openSchemaWithField()
      binder.state.refuses = false
      expect(native.closeHandlers.size).toBe(1)
      await pressClose()
      expect(schemaOnDisk('invoice').draft.map(field => field.key)).toEqual(['number'])
      expect(binder.titleIn('doc-1')).toBe('Annual report')
      expect(native.destroyed).toBe(1)
   })

   it('keeps a never-saved tab as a copy, which comes back at the next launch and is rewritten by the next close', async () => {
      await launchOnDraft('Draft')
      await pressClose()
      expect(native.destroyed).toBe(1)
      expect(copies()).toMatchObject([{ title: 'Draft', documentId: null, offeredAt: null, binderPath: TEST_BINDER }])

      act(() => root.unmount())
      const binder = await launch()
      expect(tabTitles()).toEqual(['Draft'])
      await rename('Second draft')
      await pressClose()
      expect(native.destroyed).toBe(2)
      expect(copies()).toMatchObject([{ title: 'Second draft', offeredAt: null }])
      expect(binder.save).not.toHaveBeenCalled()
   })

   it('stays open once when a save fails, then goes and keeps the document as a copy', async () => {
      const binder = await launch()
      await rename('Annual report')
      binder.state.refuses = true
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('Couldn\'t save "Annual report"')
      expect(shown()).toContain('Close it again to leave: unsaved documents are kept as recovery copies.')
      expect(native.copyWrites).toEqual([])

      await pressClose()
      expect(native.destroyed).toBe(1)
      expect(copies()).toMatchObject([{ title: 'Annual report', documentId: 'doc-1', lastSavedAt: '2026-10-01T00:00:00.000Z' }])
   })

   it('stays open once while "Changed on disk" is asked, and never writes over the other version', async () => {
      const binder = await launch()
      await rename('Mine')
      await binder.rewrite('doc-1', 'Theirs')
      expect(shown()).toContain('Changed on disk')
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('Changed on disk')
      await pressClose()
      expect(native.destroyed).toBe(1)
      expect(binder.titleIn('doc-1')).toBe('Theirs')
      expect(copies()).toMatchObject([{ title: 'Mine', documentId: 'doc-1' }])
   })

   it('goes the second time when the copies cannot be written either, and says so the first time', async () => {
      await launchOnDraft('Draft')
      native.refusesCopies = true
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('This could not be saved or kept as a recovery copy: "Draft".')
      await pressClose()
      expect(native.destroyed).toBe(1)
   })

   it('is held a second time, by name, when neither the file nor its copy can be written', async () => {
      const binder = await launch()
      await rename('Annual report')
      binder.state.refuses = true
      native.refusesCopies = true
      await pressClose()
      expect(shown()).not.toContain('This could not be saved or kept')
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('This could not be saved or kept as a recovery copy: "Annual report".')
      await pressClose()
      expect(native.destroyed).toBe(1)
   })

   it('is held a second time, by name, when the schema cannot be saved', async () => {
      const binder = await launch()
      await openSchemaWithField()
      vi.spyOn(binder.backend, 'createSchema').mockRejectedValue(new Error('locked'))
      vi.spyOn(binder.backend, 'updateSchema').mockRejectedValue(new Error('locked'))
      await pressClose()
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('This could not be saved or kept as a recovery copy: "Invoice".')
      await pressClose()
      expect(native.destroyed).toBe(1)
   })

   it('gives the focus back to the field when it is held', async () => {
      const binder = await launch()
      binder.state.refuses = true
      await rename('Annual report')
      const field = container.querySelector<HTMLElement>('[contenteditable="true"], [contenteditable=""]')!
      // jsdom does not say which elements are editable.
      Object.defineProperty(field, 'isContentEditable', { value: true })
      const blurred = vi.fn()
      field.addEventListener('blur', blurred)
      act(() => field.focus())
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(blurred).toHaveBeenCalled()
      expect(document.activeElement).toBe(field)
   })

   it('brings a minimized window back when it is held, and only then', async () => {
      const binder = await launch()
      await rename('Annual report')
      binder.state.refuses = true
      native.isMinimized = true
      await pressClose()
      expect(native.isMinimized).toBe(false)
      native.isMinimized = true
      await pressClose()
      expect(native.destroyed).toBe(1)
      expect(native.isMinimized).toBe(true)
   })

   it('waits until the copy of a draft now saved is deleted', async () => {
      await launchOnDraft('Draft')
      await pressClose()
      act(() => root.unmount())
      await launch()
      let land: () => void = () => {}
      native.holdsDeletes = new Promise(resolve => { land = resolve })
      act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })) })
      await settle()
      expect(native.copies.size).toBe(1)
      native.destroyed = 0
      await unheld(async () => {
         const closed = requestClose()
         await new Promise(resolve => setTimeout(resolve, 50))
         expect(native.destroyed).toBe(0)
         land()
         await closed
      })
      expect(native.destroyed).toBe(1)
      expect(native.copies.size).toBe(0)
   })

   it('writes once when it is asked for twice', async () => {
      const binder = await launch()
      await rename('Annual report')
      let land: () => void = () => {}
      binder.state.hold = new Promise(resolve => { land = resolve })
      await unheld(async () => {
         const both = Promise.all([requestClose(), requestClose()])
         setTimeout(() => land(), 50)
         await both
      })
      expect(binder.save).toHaveBeenCalledTimes(1)
      expect(native.destroyed).toBe(1)
   })

   it('waits for the first save of a new document instead of keeping a copy beside its file', async () => {
      const binder = await launchOnDraft('Draft')
      let land: () => void = () => {}
      binder.state.hold = new Promise(resolve => { land = resolve })
      act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })) })
      await settle()
      await unheld(async () => {
         const closed = requestClose()
         setTimeout(() => land(), 50)
         await closed
         expect(binder.titleIn('new-1')).toBe('Draft')
      })
      expect(native.destroyed).toBe(1)
      expect(native.copies.size).toBe(0)
   })
})

describe('closing the window while something else is under way', () => {
   it('shares the copies of a Binder switch, which an abandoned switch then leaves in place', async () => {
      await launchOnDraft('Draft')
      await unheld(async () => {
         const switching = switchFlush.prepare()
         const closing = requestClose()
         expect(await switching).toBe(true)
         switchFlush.abandon()
         await closing
      })
      expect(native.destroyed).toBe(1)
      expect(native.copyWrites).toHaveLength(1)
      expect(copies()).toMatchObject([{ title: 'Draft' }])
   })

   it('writes the copy of a draft again when it was edited after the switch kept it', async () => {
      await launchOnDraft('Draft')
      await unheld(async () => { expect(await switchFlush.prepare()).toBe(true) })
      await rename('Draft with more text')
      await pressClose()
      expect(native.destroyed).toBe(1)
      expect(copies()).toMatchObject([{ title: 'Draft with more text' }])
   })

   it('says why a switch is refused when the work keeps changing', async () => {
      const binder = await launch({ 'doc-1': typstDocument('Report') })
      const type = (): void => {
         const editing = native.editing as TypstEditing
         const nodeId = editing.document.flow[0].id
         editing.commit('typing', edited => editText(edited, { nodeId, field: { kind: 'richText' }, splice: { offset: 0, deleteLength: 0, insert: 'x' } }))
      }
      const save = binder.save.getMockImplementation()!
      binder.save.mockImplementation(async (...args) => { type(); return save(...args) })
      act(() => type())
      await settle()
      await unheld(async () => { expect(await switchFlush.prepare()).toBe(false) })
      expect(shown()).toContain('Your work was still changing while it was saved, so the Binder did not change.')
   })

   it('waits for a Tin import, and says it is still running before the window goes', async () => {
      const binder = await launchOnDraft('Draft')
      native.tinText = serializeTin({ documinterTin: true, schemaVersion: 3, exportedAt: '2026-10-01T00:00:00.000Z', templates: [], folders: [], schemas: [], documents: [] })
      let land: () => void = () => {}
      binder.state.hold = new Promise(resolve => { land = resolve })
      await click(named('Main menu'))
      await click(named('File'))
      await click(named('Open Tin...'))
      await click(() => [...document.querySelectorAll<HTMLElement>('button')].find(button => button.textContent?.startsWith('Merge into this binder')))
      expect(binder.importTin).toHaveBeenCalledTimes(1)

      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('Your work is still being saved, so the window stays open.')
      expect(native.copyWrites).toEqual([])
      await pressClose()
      expect(native.destroyed).toBe(0)
      expect(shown()).toContain('The Tin import is still running, so the window stays open.')
      native.copyWrites = []
      await unheld(async () => {
         const closed = requestClose()
         setTimeout(() => land(), 50)
         await closed
      })
      expect(native.destroyed).toBe(1)
      expect(native.copyWrites).toHaveLength(1)
   })
})

describe('installing an update', () => {
   it('saves what was just typed and keeps the never-saved tabs, whose copies go when the install does not start', async () => {
      const binder = await launch()
      typeTitle('Annual report')
      await unheld(async () => { expect(await readBeforeInstall()!.prepare()).toBeNull() })
      expect(binder.titleIn('doc-1')).toBe('Annual report')
      act(() => root.unmount())
      expect(readBeforeInstall()).toBeNull()

      await launchOnDraft('Draft')
      await unheld(async () => { expect(await readBeforeInstall()!.prepare()).toBeNull() })
      expect(copies()).toMatchObject([{ title: 'Draft', documentId: null }])
      act(() => readBeforeInstall()!.abandon())
      await settle()
      expect(native.copies.size).toBe(0)
   })

   it('is refused each time while something cannot be saved, by name', async () => {
      const binder = await launch()
      await rename('Mine')
      await binder.rewrite('doc-1', 'Theirs')
      expect(shown()).toContain('Changed on disk')
      for (let press = 0; press < 3; press += 1) {
         await unheld(async () => { expect(await readBeforeInstall()!.prepare()).toContain('because this could not be saved: "Mine".') })
      }
      expect(binder.titleIn('doc-1')).toBe('Theirs')
   })
})
