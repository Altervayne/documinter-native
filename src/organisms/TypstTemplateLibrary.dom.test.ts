// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { BinderBackendProvider } from '../contexts/BinderBackendContext'
import { buildPressFixture, buildTypstFixture, PNG_DATA_URL, sequentialIds } from '../lib/typst/model/fixtures'
import { captureTypstTemplate, type TypstTemplate, type TypstTemplateSource } from '../lib/typst/templateLibrary/typstTemplate'
import { SaveTypstTemplateDialog, type SaveTypstTemplateChoice } from './SaveTypstTemplateDialog'
import { TypstTemplatesPanelBody } from './TypstTemplatesPanelBody'
import type { BinderBackend } from '../lib/binderBackend'
import type { DocumentTemplate } from '../lib/documentTemplate'
import type { Lang } from '../lib/i18n'
import type { LibraryTemplate } from '../lib/libraryTemplate'

// Save as template on a Typst document (what it keeps and leaves out, Replace template on a taken name) and the
// Templates panel on a Typst document (its cards, its menu, its empty look), over a stand-in library.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let library: LibraryTemplate[]

const DOCUMINT_TEMPLATE: DocumentTemplate = {
   id: 'documint-report', name: 'Field report', createdAt: 1, updatedAt: 1,
   meta: { title: '', fields: [] }, docTheme: 'light', docAccent: '#2dcea8',
}

function typstTemplate(name: string, source = buildPressFixture()): TypstTemplate {
   return captureTypstTemplate({
      name, source: { typst: source, docTheme: 'light', docAccent: '#2dcea8' }, startsWith: 'pageTemplateAndText',
      thumbnail: PNG_DATA_URL, id: `typst-${name}`, createdAt: 1, now: 2, newId: sequentialIds('kept'),
   })
}

function backend(): BinderBackend {
   return {
      listTemplates: async () => library,
      saveTemplate:  vi.fn(async () => {}),
      renameTemplate: vi.fn(async () => {}),
      deleteTemplate: vi.fn(async () => {}),
      subscribe:     () => () => {},
   } as unknown as BinderBackend
}

async function render(child: ReactNode, lang: Lang = 'en'): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: backend(), children:
         createElement(ToastProvider, { children:
            createElement(LangProvider, { lang, setLang: () => {}, children: child }) }) }))
   })
}

function dialog(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('[data-save-typst-template]')
   if (element === null) throw new Error('no Save as template dialog')
   return element
}

function buttonIn(scope: ParentNode, label: string): HTMLButtonElement {
   const button = [...scope.querySelectorAll('button')].find(candidate => candidate.textContent === label)
   if (button === undefined) throw new Error(`no ${label} button`)
   return button
}

function listUnder(heading: string): string[] {
   const title = [...dialog().querySelectorAll('div')].find(element => element.textContent === heading && element.children.length === 0)
   const list = title?.parentElement?.querySelector('ul')
   return [...(list?.querySelectorAll('li') ?? [])].map(item => item.textContent ?? '')
}

function typeName(value: string): void {
   const input = dialog().querySelector('input')
   if (input === null) throw new Error('no name field')
   const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      setValue?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   library = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('SaveTypstTemplateDialog', () => {
   const source: TypstTemplateSource = { typst: buildPressFixture(), docTheme: 'light', docAccent: '#2dcea8' }

   it('offers the document title, the paper, and keeps the text by default', async () => {
      await render(createElement(SaveTypstTemplateDialog, { source, title: 'Invoice 2026-0142', onSave: () => {}, onCancel: () => {} }))
      expect(dialog().querySelector('select')).toBeNull()
      expect(dialog().querySelector('input')?.value).toBe('Invoice 2026-0142')
      expect(dialog().textContent).toContain('A4 portrait')
      expect(dialog().querySelector('[role="radio"][aria-checked="true"]')?.textContent).toBe('Page template and text')
      expect(listUnder('Kept')).toEqual([
         'Page template "Main": footer',
         'A4 portrait, margins top 20 mm, bottom 20 mm, left 20 mm, right 20 mm',
         'Styles and the document language (Français)',
         'The text: 4 blocks',
         '13 data fields and 2 samples',
      ])
      expect(listUnder('Left out')).toEqual(['The document title'])
   })

   it('says what the page template alone leaves out', async () => {
      await render(createElement(SaveTypstTemplateDialog, { source, title: 'Invoice', onSave: () => {}, onCancel: () => {} }))
      act(() => buttonIn(dialog(), 'Page template only').click())
      expect(listUnder('Left out')).toEqual(['The text (4 blocks)', 'The document title', '12 data fields only the text reads'])
      expect(listUnder('Kept')).toContain('1 data field the page template reads, and 2 samples reshaped to them')
   })

   it('turns into Replace template on the name of a Typst template, and hands over that template', async () => {
      library = [DOCUMINT_TEMPLATE, typstTemplate('Invoice')]
      const saves: SaveTypstTemplateChoice[] = []
      await render(createElement(SaveTypstTemplateDialog, { source, title: 'Field report', onSave: (choice: SaveTypstTemplateChoice) => saves.push(choice), onCancel: () => {} }))
      expect(dialog().querySelector('[data-save-template-replace]')).toBeNull()
      expect(buttonIn(dialog(), 'Save template')).toBeDefined()
      typeName(' invoice ')
      expect(dialog().querySelector('[data-save-template-replace]')?.textContent).toBe('A Typst template has this name. Saving replaces it; change the name to keep both.')
      act(() => buttonIn(dialog(), 'Replace template').click())
      expect(saves).toHaveLength(1)
      expect(saves[0]).toMatchObject({ name: 'invoice', startsWith: 'pageTemplateAndText' })
      expect(saves[0].replaces?.id).toBe('typst-Invoice')
      expect(await saves[0].thumbnail).toBeNull()
   })

   it('cannot save without a name, and cancels on Escape', async () => {
      const onCancel = vi.fn()
      await render(createElement(SaveTypstTemplateDialog, { source, title: '', onSave: () => {}, onCancel }))
      expect(buttonIn(dialog(), 'Save template').disabled).toBe(true)
      act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(onCancel).toHaveBeenCalledOnce()
   })

   it('speaks French', async () => {
      await render(createElement(SaveTypstTemplateDialog, { source, title: 'Facture', onSave: () => {}, onCancel: () => {} }), 'fr')
      expect(dialog().textContent).toContain('Les nouveaux documents commencent avec')
      expect(buttonIn(dialog(), 'Modèle de page seul')).toBeDefined()
      expect(listUnder('Laissé de côté')).toEqual(['Le titre du document'])
      expect(buttonIn(dialog(), 'Enregistrer le modèle')).toBeDefined()
   })
})

describe('TypstTemplatesPanelBody', () => {
   it('shows the empty library\'s hint, and the Save as template button opens the dialog', async () => {
      library = [DOCUMINT_TEMPLATE]
      const onSaveAsTemplate = vi.fn()
      await render(createElement(TypstTemplatesPanelBody, { onSaveAsTemplate, onUse: () => {}, refreshToken: 0 }))
      expect(container.textContent).toContain('No Typst templates yet')
      expect(container.textContent).not.toContain('Field report')
      act(() => buttonIn(container, 'Save as template').click())
      expect(onSaveAsTemplate).toHaveBeenCalledOnce()
   })

   it('lists the Typst templates with page one, the paper and what they keep; a double-click uses one', async () => {
      library = [DOCUMINT_TEMPLATE, typstTemplate('Invoice'), typstTemplate('Letter', buildTypstFixture())]
      const used: TypstTemplate[] = []
      await render(createElement(TypstTemplatesPanelBody, { onSaveAsTemplate: () => {}, onUse: (template: TypstTemplate) => used.push(template), refreshToken: 0 }))
      const cards = [...container.querySelectorAll<HTMLElement>('[data-typst-template-card]')]
      expect(cards.map(card => card.title)).toEqual(['Invoice', 'Letter'])
      expect(cards[0].textContent).toBe('InvoiceA4 portraitPage template and text13 data fields')
      expect(cards[1].textContent).toBe('LetterA4 portraitPage template and text')
      expect(cards[0].querySelector('img')?.getAttribute('src')).toBe(PNG_DATA_URL)
      act(() => { cards[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      expect(used.map(template => template.name)).toEqual(['Letter'])
   })

   it('opens the card\'s actions from its ... button', async () => {
      library = [typstTemplate('Invoice')]
      await render(createElement(TypstTemplatesPanelBody, { onSaveAsTemplate: () => {}, onUse: () => {}, refreshToken: 0 }))
      act(() => container.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')?.click())
      const labels = [...document.body.querySelectorAll('[role="menuitem"], button')].map(element => element.textContent ?? '')
      for (const label of ['Use template', 'Duplicate', 'Rename', 'Delete template']) expect(labels).toContain(label)
      expect(labels.some(label => label.startsWith('Export template'))).toBe(true)
      expect(labels).not.toContain('Apply to current document')
   })
})
