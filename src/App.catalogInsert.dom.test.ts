// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode, act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'

// A click on a card of the Documint Blocks panel through the real app, under StrictMode: the text typed before the
// click is committed once and stays when Undo takes the insert away, the insert is one undo step of its own, and a
// click lands on the tab in front. A card dragged onto the canvas is one undo step too.

vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const BINDER = 'C:\\Binders\\Catalog'

let container: HTMLDivElement
let root: Root

function loadedDocument(title: string, prefix: string): LoadedDocument {
   return {
      kind: 'documint', meta: { title, fields: [] },
      sections: [{
         id: `${prefix}-section`, title: 'Intro', collapsed: false, blocks: [
            { id: `${prefix}-para`, type: 'p', richText: [{ text: 'First paragraph' }] },
            { id: `${prefix}-last`, type: 'p', richText: [{ text: 'Last paragraph' }] },
         ],
      }],
      docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-10-01T00:00:00.000Z',
   }
}

function fakeBinder(documents: Record<string, LoadedDocument>): BinderBackend {
   return {
      loadDocument:        async (id: string) => documents[id] ?? null,
      saveDocument:        vi.fn(async (_state: unknown, _presentation: unknown, existingId?: string) => existingId ?? 'saved-id'),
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
      subscribePreviews:   () => () => {},
   } as unknown as BinderBackend
}

function controls(): NativeBinderControls {
   return {
      activePath: BINDER, activeName: 'Catalog', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   }
}

async function settle(): Promise<void> {
   for (let round = 0; round < 5; round++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function renderApp(): Promise<void> {
   const backend = fakeBinder({ 'doc-1': loadedDocument('Report', 'one'), 'doc-2': loadedDocument('Minutes', 'two') })
   await act(async () => {
      root.render(createElement(StrictMode, null,
         createElement(BinderBackendProvider, { backend, children:
            createElement(NativeBinderProvider, { value: controls(), children:
               createElement(ToastProvider, { children: createElement(App) }) }) })))
   })
   await settle()
}

// ###########
// # HELPERS #
// ###########

const canvas  = () => container.querySelector<HTMLElement>('[data-scroll-memory="documint-page"]')!
const blockIds = () => Array.from(canvas().querySelectorAll('[data-block-id]')).map(element => element.getAttribute('data-block-id'))
const fieldOf = (blockId: string) => canvas().querySelector<HTMLElement>(`[data-block-id="${blockId}"] [contenteditable="true"]`)!
const textOf  = (blockId: string) => canvas().querySelector(`[data-block-id="${blockId}"]`)?.textContent ?? ''
const selected = () => Array.from(canvas().querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))

async function clickCard(name: string): Promise<void> {
   const card = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-catalog] .grid > button'))
      .find(button => button.querySelector('span.font-semibold')?.textContent === name)
   if (card === undefined) throw new Error(`no ${name} card`)
   act(() => { card.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })) })
   act(() => { card.click() })
   await settle()
}

async function undo(): Promise<void> {
   const target = document.activeElement ?? document.body
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })) })
   await settle()
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [BINDER]: { documentIds: ['doc-1', 'doc-2'], activeDocumentId: 'doc-1' } }))
   localStorage.setItem('documinter-dock-layout', JSON.stringify({
      activeLayout: { left: { width: 300, groups: [{ id: 'catalog-group', panels: ['blocks'], activePanel: 'blocks', flex: 1 }] }, right: null },
      closedPanels: {}, floatingPanels: {},
   }))
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   Element.prototype.scrollIntoView = vi.fn()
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

describe('a catalog card clicked in the app', () => {
   it('commits the typed text first, inserts one block and leaves the text when Undo takes the block', async () => {
      await renderApp()
      const field = fieldOf('one-para')
      act(() => { field.focus() })
      act(() => { field.textContent = 'Typed before the click' })
      await clickCard('Quote')

      const inserted = blockIds().filter(id => id !== 'one-para' && id !== 'one-last')
      expect(inserted).toHaveLength(1)
      expect(blockIds()).toEqual(['one-para', inserted[0], 'one-last'])
      expect(selected()).toEqual([inserted[0]])
      expect(textOf('one-para')).toBe('Typed before the click')

      await undo()
      expect(blockIds()).toEqual(['one-para', 'one-last'])
      expect(textOf('one-para')).toBe('Typed before the click')

      await undo()
      expect(textOf('one-para')).toBe('First paragraph')
   })

   it('records two clicks as two undo steps', async () => {
      await renderApp()
      await clickCard('Paragraph')
      await clickCard('Divider')
      expect(blockIds()).toHaveLength(4)
      await undo()
      expect(blockIds()).toHaveLength(3)
      await undo()
      expect(blockIds()).toEqual(['one-para', 'one-last'])
   })

   it('inserts on the tab in front, not on the tab the selection was made on', async () => {
      await renderApp()
      act(() => { canvas().querySelector<HTMLElement>('[data-block-id="one-para"] [data-block-grip]')!.click() })
      expect(selected()).toEqual(['one-para'])
      const tabs = Array.from(container.querySelectorAll<HTMLElement>('[data-tab-key]'))
      act(() => { tabs.find(tab => tab.textContent?.includes('Minutes'))!.click() })
      await settle()
      expect(blockIds()).toEqual(['two-para', 'two-last'])

      await clickCard('Paragraph')
      expect(blockIds()).toHaveLength(3)
      expect(blockIds().slice(0, 2)).toEqual(['two-para', 'two-last'])

      act(() => { tabs.find(tab => tab.textContent?.includes('Report'))!.click() })
      await settle()
      expect(blockIds()).toEqual(['one-para', 'one-last'])
   })
})

describe('a catalog card dragged in the app', () => {
   // The canvas as drawn: [left, top, right, bottom] per marker.
   const BOXES: Record<string, [number, number, number, number]> = {
      'one-section':     [100, 60, 700, 400],
      'one-para':        [100, 100, 700, 140],
      'one-last':        [100, 160, 700, 200],
      'end:one-section': [100, 240, 700, 280],
   }
   const realRect = Element.prototype.getBoundingClientRect

   beforeEach(() => {
      Element.prototype.getBoundingClientRect = function (this: Element) {
         const key = this.getAttribute('data-scroll-memory') === 'documint-page' ? 'host'
            : this.getAttribute('data-drop-end') ?? this.getAttribute('data-block-id') ?? this.getAttribute('data-section-id')
         const box = key === 'host' ? [0, 0, 800, 1000] : key === null ? undefined : BOXES[key]
         if (box === undefined) return realRect.call(this)
         const [left, top, right, bottom] = box
         return { left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) } as DOMRect
      }
   })

   afterEach(() => {
      Element.prototype.getBoundingClientRect = realRect
   })

   it('commits the typed text first and inserts at the drop as one undo step', async () => {
      await renderApp()
      const field = fieldOf('one-para')
      act(() => { field.focus() })
      act(() => { field.textContent = 'Typed before the drag' })
      const card = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-catalog] .grid > button'))
         .find(button => button.querySelector('span.font-semibold')?.textContent === 'Quote')!
      act(() => { card.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 900, clientY: 50 })) })
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 860, clientY: 50 })) })
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 165 })) })
      act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: 300, clientY: 165 })) })
      await settle()

      const inserted = blockIds().filter(id => id !== 'one-para' && id !== 'one-last')
      expect(inserted).toHaveLength(1)
      expect(blockIds()).toEqual(['one-para', inserted[0], 'one-last'])
      expect(selected()).toEqual([inserted[0]])
      expect(textOf('one-para')).toBe('Typed before the drag')

      await undo()
      expect(blockIds()).toEqual(['one-para', 'one-last'])
      expect(textOf('one-para')).toBe('Typed before the drag')
   })
})
