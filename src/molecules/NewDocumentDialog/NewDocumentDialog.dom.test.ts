// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { BinderBackendProvider } from '../../contexts/BinderBackendContext'
import { buildTypstFixture, PNG_DATA_URL, sequentialIds } from '../../lib/typst/model/fixtures'
import { captureTypstTemplate, type TypstTemplate } from '../../lib/typst/templateLibrary/typstTemplate'
import { NewDocumentDialog } from './index'
import type { BinderBackend } from '../../lib/binderBackend'
import type { Lang } from '../../lib/i18n'
import type { LibraryTemplate } from '../../lib/libraryTemplate'
import type { NewDocumentRequest } from '../../lib/newDocumentChoice'
import type { PaperChoiceId } from '../../lib/typst/paperCatalog'

// The New document dialog: the type cards, the Documint body as it always was, the Typst body (library, paper
// cards, margins line, no accent or theme), Ctrl+Enter from anywhere, and the remembered type and Blank paper.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let library: LibraryTemplate[]
let requests: NewDocumentRequest[]
let cancels: number

const LETTERHEAD: TypstTemplate = captureTypstTemplate({
   name:       'Letterhead',
   source:     {
      typst: (() => {
         const document = buildTypstFixture()
         return { ...document, masters: [{ ...document.masters[0], margins: { top: 25, right: 20, bottom: 25, left: 20 } }, document.masters[1]] }
      })(),
      docTheme:  'dark',
      docAccent: '#ff8800',
   },
   startsWith: 'pageTemplateAndText',
   thumbnail:  PNG_DATA_URL,
   id:         'letterhead',
   createdAt:  1,
   now:        1,
   newId:      sequentialIds('kept'),
})

function backend(): BinderBackend {
   return { listTemplates: async () => library, subscribe: () => () => {} } as unknown as BinderBackend
}

async function render(lang: Lang = 'en'): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: backend(), children:
         createElement(ToastProvider, { children:
            createElement(LangProvider, { lang, setLang: () => {}, children:
               createElement(NewDocumentDialog, { onCreate: request => requests.push(request), onCancel: () => { cancels += 1 }, onOpenSchema: () => {}, onNewSchema: () => {} }) }) }) }))
   })
}

function dialog(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('[data-new-document-dialog]')
   if (element === null) throw new Error('no New document dialog')
   return element
}

function typeCard(kind: 'documint' | 'typst'): HTMLElement {
   const element = dialog().querySelector<HTMLElement>(`[data-new-document-kind="${kind}"]`)
   if (element === null) throw new Error(`no ${kind} card`)
   return element
}

function paperCard(id: PaperChoiceId): HTMLElement {
   const element = dialog().querySelector<HTMLElement>(`[data-paper-card="${id}"]`)
   if (element === null) throw new Error(`no ${id} card`)
   return element
}

function libraryRow(name: string): HTMLElement {
   const row = [...dialog().querySelectorAll<HTMLElement>('[data-new-document-library] [role="option"]')].find(candidate => candidate.title === name)
   if (row === undefined) throw new Error(`no ${name} row`)
   return row
}

function buttonIn(label: string): HTMLButtonElement {
   const button = [...dialog().querySelectorAll('button')].find(candidate => candidate.textContent === label)
   if (button === undefined) throw new Error(`no ${label} button`)
   return button
}

function marginsLine(): string {
   return dialog().querySelector('[data-new-document-margins]')?.textContent ?? ''
}

function press(target: Element, key: string, options: KeyboardEventInit = {}): void {
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })) })
}

function click(target: Element): void {
   act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}

function chosenPaper(): string | null {
   return dialog().querySelector('[data-paper-card][aria-selected="true"]')?.getAttribute('data-paper-card') ?? null
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   library = []
   requests = []
   cancels = 0
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('NewDocumentDialog', () => {
   it('opens on Documint the first time, the focus on its card, with the Documint body as it always was', async () => {
      await render()
      expect(document.activeElement).toBe(typeCard('documint'))
      expect(typeCard('documint').getAttribute('aria-checked')).toBe('true')
      expect(typeCard('documint').textContent).toBe('DocumintDocumentation and notes in sections of blocks. Exports to HTML and PDF.')
      expect(dialog().querySelector('[data-new-document-body]')?.getAttribute('data-new-document-body')).toBe('documint')
      for (const text of ['Blank document', 'Included fields', 'Accent', 'Theme', 'Page format', 'Infinite']) expect(dialog().textContent).toContain(text)
      expect(dialog().querySelector('[data-paper-card]')).toBeNull()
      expect(dialog().querySelector('select')).toBeNull()
      // Centered on the window like every other modal.
      expect(dialog().parentElement?.className).toContain('items-center')
   })

   it('switches the type with the arrows, the focus following, and keeps each type\'s choices', async () => {
      await render()
      press(typeCard('documint'), 'ArrowRight')
      expect(document.activeElement).toBe(typeCard('typst'))
      expect(typeCard('typst').getAttribute('aria-checked')).toBe('true')
      expect(chosenPaper()).toBe('a4')
      expect(libraryRow('Blank document').textContent).toBe('Blank documentA4 portrait')
      expect(marginsLine()).toBe('Margins: 20 mm on every side, scaled to the paper.')
      // A Typst document prints light in the default accent: neither is asked.
      for (const text of ['Accent', 'Theme']) expect(dialog().textContent).not.toContain(text)

      click(paperCard('a6'))
      expect(libraryRow('Blank document').textContent).toBe('Blank documentA6 portrait')
      expect(marginsLine()).toBe('Margins: 12.5 mm on every side, scaled to the paper.')

      press(typeCard('typst'), 'ArrowLeft')
      click(buttonIn('Dark'))
      click(typeCard('typst'))
      expect(chosenPaper()).toBe('a6')
      click(typeCard('documint'))
      expect(buttonIn('Dark').getAttribute('aria-checked')).toBe('true')
   })

   it('picks a paper from the keyboard through the cards, and Ctrl+Enter makes a Blank document on it, remembered', async () => {
      await render()
      click(typeCard('typst'))
      act(() => paperCard('a4').focus())
      press(paperCard('a4'), 'ArrowRight')
      expect(chosenPaper()).toBe('a4')
      press(document.activeElement ?? paperCard('a5'), 'Enter')
      expect(chosenPaper()).toBe('a5')
      press(document.activeElement ?? dialog(), 'Enter', { ctrlKey: true })
      expect(requests).toHaveLength(1)
      expect(requests[0]).toEqual({ kind: 'typst', template: null, page: { paper: 'a5', landscape: false }, scaleMargins: false })

      act(() => root.unmount())
      root = createRoot(container)
      await render()
      expect(typeCard('typst').getAttribute('aria-checked')).toBe('true')
      expect(document.activeElement).toBe(typeCard('typst'))
      expect(chosenPaper()).toBe('a5')
   })

   it('turns the page with the orientation toggle', async () => {
      await render()
      click(typeCard('typst'))
      click(buttonIn('Landscape'))
      expect(libraryRow('Blank document').textContent).toBe('Blank documentA4 landscape')
      click(buttonIn('Create'))
      expect(requests[0]).toMatchObject({ kind: 'typst', page: { paper: 'a4', landscape: true } })
   })

   it('commits a custom size typed in a field when Ctrl+Enter is pressed in it', async () => {
      await render()
      click(typeCard('typst'))
      click(paperCard('custom'))
      const width = document.activeElement
      if (!(width instanceof HTMLInputElement)) throw new Error('Width is not focused')
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      act(() => {
         setValue?.call(width, '170')
         width.dispatchEvent(new Event('input', { bubbles: true }))
      })
      press(width, 'Enter', { ctrlKey: true })
      expect(requests).toHaveLength(1)
      expect(requests[0]).toMatchObject({ kind: 'typst', page: { paper: { width: 170, height: 297 }, landscape: false } })
      expect(libraryRow('Blank document').textContent).toBe('Blank documentCustom, 170 x 297 mm')
   })

   it('brings a template\'s paper and margins; on a smaller paper it warns and scales the margins', async () => {
      library = [LETTERHEAD]
      await render()
      click(typeCard('typst'))
      click(paperCard('a5'))
      click(libraryRow('Letterhead'))
      expect(libraryRow('Letterhead').textContent).toBe('LetterheadA4 portrait')
      expect(libraryRow('Letterhead').querySelector('img')?.getAttribute('src')).toBe(PNG_DATA_URL)
      expect(chosenPaper()).toBe('a4')
      expect(paperCard('a4').querySelector('[data-paper-template-mark]')?.getAttribute('title')).toBe('The template\'s paper')
      expect(marginsLine()).toBe('Margins from the template: top 25 mm, bottom 25 mm, left 20 mm, right 20 mm.')

      click(paperCard('eu-business-card'))
      expect(paperCard('a4').querySelector('[data-paper-template-mark]')).not.toBeNull()
      expect(paperCard('eu-business-card').querySelector('[data-paper-template-mark]')).toBeNull()
      const warning = dialog().querySelector('[data-new-document-margins="warning"]')
      expect(warning?.textContent).toBe('Made for A4 portrait: its page template items keep their places on the page. These margins leave 45 x 5 mm for text on this paper.Scale margins to the paper')
      click(buttonIn('Scale margins to the paper'))
      expect(marginsLine()).toBe('Margins scaled to the paper: 6.5 mm on every side. Made for A4 portrait: its page template items keep their places on the page.')

      press(dialog(), 'Enter', { ctrlKey: true })
      expect(requests).toEqual([{
         kind: 'typst', template: LETTERHEAD, page: { paper: 'eu-business-card', landscape: true }, scaleMargins: true,
      }])
      // A document made from a template leaves the remembered Blank paper alone.
      expect(localStorage.getItem('documinter-new-typst-paper')).toBeNull()
      expect(localStorage.getItem('documinter-new-document-kind')).toBe('typst')
   })

   it('says only what a template was made for on a paper with room enough', async () => {
      library = [LETTERHEAD]
      await render()
      click(typeCard('typst'))
      click(libraryRow('Letterhead'))
      click(paperCard('us-letter'))
      expect(marginsLine()).toBe('Made for A4 portrait: its page template items keep their places on the page.')
   })

   it('creates from a template at once on a double-click', async () => {
      library = [LETTERHEAD]
      await render()
      click(typeCard('typst'))
      click(libraryRow('Letterhead'))
      act(() => { libraryRow('Letterhead').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      expect(requests).toHaveLength(1)
      expect(requests[0]).toMatchObject({ kind: 'typst', template: { id: 'letterhead' }, page: { paper: 'a4', landscape: false }, scaleMargins: false })
   })

   it('shows the empty library\'s hint when no Typst template is saved', async () => {
      await render()
      click(typeCard('typst'))
      expect(dialog().querySelector('[data-new-document-library-empty]')?.textContent)
         .toBe('No Typst templates yetSave a Typst document as a template to start from it here: File > Save as template.')
   })

   it('makes a Documint document with Create and cancels on Escape', async () => {
      await render()
      click(buttonIn('Create'))
      expect(requests).toEqual([{ kind: 'documint', template: null, chrome: { accent: '#2dcea8', theme: 'light', format: undefined } }])
      expect(localStorage.getItem('documinter-new-document-kind')).toBe('documint')
      act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(cancels).toBe(1)
   })

   it('speaks French', async () => {
      library = [LETTERHEAD]
      await render('fr')
      click(typeCard('typst'))
      expect(typeCard('typst').textContent).toBe('TypstPages prêtes à imprimer, avec modèles de page, éléments placés et données. Export PDF et .typ.')
      expect(marginsLine()).toBe('Marges : 20 mm de chaque côté, adaptées au papier.')
      click(paperCard('a5'))
      expect(marginsLine()).toBe('Marges : 17,5 mm de chaque côté, adaptées au papier.')
      click(libraryRow('Letterhead'))
      expect(marginsLine()).toBe('Marges du modèle : haut 25 mm, bas 25 mm, gauche 20 mm, droite 20 mm.')
      click(paperCard('eu-business-card'))
      expect(dialog().querySelector('[data-new-document-margins="warning"]')?.textContent).toContain('Conçu pour A4 portrait : les éléments de son modèle de page gardent leur place sur la page.')
      expect(paperCard('a4').querySelector('[data-paper-template-mark]')?.getAttribute('title')).toBe('Le papier du modèle')
   })
})
