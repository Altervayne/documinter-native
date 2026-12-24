// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TemplatesSection } from './index'
import { MainMenuActions } from '../MainMenuActions'
import { BinderBackendProvider } from '../../../contexts/BinderBackendContext'
import { LangProvider } from '../../../contexts/LangContext'
import { ToastProvider } from '../../../contexts/ToastContext'
import { buildPressFixture, buildTypstFixture, PNG_DATA_URL, sequentialIds } from '../../../lib/typst/model/fixtures'
import { captureTypstTemplate, type TypstTemplate } from '../../../lib/typst/templateLibrary/typstTemplate'
import { createSchemaSession } from '../../../lib/schemaSession'
import type { BinderBackend } from '../../../lib/binderBackend'
import type { DocumentTemplate } from '../../../lib/documentTemplate'
import type { Lang } from '../../../lib/i18n'
import type { LibraryTemplate } from '../../../lib/libraryTemplate'
import type { SectionVerbsRef } from '../sectionVerbs'

// The Templates section: the library on its own page, grouped by kind with the kind mark, Press on a Typst template
// that brings value fields, the strip's search and kind switch, Use, and the Import template verb of row 2.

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

function typstTemplate(name: string, press: boolean): TypstTemplate {
   return captureTypstTemplate({
      name, source: { typst: press ? buildPressFixture() : buildTypstFixture(), docTheme: 'light', docAccent: '#2dcea8' },
      startsWith: 'pageTemplateAndText', thumbnail: PNG_DATA_URL, id: `typst-${name}`, createdAt: 1, now: 2, newId: sequentialIds('kept'),
   })
}

interface Spies {
   onUse:    ReturnType<typeof vi.fn<(template: LibraryTemplate) => void>>
   onApply:  ReturnType<typeof vi.fn<(template: DocumentTemplate) => void>>
   verbsRef: SectionVerbsRef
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

async function render(lang: Lang = 'en'): Promise<Spies> {
   const spies: Spies = { onUse: vi.fn<(template: LibraryTemplate) => void>(), onApply: vi.fn<(template: DocumentTemplate) => void>(), verbsRef: { current: {} } }
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend: backend(), children:
         createElement(ToastProvider, { children:
            createElement(LangProvider, { lang, setLang: () => {}, children:
               createElement(TemplatesSection, { onUse: spies.onUse, onApply: spies.onApply, refreshToken: 0, verbsRef: spies.verbsRef }) }) }) }))
   })
   return spies
}

function cards(): HTMLElement[] {
   return [...container.querySelectorAll<HTMLElement>('[data-template-card]')]
}

function markOf(card: HTMLElement): string | undefined {
   return card.querySelector<HTMLElement>('[data-kind-mark]')?.dataset.kindMark
}

function cardNamed(name: string): HTMLElement {
   const found = cards().find(card => card.title === name)
   if (found === undefined) throw new Error(`no card ${name}`)
   return found
}

function typeSearch(value: string): void {
   const input = container.querySelector('[data-section-strip] input') as HTMLInputElement
   const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      setValue?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function radio(label: string): HTMLElement {
   const found = [...container.querySelectorAll<HTMLElement>('[data-section-strip] [role="radio"]')].find(element => element.textContent === label)
   if (found === undefined) throw new Error(`no ${label} switch`)
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   library = [DOCUMINT_TEMPLATE, typstTemplate('Invoice', true), typstTemplate('Letter', false)]
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Templates section', () => {
   it('lays its cards out at 232 px or wider, with a 176 px page area', async () => {
      await render()
      const grid = cards()[0].parentElement as HTMLElement
      expect(grid.style.gridTemplateColumns).toContain('minmax(232px')
      expect(cards()[0].firstElementChild?.className).toContain('h-44')
   })

   it('groups the library by kind, the built-in layout first among the Documint ones', async () => {
      await render()
      const groups = [...container.querySelectorAll('h3')].map(heading => heading.textContent)
      expect(groups).toEqual(['Documint', 'Typst'])
      const names = cards().map(card => `${card.dataset.templateKind}:${card.title}`)
      expect(names).toEqual(['documint:Default layout', 'documint:Field report', 'typst:Invoice', 'typst:Letter'])
   })

   it('shows Press on a Typst template with value fields, Typst on a plain one and Documint on the rest', async () => {
      await render()
      expect(markOf(cardNamed('Invoice'))).toBe('press')
      expect(markOf(cardNamed('Letter'))).toBe('typst')
      expect(markOf(cardNamed('Field report'))).toBe('documint')
   })

   it('narrows by the search and by the kind switch', async () => {
      await render()
      typeSearch('inv')
      expect(cards().map(card => card.title)).toEqual(['Invoice'])
      typeSearch('')
      act(() => radio('Typst').click())
      expect(cards().map(card => card.title)).toEqual(['Invoice', 'Letter'])
      expect(container.querySelectorAll('h3')).toHaveLength(1)
      act(() => radio('Documint').click())
      expect(cards().map(card => card.dataset.templateKind)).toEqual(['documint', 'documint'])
   })

   it('says so when the search matches nothing, and keeps the Typst hint when the library has none', async () => {
      await render()
      typeSearch('zzz')
      expect(container.textContent).toContain('No template matches your search')
      expect(cards()).toHaveLength(0)

      act(() => root.unmount())
      root = createRoot(container)
      library = [DOCUMINT_TEMPLATE]
      await render()
      expect(container.textContent).toContain('No Typst templates yet')
   })

   it('uses a template from its button and from a double-click', async () => {
      const spies = await render()
      const invoice = cardNamed('Invoice')
      act(() => { [...invoice.querySelectorAll('button')].find(button => button.textContent === 'Use')?.click() })
      expect(spies.onUse).toHaveBeenCalledTimes(1)
      expect(spies.onUse.mock.calls[0][0]).toMatchObject({ id: 'typst-Invoice' })
      act(() => { cardNamed('Field report').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      expect(spies.onUse).toHaveBeenCalledTimes(2)
   })

   it('registers the Import template verb while mounted and takes it back when it leaves', async () => {
      const spies = await render()
      expect(spies.verbsRef.current.importTemplate).toBeTypeOf('function')
      act(() => root.unmount())
      expect(spies.verbsRef.current.importTemplate).toBeUndefined()
      root = createRoot(container)
   })

   it('speaks French', async () => {
      await render('fr')
      expect(container.querySelector('[data-section-strip] input')?.getAttribute('placeholder')).toBe('Rechercher des modèles...')
      expect(radio('Tous')).toBeDefined()
      expect([...cards()[0].querySelectorAll('button')].some(button => button.textContent === 'Utiliser')).toBe(true)
   })
})

describe('the Templates verb in row 2', () => {
   it('is Import template, and runs what the page registered', () => {
      const importTemplate = vi.fn()
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
         createElement(MainMenuActions, { section: 'templates', asking: false, onAsk: () => {}, onNewDocument: () => {}, verbsRef: { current: { importTemplate } }, schemaSession: createSchemaSession({} as BinderBackend) }) })))
      const buttons = [...container.querySelectorAll('button')]
      expect(buttons.map(button => button.textContent)).toEqual(['Import template'])
      act(() => buttons[0].click())
      expect(importTemplate).toHaveBeenCalledOnce()
   })
})
