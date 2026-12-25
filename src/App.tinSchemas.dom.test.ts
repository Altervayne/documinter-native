// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from './lib/filesystem/fakeDisk'
import { isAvailable, resetDatabases } from './lib/filesystem/fakeDatabase'
import { serializeSchemaFile } from './lib/filesystem/schemaFile'
import { TIMESTAMP, documentFile, followingDocument, invoiceSchema } from './lib/filesystem/schemaTestSupport'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { getErrorSnapshot } from './lib/errors'
import { TEST_BINDER, schemaOnDisk } from './lib/schemaTestBackend'
import { serializeTin, type TinFile } from './lib/tinFile'
import { serializeTypstDocument } from './lib/typst/model/serialize'
import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { createFilesystemBackend } from './lib/filesystem/filesystemBackend'

import type { BinderBackend } from './lib/binderBackend'
import type { SchemaRecord } from './lib/schemaRecord'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./lib/filesystem/fakeDisk')).fakeFileSystem, watch: async () => () => {} }))
vi.mock('@tauri-apps/plugin-sql', async () => ({ default: (await import('./lib/filesystem/fakeDatabase')).default }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => {} }))
const picked = vi.hoisted(() => ({ text: '' }))
vi.mock('./lib/platform/fileTransfer', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/platform/fileTransfer')>(),
   openBinaryFile: async () => ({ name: 'work.tin', bytes: new Uint8Array([1]) }),
}))
vi.mock('./lib/tinFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/tinFile')>(),
   gunzipToString: async () => picked.text,
}))

// The second step of a merge inside the app: when it comes, what Cancel and each choice do, and the open editor.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let backend: BinderBackend

const here = invoiceSchema({ version: 3, revision: 'ours' })

function tinWith(...schemas: SchemaRecord[]): TinFile {
   return { documinterTin: true, schemaVersion: 3, exportedAt: TIMESTAMP, templates: [], folders: [], schemas, documents: [{
      id: 'bill', kind: 'typst', meta: { title: 'Bill', fields: [] }, folderId: '0', sortOrder: 0, createdAt: TIMESTAMP, updatedAt: TIMESTAMP,
      docTheme: 'light', docAccent: '#2dcea8', typst: serializeTypstDocument(followingDocument(schemas[0], schemas[0].version, schemas[0].revision!)),
   }] }
}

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

const buttons = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')]

async function click(name: string): Promise<void> {
   const button = buttons().find(candidate => candidate.textContent === name || candidate.getAttribute('aria-label') === name)
   if (button === undefined) throw new Error(`no ${name} among ${buttons().map(candidate => candidate.textContent).join(' | ')}`)
   act(() => button.click())
   await settle()
}

const dialogText = (): string => document.querySelector('[role="dialog"]')?.textContent ?? ''
const isQuestionShown = (): boolean => document.querySelector('[data-tin-schema]') !== null
/** The merge writes its last document some steps after the click. */
const importDone = (): Promise<void> => act(async () => { await vi.waitFor(() => { if (!document.body.textContent?.includes('Imported ')) throw new Error(`not imported: ${getErrorSnapshot().session.map(entry => entry.message).join()}`) }, 5000) })
const documentFiles = (): string[] => disk.under(TEST_BINDER).filter(path => path.endsWith('.mint'))

async function openTin(tin: TinFile): Promise<void> {
   picked.text = serializeTin(tin)
   await click('File')
   await click('Open Tin...')
   expect(dialogText()).toContain('Merge into this binder')
}

async function chooseMerge(): Promise<void> {
   const merge = buttons().find(button => button.textContent?.startsWith('Merge into this binder'))
   act(() => merge?.click())
   await settle()
}

async function openEditor(): Promise<void> {
   await click('Main menu')
   act(() => document.querySelector<HTMLElement>('[data-rail-section="schemas"]')?.click())
   await settle()
   await click('Open Invoice')
   await click('Written')
}

async function renderApp(): Promise<void> {
   root = createRoot(container)
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend, children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
   })
   await settle()
}

const describeWithIndex = isAvailable ? describe : describe.skip

beforeEach(async () => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   disk.reset(TEST_BINDER)
   resetDatabases()
   disk.directories.add(`${TEST_BINDER}/.schemas`)
   disk.files.set(`${TEST_BINDER}/.schemas/invoice.mintschema`, serializeSchemaFile(here))
   disk.files.set(`${TEST_BINDER}/Mine.mint`, documentFile('mine', 'Mine', followingDocument(here, 3, 'ours')))
   if (!isAvailable) return
   backend = await createFilesystemBackend(TEST_BINDER)
   container = document.createElement('div')
   document.body.appendChild(container)
   await renderApp()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

describeWithIndex('merging a Tin with schemas', () => {
   const theirs = invoiceSchema({ version: 2, revision: 'theirs', published: here.published.slice(1), draft: here.published.slice(1) })

   it('asks nothing when the schema is here at the same revision', async () => {
      await openTin(tinWith(here))
      await chooseMerge()
      expect(isQuestionShown()).toBe(false)
      await importDone()
      expect(documentFiles()).toHaveLength(2)
   })

   it('asks with the one here chosen, and Cancel goes back with nothing written', async () => {
      await openTin(tinWith(theirs))
      const before = new Map(disk.files)
      await chooseMerge()
      expect(isQuestionShown()).toBe(true)
      expect(dialogText()).toContain('The schema in this Tin is already here, at another version.')
      expect(document.querySelector('[role="dialog"] [aria-checked="true"]')?.textContent).toBe('Keep the one here')

      await click('Cancel')
      expect(isQuestionShown()).toBe(false)
      expect(dialogText()).toContain('Replace the whole binder')
      expect(new Map(disk.files)).toEqual(before)

      await chooseMerge()
      await click('Import')
      await importDone()
      expect(schemaOnDisk('invoice')).toEqual(here)
      expect(documentFiles()).toHaveLength(2)
   })

   it('takes the one in the Tin, saying what changes, and the open editor shows it', async () => {
      await openEditor()
      await openTin(tinWith(theirs))
      await chooseMerge()
      await click('Take the one in the Tin')
      expect(dialogText()).toContain('1 document here will be behind.')
      expect(document.querySelectorAll('[data-tin-changes] [data-change-row]').length).toBeGreaterThan(0)

      await click('Import')
      await importDone()
      expect(schemaOnDisk('invoice')).toMatchObject({ version: 4, revision: 'theirs' })
      expect(schemaOnDisk('invoice').draft).toEqual(schemaOnDisk('invoice').published)
      expect(document.querySelector('[data-schema-editor]')?.textContent).toContain('Version 4, saved today')
   })

   it('counts an edit still in the open editor: the Tin\'s cannot be taken, and the reason is said', async () => {
      await openEditor()
      const line = document.querySelector<HTMLElement>('[data-line]')
      act(() => line?.click())
      await settle()
      const input = document.querySelector<HTMLInputElement>('[data-active] input')!
      act(() => {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'renamed')
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await openTin(tinWith(theirs))
      await chooseMerge()
      const take = buttons().find(button => button.textContent === 'Take the one in the Tin')
      expect(take?.getAttribute('aria-disabled')).toBe('true')
      expect(document.querySelector('[data-tin-drafted]')?.textContent).toContain('Invoice has changes here')
      await click('Take the one in the Tin')
      await click('Import')
      await importDone()
      expect(schemaOnDisk('invoice')).toMatchObject({ version: 3, revision: 'ours' })
      expect(schemaOnDisk('invoice').draft[0].key).toBe('renamed')
   })

   it('says at once on the document shown that its schema has a newer version', async () => {
      act(() => root.unmount())
      localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [TEST_BINDER]: { documentIds: ['mine'], activeDocumentId: 'mine' } }))
      localStorage.setItem('documinter-dock-layout', JSON.stringify({
         activeLayout: { left: { width: 300, groups: [{ id: 'group-data', panels: ['data'], activePanel: 'data', flex: 1 }] }, right: { width: 300, groups: [] } },
         closedPanels: {}, floatingPanels: {},
      }))
      await renderApp()
      const line = (): string | null | undefined => document.querySelector('[data-schema-line]')?.textContent
      expect(line()).toBe('Invoiceversion 3Up to date')
      await click('Main menu')
      await openTin(tinWith(theirs))
      await chooseMerge()
      await click('Take the one in the Tin')
      await click('Import')
      await importDone()
      act(() => buttons().find(button => button.textContent?.startsWith('Back to documents'))?.click())
      await settle()
      expect(line()).toContain('Invoice has a newer version.')
   })
})
