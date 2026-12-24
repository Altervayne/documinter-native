// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { Binder } from './index'
import { MainMenuActions } from '../MainMenu/MainMenuActions'
import { BinderBackendProvider } from '../../contexts/BinderBackendContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { BINDER_VIEW_CHOICE } from '../../lib/appSettings'
import { createSchemaSession } from '../../lib/schemaSession'
import type { BinderDocumentRecord, BinderFolderRecord } from '../../types'
import type { BinderBackend } from '../../lib/binderBackend'
import type { Lang } from '../../lib/i18n'
import type { SectionVerbsRef } from '../MainMenu/sectionVerbs'

// The Binder section: the strip (search, sort, filters, cards or list), the side list of folders, the documents with
// the kind mark and Press, the verbs row 2 runs, and that the Templates are no longer a tab of it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function record(id: string, title: string, overrides: Partial<BinderDocumentRecord> = {}): BinderDocumentRecord {
   return {
      id, kind: 'documint', meta: { title, fields: [] }, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
      lastOpenedAt: undefined, folderId: '0', sortOrder: 0, sectionTitles: ['One', 'Two'], contentText: '', previewSections: [],
      docTheme: 'light', docAccent: '#2dcea8', schemaVersion: 4, ...overrides,
   }
}

const DOCUMENTS = [
   record('minutes', 'Board minutes'),
   record('letter', 'Reminder letter', { kind: 'typst', sectionTitles: [] }),
   record('invoice', 'Invoice 2026-031', { kind: 'typst', press: true, sectionTitles: [] }),
   record('contract', 'Supplier contract', { folderId: 'folder-contracts' }),
]

const FOLDER: BinderFolderRecord = { id: 'folder-contracts', name: 'Contracts', parentId: '0', sortOrder: 0 } as unknown as BinderFolderRecord

interface Spies {
   onNewDocument: ReturnType<typeof vi.fn<(folderId?: string) => void>>
   createFolder:  ReturnType<typeof vi.fn<(parentId: string, name: string) => Promise<string>>>
   verbsRef:      SectionVerbsRef
}

function makeBackend(createFolder: Spies['createFolder']): BinderBackend {
   return {
      listDocuments:      async (filter?: { folderId?: string }) => DOCUMENTS.filter(document => filter?.folderId === undefined || document.folderId === filter.folderId),
      getFolderChildren:  async (parentId: string) => (parentId === '0' ? [FOLDER] : []),
      getFolderAncestors: async () => [],
      listTemplates:      async () => [],
      createFolder,
      subscribe:          () => () => {},
      subscribePreviews:  () => () => {},
   } as unknown as BinderBackend
}

async function render(lang: Lang = 'en'): Promise<Spies> {
   const spies: Spies = {
      onNewDocument: vi.fn<(folderId?: string) => void>(),
      createFolder:  vi.fn<(parentId: string, name: string) => Promise<string>>(async () => 'folder-new'),
      verbsRef:      { current: {} },
   }
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: makeBackend(spies.createFolder), children:
         createElement(ToastProvider, { children:
            createElement(LangProvider, { lang, setLang: () => {}, children:
               createElement(Binder, {
                  openDocumentIds: [], activeDocumentId: null, initialFolder: null, refreshToken: 0,
                  onOpenDocument: () => {}, onNewDocument: spies.onNewDocument, onDocumentDeleted: () => {},
                  onCurrentFolderChange: () => {}, onTinDropped: () => {}, verbsRef: spies.verbsRef,
               }) }) }) }))
   })
   return spies
}

const layout = () => container.querySelector<HTMLElement>('[data-binder-layout]')?.dataset.binderLayout
const strip = () => container.querySelector('[data-section-strip]') as HTMLElement

function radio(label: string): HTMLElement {
   const found = [...strip().querySelectorAll<HTMLElement>('[role="radio"]')].find(element => element.title === label)
   if (found === undefined) throw new Error(`no ${label} switch`)
   return found
}

function marks(): (string | undefined)[] {
   return [...container.querySelectorAll<HTMLElement>('[data-binder-layout] [data-kind-mark]')].map(mark => mark.dataset.kindMark)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Binder section', () => {
   it('puts search, sort, filters and the cards / list switch in the white strip', async () => {
      await render()
      const stripText = strip().textContent ?? ''
      expect(strip().querySelector('input')?.getAttribute('placeholder')).toBe('Search documents…')
      expect(stripText).toContain('Sort by')
      expect(stripText).toContain('Last updated')
      expect(stripText).toContain('Filters')
      expect(radio('Cards').getAttribute('aria-checked')).toBe('true')
      expect(radio('List').getAttribute('aria-checked')).toBe('false')
   })

   it('lays the cards out at 232 px or wider, with a 176 px preview band', async () => {
      await render()
      const grid = container.querySelector<HTMLElement>('[data-binder-layout]')!
      expect(grid.style.gridTemplateColumns).toContain('minmax(232px')
      expect(grid.firstElementChild?.firstElementChild?.className).toContain('h-44')
   })

   it('runs the preview page past the band bottom, so it reads as the top of a page', async () => {
      await render()
      const band = container.querySelector<HTMLElement>('[data-binder-layout]')!.firstElementChild!.firstElementChild!
      expect(band.className).toContain('overflow-hidden')
      expect(band.firstElementChild?.className).toContain('h-[188px]')
   })

   it('lists the folders at the side under their label, All Documents with every document counted', async () => {
      await render()
      const side = container.querySelector('[data-binder-page] > div:nth-of-type(2) > div') as HTMLElement
      expect(side.textContent).toContain('Folders')
      expect(side.textContent).toContain('All Documents4')
      expect(side.querySelector('[data-folder-id="folder-contracts"]')?.textContent).toContain('Contracts')
      expect(side.querySelector('[data-folder-id="folder-contracts"]')?.textContent).toContain('1')
   })

   it('no longer offers Templates: no tab, no toggle, nothing in the side list or the strip', async () => {
      await render()
      expect(container.textContent).not.toContain('Templates')
      expect(container.textContent).not.toContain('Modèles')
      expect(container.querySelector('[data-templates-page]')).toBeNull()
   })

   it('shows the kind mark on every card and Press where the record says so', async () => {
      await render()
      expect(layout()).toBe('cards')
      expect(marks()).toEqual(['documint', 'typst', 'press'])
   })

   it('switches to rows, keeps the marks, and remembers the choice across a remount', async () => {
      await render()
      act(() => radio('List').click())
      expect(layout()).toBe('list')
      expect(marks()).toEqual(['documint', 'typst', 'press'])
      expect(localStorage.getItem(BINDER_VIEW_CHOICE.key)).toBe('"list"')

      act(() => root.unmount())
      root = createRoot(container)
      await render()
      expect(layout()).toBe('list')
      expect(radio('List').getAttribute('aria-checked')).toBe('true')
   })

   it('clears the search on Esc and keeps what was typed otherwise', async () => {
      await render()
      const input = strip().querySelector('input') as HTMLInputElement
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      act(() => {
         setValue?.call(input, 'letter')
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(input.value).toBe('letter')
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(input.value).toBe('')
   })

   it('opens the advanced filters under the strip from the Filters button', async () => {
      await render()
      expect(container.querySelector('[data-binder-filters]')).toBeNull()
      const filters = [...strip().querySelectorAll('button')].find(button => button.textContent?.startsWith('Filters')) as HTMLButtonElement
      act(() => filters.click())
      expect(container.querySelector('[data-binder-filters]')?.textContent).toContain('Search in')
      act(() => filters.click())
      expect(container.querySelector('[data-binder-filters]')).toBeNull()
   })

   it('speaks French', async () => {
      await render('fr')
      expect(strip().textContent).toContain('Trier par')
      expect(radio('Cartes')).toBeDefined()
      expect(container.textContent).toContain('Dossiers')
   })
})

describe('the Binder verbs in row 2', () => {
   it('registers New document, New folder and Import... for the folder being browsed, and takes them back', async () => {
      const spies = await render()
      expect(Object.keys(spies.verbsRef.current).sort()).toEqual(['importFile', 'newDocument', 'newFolder'])

      spies.verbsRef.current.newDocument?.()
      expect(spies.onNewDocument).toHaveBeenCalledWith('0')

      await act(async () => { spies.verbsRef.current.newFolder?.() })
      expect(spies.createFolder).toHaveBeenCalledWith('0', 'New folder')

      act(() => root.unmount())
      expect(spies.verbsRef.current).toEqual({})
      root = createRoot(container)
   })

   it('are drawn by row 2 as New document, New folder and Import..., each running the registered verb', () => {
      const verbs = { newDocument: vi.fn(), newFolder: vi.fn(), importFile: vi.fn() }
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
         createElement(MainMenuActions, { section: 'binder', asking: false, onAsk: () => {}, onNewDocument: () => {}, verbsRef: { current: verbs }, schemaSession: createSchemaSession({} as BinderBackend) }) })))
      const buttons = [...container.querySelectorAll('button')]
      expect(buttons.map(button => button.textContent)).toEqual(['New document', 'New folder', 'Import...'])
      buttons.forEach(button => act(() => button.click()))
      expect(verbs.newDocument).toHaveBeenCalledOnce()
      expect(verbs.newFolder).toHaveBeenCalledOnce()
      expect(verbs.importFile).toHaveBeenCalledOnce()
   })
})
