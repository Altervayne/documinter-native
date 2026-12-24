// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from './lib/filesystem/fakeDisk'
import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { mkSection } from './lib/document'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { TEST_BINDER, schemaFiles, schemaOnDisk, schemaTestBackend } from './lib/schemaTestBackend'
import type { BinderBackend } from './lib/binderBackend'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))

// The Schemas section inside the app: its undo and the document's stay apart, Esc walks out one step at a time, and
// a Binder switch saves the open schema first.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SAVED_REPORT = { kind: 'documint', meta: { title: 'Report', fields: [] }, sections: [mkSection('Intro')], docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-10-01T00:00:00.000Z' }

let container: HTMLDivElement
let root: Root
let prepareSwitch: () => Promise<boolean>

function fakeBinder(): BinderBackend {
   return {
      loadDocument:        async () => SAVED_REPORT,
      saveDocument:        vi.fn(async () => 'doc-1'),
      listDocuments:       async () => [],
      listAllFolders:      async () => [],
      listTemplates:       async () => [],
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
      deleteBinder: vi.fn(async () => {}),
      registerSwitchFlush: (flush: { prepare: () => Promise<boolean> }) => { prepareSwitch = flush.prepare; return () => {} },
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   } as unknown as NativeBinderControls
}

async function settle(): Promise<void> {
   for (let round = 0; round < 5; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function click(find: () => HTMLElement | null | undefined): Promise<void> {
   const element = find()
   if (element === null || element === undefined) throw new Error(`nothing to click for ${find.toString()}`)
   act(() => element.click())
   await settle()
}

const named = (name: string) => () => [...document.querySelectorAll<HTMLElement>('button')].find(button => button.textContent === name || button.getAttribute('aria-label') === name)
const tabTitle = (): string | undefined => document.querySelector('[aria-label="Close tab"]')?.parentElement?.textContent ?? undefined

function write(input: HTMLInputElement, value: string): void {
   act(() => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.setSelectionRange(value.length, value.length)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

async function press(key: string, options: KeyboardEventInit = {}): Promise<void> {
   act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })) })
   await settle()
}

async function renameTab(title: string): Promise<void> {
   const shown = [...container.querySelectorAll<HTMLElement>('[data-tab-key] span')].find(span => span.className.includes('font-semibold'))
   act(() => { shown?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
   write(container.querySelector<HTMLInputElement>('input[aria-label="Document title"]')!, title)
   await press('Enter')
}

async function openSchemaWithField(): Promise<void> {
   await click(named('Main menu'))
   await click(() => document.querySelector<HTMLElement>('[data-rail-section="schemas"]'))
   await click(named('New schema'))
   write(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, 'Invoice')
   await click(named('Written'))
   await click(named('Add field'))
   write(document.querySelector<HTMLInputElement>('[data-active] input')!, 'number')
}

beforeEach(async () => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [TEST_BINDER]: { documentIds: ['doc-1'], activeDocumentId: 'doc-1' } }))
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   disk.reset(TEST_BINDER)
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: fakeBinder(), children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

describe('the Schemas section in the app', () => {
   it('keeps its undo and the document\'s apart, and leaves by Esc one step at a time', async () => {
      await renameTab('Annual report')
      await openSchemaWithField()
      const line = (): string | null | undefined => document.querySelector('[data-line]')?.getAttribute('aria-label')
      await press('Escape')
      expect(line()).toBe('number')
      await press('z', { ctrlKey: true })
      expect(line()).toBeUndefined()
      await press('z', { ctrlKey: true })
      await press('y', { ctrlKey: true })
      expect(line()).toBe('number')

      await press('Escape')
      expect(document.querySelector('[data-schema-editor]')).toBeNull()
      expect(document.querySelector('[data-schema-card]')).not.toBeNull()
      expect(schemaOnDisk('invoice').draft.map(field => field.key)).toEqual(['number'])
      await press('Escape')
      expect(tabTitle()).toBe('Annual report')
      await press('z', { ctrlKey: true })
      expect(tabTitle()).toBe('Report')
      expect(schemaOnDisk('invoice').draft.map(field => field.key)).toEqual(['number'])
   })

   it('saves the open schema before the Binder is switched, and refuses the switch when it cannot', async () => {
      await openSchemaWithField()
      expect(await act(async () => prepareSwitch())).toBe(true)
      expect(schemaFiles()).toHaveLength(1)
      expect(schemaOnDisk('invoice').draft.map(field => field.key)).toEqual(['number'])

      write(document.querySelector<HTMLInputElement>('[data-active] input')!, 'reference')
      vi.spyOn(console, 'error').mockImplementation(() => {})
      disk.failOn = () => true
      expect(await act(async () => prepareSwitch())).toBe(false)
      disk.failOn = null
      expect(await act(async () => prepareSwitch())).toBe(true)
      expect(schemaOnDisk('invoice').draft.map(field => field.key)).toEqual(['reference'])
   })
})
