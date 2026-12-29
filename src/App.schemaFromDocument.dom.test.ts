// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from './lib/filesystem/fakeDisk'
import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { TEST_BINDER, schemaFiles, schemaOnDisk, schemaTestBackend } from './lib/schemaTestBackend'
import { blankTypstDocument } from './lib/typst/model/blank'
import { sequentialIds } from './lib/typst/model/fixtures'
import { withPress } from './lib/typst/model/pressLayer'
import type { BinderBackend } from './lib/binderBackend'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))
// No compiler under jsdom: the page shows nothing, which the Data panel does not read.
vi.mock('./hooks/useTypstCompile', async importOriginal => {
   const actual = await importOriginal<typeof import('./hooks/useTypstCompile')>()
   const state = { progress: actual.createCompileProgressStore(), result: null, resultDocument: null, lastGoodResult: null, lastGoodDocument: null, recompile: () => {} }
   return { ...actual, useTypstCompile: () => state }
})

// A document's fields saved as a schema from the Data panel, and its own change saved back as the next version.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function invoice() {
   const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
   const fields = [{ key: 'number', type: 'string' as const }, { key: 'client', type: 'string' as const }]
   const typst = withPress(blank, { fields, samples: [{ id: 's1', name: 'Lumen', json: '{"number": "18", "client": "Lumen"}' }], activeSample: 's1' })
   return { kind: 'typst', meta: { title: 'Invoice 2026-018', fields: [] }, typst, docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-12-01T00:00:00.000Z' }
}

function fakeBinder(): BinderBackend {
   return {
      loadDocument:        async () => invoice(),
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

const named = (name: string) => () => [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].find(button => button.textContent === name || button.getAttribute('aria-label') === name)
const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"][aria-label="Save fields as a schema"]')
const line = (): string | null => document.querySelector('[data-schema-line]')?.textContent ?? null
const fieldRows = (): string[] => [...document.querySelectorAll('[data-field-row]')].map(row => row.getAttribute('data-field-row')!)

async function press(key: string, options: KeyboardEventInit = {}): Promise<void> {
   act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })) })
   await settle()
}

const backToDocument = () => [...document.querySelectorAll<HTMLElement>('button')].find(button => button.textContent?.startsWith('Back to documents'))

function write(input: HTMLInputElement, value: string): void {
   act(() => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.setSelectionRange(value.length, value.length)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

async function openSaveDialog(): Promise<void> {
   await click(() => document.querySelector<HTMLElement>('[data-fields-menu]'))
   await click(named('Save fields as a schema...'))
}

beforeEach(async () => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [TEST_BINDER]: { documentIds: ['doc-1'], activeDocumentId: 'doc-1' } }))
   localStorage.setItem('documinter-dock-panels', JSON.stringify({
      activeLayout: { left: { width: 300, groups: [{ id: 'group-data', panels: ['data'], activePanel: 'data', flex: 1 }] }, right: { width: 300, groups: [] } },
      closedPanels: {}, floatingPanels: {},
   }))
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

// The whole app, clicked through: over the default limit on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

describe('saving a document\'s fields as a schema', () => {
   it('makes the schema, follows it in one undo step, and saves the document\'s change as version 2', async () => {
      await openSaveDialog()
      expect(dialog()?.querySelector('input')?.value).toBe('Invoice')
      expect(dialog()?.textContent).toContain('2 fields. This document will follow the schema.')
      expect(dialog()?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('false')
      await click(named('Save'))
      expect(dialog()).toBeNull()
      expect(schemaOnDisk('invoice')).toMatchObject({ version: 1, samples: [] })
      expect(line()).toBe('Invoiceversion 1Up to date')
      expect(document.body.textContent).toContain('Schema "Invoice" saved, version 1. Undo takes back the link, not the schema.')

      await press('z', { ctrlKey: true })
      expect(line()).toBeNull()
      expect(schemaFiles()).toHaveLength(1)
      await press('y', { ctrlKey: true })
      expect(line()).toBe('Invoiceversion 1Up to date')

      // The schema is left open in the editor, which must take the new version and raise no conflict.
      await click(() => document.querySelector<HTMLElement>('[data-schema-line]'))
      expect(document.querySelector('[data-schema-editor]')).not.toBeNull()
      await click(backToDocument)
      await click(named('Add field'))
      await openSaveDialog()
      expect(dialog()?.textContent).toContain('This document follows Invoice. Saving makes version 2 of it')
      await click(named('Save as version 2'))
      expect(schemaOnDisk('invoice').published.map(field => field.key)).toEqual(['number', 'client', 'field'])
      expect(line()).toBe('Invoiceversion 2Up to date')
      expect(fieldRows()).toEqual(['number', 'client', 'field'])

      await click(() => document.querySelector<HTMLElement>('[data-schema-line]'))
      await click(named('Written'))
      expect(document.querySelectorAll('[data-line]')).toHaveLength(3)
      expect(document.body.textContent).not.toContain('was changed on disk')
   })

   it('stops while the schema has unsaved changes, and offers to open it', async () => {
      await openSaveDialog()
      await click(named('Save'))
      await click(() => document.querySelector<HTMLElement>('[data-schema-line]'))
      await click(named('Written'))
      await click(named('Add field'))
      write(document.querySelector<HTMLInputElement>('[data-active] input')!, 'due')
      await click(backToDocument)
      await openSaveDialog()
      expect(dialog()?.querySelector('[data-save-case]')?.getAttribute('data-save-case')).toBe('drafted')
      expect(named('Save as version 2')()).toHaveProperty('disabled', true)
      expect(schemaOnDisk('invoice').draft).toHaveLength(3)
      await click(named('Open Invoice'))
      expect(document.querySelector('[data-schema-editor]')).not.toBeNull()
   })
})
