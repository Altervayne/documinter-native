// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { Home, type HomeOpenTab } from './index'
import { LangProvider } from '../../../contexts/LangContext'
import { BinderBackendProvider } from '../../../contexts/BinderBackendContext'
import { NoDocumentPanel } from '../../../molecules/NoDocumentPanel'
import { PreferencesMenu } from '../../../molecules/PreferencesMenu'
import { translations, type Lang } from '../../../lib/i18n'
import type { BinderBackend } from '../../../lib/binderBackend'
import type { BinderDocumentRecord, BinderFolderRecord } from '../../../types'

// Home (its actions, the open documents, this Binder's recent documents, the shortcuts, a Binder with no document),
// the panel line shown with no document open, and the "Tabs at launch" setting in Preferences.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function record(id: string, title: string, kind: 'documint' | 'typst', folderId = '0'): BinderDocumentRecord {
   return {
      id, kind, meta: { title, fields: [] }, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', lastOpenedAt: undefined,
      folderId, sortOrder: 0, sectionTitles: [], contentText: '', previewSections: [], docTheme: 'light', docAccent: '#2dcea8', schemaVersion: 1,
   }
}

const FOLDERS: BinderFolderRecord[] = [{ id: 'invoices', name: 'Invoices', parentId: '0', createdAt: '', updatedAt: '', sortOrder: 0 }]

function backend(records: BinderDocumentRecord[]): BinderBackend {
   return { listDocuments: async () => records, listAllFolders: async () => FOLDERS, subscribe: () => () => {} } as unknown as BinderBackend
}

interface Handlers {
   onNewDocument:  ReturnType<typeof vi.fn>
   onOpenBinder:   ReturnType<typeof vi.fn>
   onOpenDocument: ReturnType<typeof vi.fn>
   onActivateTab:  ReturnType<typeof vi.fn>
}

async function renderSurface(records: BinderDocumentRecord[], lang: Lang = 'en', openTabs: HomeOpenTab[] = []): Promise<Handlers> {
   const handlers = { onNewDocument: vi.fn(), onOpenBinder: vi.fn(), onOpenDocument: vi.fn(), onActivateTab: vi.fn() }
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: backend(records), children:
         createElement(LangProvider, { lang, setLang: () => {}, children:
            createElement(Home, { binderName: 'Client work', refreshToken: 0, openTabs, ...handlers }) }) }))
   })
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
   return handlers
}

function tab(tabKey: string, title: string, overrides: Partial<HomeOpenTab> = {}): HomeOpenTab {
   return { tabKey, title, kind: 'documint', press: false, active: false, ...overrides }
}

function button(text: string): HTMLButtonElement {
   const found = [...container.querySelectorAll('button')].find(element => element.textContent?.startsWith(text))
   if (found === undefined) throw new Error(`no "${text}" button`)
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   localStorage.clear()
})

describe('Home', () => {
   it('offers three equal actions, none of them primary', async () => {
      const handlers = await renderSurface([])
      act(() => { button('New Documint document').click() })
      act(() => { button('New Typst document').click() })
      act(() => { button('Open from the Binder').click() })
      expect(handlers.onNewDocument.mock.calls).toEqual([['documint'], ['typst']])
      expect(handlers.onOpenBinder).toHaveBeenCalledOnce()
      expect(container.textContent).toContain('Every document in Client work.')
   })

   it('draws the colour logo in the Documinter mint, not a muted mark', async () => {
      await renderSurface([])
      const fills = [...container.querySelectorAll('[data-start-surface] svg')]
         .flatMap(svg => [...svg.querySelectorAll('path, polygon')].map(shape => shape.getAttribute('fill')))
      expect(fills).toContain('#47aeaa')
      expect(container.querySelector('[data-start-surface] svg[class*="opacity-50"]')).toBeNull()
   })

   it('lists the recent documents of this Binder, each on its own card, and opens one', async () => {
      const handlers = await renderSurface([record('a', 'Invoice 2026-031', 'typst', 'invoices'), record('b', 'Board minutes', 'documint')])
      const cards = container.querySelectorAll('[data-recent-documents] > button')
      expect(cards).toHaveLength(2)
      expect(cards[0].textContent).toContain('Invoices')
      act(() => { button('Board minutes').click() })
      expect(handlers.onOpenDocument).toHaveBeenCalledWith('b')
      act(() => { button('Show all').click() })
      expect(handlers.onOpenBinder).toHaveBeenCalledOnce()
   })

   it('marks a Press recent as Press and a Typst one with no stated fact as plain Typst', async () => {
      await renderSurface([
         { ...record('a', 'Invoice', 'typst'), press: true },
         { ...record('b', 'Letter', 'typst'), press: false },
         record('c', 'Old row', 'typst'),
         record('d', 'Minutes', 'documint'),
      ])
      const marks = [...container.querySelectorAll<HTMLElement>('[data-recent-documents] [data-kind-mark]')]
      expect(marks.map(mark => mark.dataset.kindMark).sort()).toEqual(['documint', 'press', 'typst', 'typst'])
      const press = container.querySelector('[data-kind-mark="press"]')!
      expect(press.closest('button')?.textContent).toContain('Invoice')
   })

   it('moves between the cards with the arrow keys', async () => {
      await renderSurface([record('a', 'First', 'documint'), record('b', 'Second', 'documint')])
      const cards = [...container.querySelectorAll<HTMLButtonElement>('[data-recent-documents] > button')]
      cards[0].focus()
      act(() => { cards[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
      expect(document.activeElement).toBe(cards[1])
      act(() => { cards[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })) })
      expect(document.activeElement).toBe(cards[0])
   })

   it('says so in a Binder with no document yet, and drops Show all', async () => {
      await renderSurface([])
      expect(container.textContent).toContain('No documents in this Binder yet.')
      expect([...container.querySelectorAll('button')].some(element => element.textContent === 'Show all')).toBe(false)
   })

   it('shows the three shortcuts, and Esc only while documents are open', async () => {
      await renderSurface([])
      expect([...container.querySelectorAll('kbd')].map(element => element.textContent)).toEqual(['Ctrl+O', 'Ctrl+N', 'Ctrl+O', 'Ctrl+Shift+O'])
      await renderSurface([], 'en', [tab('a', 'Report')])
      expect([...container.querySelectorAll('kbd')].map(element => element.textContent).at(-1)).toBe('Esc')
   })

   it('says no document is open, and lists no open row, when nothing is', async () => {
      await renderSurface([])
      expect(container.querySelector('[data-start-surface]')?.textContent).toContain('No document open')
      expect(container.querySelector('[data-open-documents]')).toBeNull()
   })

   it('counts the open documents and lists one row each, the active one marked, a click activating it', async () => {
      const handlers = await renderSurface([], 'en', [tab('a', 'Report'), tab('b', 'Minutes', { active: true }), tab('c', 'Invoice', { kind: 'typst', press: true })])
      expect(container.textContent).toContain('3 documents open')
      const rows = [...container.querySelectorAll<HTMLElement>('[data-open-tab]')]
      expect(rows.map(row => row.dataset.openTab)).toEqual(['a', 'b', 'c'])
      expect(rows[1].getAttribute('aria-current')).toBe('true')
      expect(rows[1].textContent).toContain('Currently editing')
      expect(rows[0].textContent).not.toContain('Currently editing')
      expect(rows[2].querySelector('[data-kind-mark="press"]')).not.toBeNull()
      act(() => { rows[0].click() })
      expect(handlers.onActivateTab).toHaveBeenCalledWith('a')
   })

   it('says one document is open in the singular, and in French', async () => {
      await renderSurface([], 'en', [tab('a', 'Report')])
      expect(container.textContent).toContain('1 document open')
      await renderSurface([], 'fr', [tab('a', 'Report'), tab('b', 'Minutes')])
      expect(container.textContent).toContain('2 documents ouverts')
   })

   it('speaks French, Classeur capitalized', async () => {
      await renderSurface([], 'fr')
      expect(container.textContent).toContain('Récents dans Client work')
      expect(container.textContent).toContain('Ouvrir depuis le Classeur')
      expect(container.textContent).toContain('Changer de Classeur')
   })
})

describe('NoDocumentPanel', () => {
   it('says no document is open', () => {
      act(() => root.render(createElement(LangProvider, { lang: 'fr', setLang: () => {}, children: createElement(NoDocumentPanel) })))
      expect(container.textContent).toBe('Aucun document ouvert.')
   })
})

describe('Tabs at launch in Preferences', () => {
   function openPreferences(): void {
      act(() => root.render(createElement(PreferencesMenu, { theme: 'dark', onToggleTheme: () => {}, lang: 'en', onLangChange: () => {}, t: translations.en })))
      act(() => { button('Preferences').click() })
   }

   it('offers Restore, None and New document, Restore by default, and keeps a choice', () => {
      openPreferences()
      const group = container.querySelector('[role="radiogroup"][aria-label="Tabs at launch"]')
      const options = [...(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])]
      expect(options.map(option => option.textContent)).toEqual(['Restore', 'None', 'New document'])
      expect(options[0].getAttribute('aria-checked')).toBe('true')
      act(() => { options[1].click() })
      expect(localStorage.getItem('documinter-launch-tabs')).toBe('"none"')
      expect(options[1].getAttribute('aria-checked')).toBe('true')
   })

   it('opens on the stored choice', () => {
      localStorage.setItem('documinter-launch-tabs', '"new"')
      openPreferences()
      const checked = container.querySelector('[role="radiogroup"][aria-label="Tabs at launch"] [aria-checked="true"]')
      expect(checked?.textContent).toBe('New document')
   })
})
