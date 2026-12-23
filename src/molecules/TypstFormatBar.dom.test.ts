// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment, useLayoutEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { createTextCaretStore, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { fieldChipRun } from '../lib/inline'
import { flowDocument } from '../lib/typst/emitTestDocuments'
import { buildTextColorsDocument } from '../lib/typst/pressGate/textColorsDocument'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { editRichText } from '../lib/typst/model/textEdits'
import { createPageHostStore, type PageHostStore } from '../lib/typst/pageHosts'
import { TypstFormatBar } from './TypstFormatBar'
import type { FieldGeometry } from '../lib/typst/compilePreview'
import type { InlineContent } from '../types'

// The format bar over a paragraph printed on one line of page 0 from x 60 in steps of 10 pt: "Bonjour " then "monde"
// in bold.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const TEXT = 'Bonjour monde'

const GEOMETRY: FieldGeometry[] = [{
   page: 0, node: 'paragraph', field: 'body',
   lines: [{ top: 60, baseline: 70, height: 12, clusters: [...TEXT].map((_, index) => [index, index + 1, 60 + index * 10, 10]) }],
}]

const TARGET = { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null } as const

function fieldOf(content?: InlineContent): EditedField {
   const base = buildTypstFixture()
   const document = content === undefined ? base : editRichText(base, 'paragraph', { kind: 'richText' }, () => content).document
   const text = content === undefined ? TEXT : content.map(run => run.text).join('')
   return { target: TARGET, key: 'body', modelText: text, shownText: text, fields: GEOMETRY, defaultPage: 0, document }
}

let container: HTMLDivElement
let root: Root
let store: TextCaretStore
let hosts: PageHostStore

function Page() {
   const [element, setElement] = useState<HTMLDivElement | null>(null)
   useLayoutEffect(() => {
      if (element === null) return
      hosts.set(0, { element, scale: 1 })
      return () => hosts.remove(0, element)
   }, [element])
   return createElement('div', { ref: setElement, 'data-page-index': 0, 'data-page-width-pt': 600 })
}

function render(field: EditedField, hasFields = false, handlers = { onToggleMark: vi.fn(), onColor: vi.fn(), onLink: vi.fn(), onInsertField: vi.fn() }): typeof handlers {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
      createElement(Fragment, null, createElement(Page), createElement(TypstFormatBar, { store, field, hosts, hasFields, ...handlers })) })))
   return handlers
}

function select(anchor: number, offset: number, extra: object = {}): void {
   act(() => store.set({ target: TARGET, selection: { anchor, caret: { offset, prefersEnd: false, goalX: null } }, page: 0, serial: 1, ...extra }))
}

function bar(): HTMLElement | null {
   return container.querySelector<HTMLElement>('[data-typst-format-bar]')
}

function button(label: string): HTMLButtonElement {
   const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
   if (found === null) throw new Error(`No ${label} button`)
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   store = createTextCaretStore()
   hosts = createPageHostStore()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the format bar', () => {
   it('shows over a selection only, centred over it above its line', () => {
      render(fieldOf())
      select(3, 3)
      expect(bar()).toBeNull()
      select(0, 7)
      expect(bar()?.style.left).toBe('95px')
      expect(bar()?.style.top).toBe('16px')
   })

   it('lights Bold while all of the selected text is bold, and runs the toggles', () => {
      const handlers = render(fieldOf())
      select(8, 13)
      expect(button('Bold').className).toContain('text-accent-text')
      expect(button('Italic').className).not.toContain('text-accent-text')
      select(6, 13)
      expect(button('Bold').className).not.toContain('text-accent-text')
      act(() => button('Italic').click())
      expect(handlers.onToggleMark).toHaveBeenCalledWith('italic')
   })

   it('starts its color from the one the data gives the copy typed in', () => {
      const target = { nodeId: 'job-name', field: { kind: 'richText' }, copy: [1] } as const
      const field: EditedField = { ...fieldOf(), target, document: buildTextColorsDocument(), fields: [{ ...GEOMETRY[0], node: 'job-name', copy: [1] }] }
      render(field)
      act(() => store.set({ target, selection: { anchor: 0, caret: { offset: 1, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
      act(() => container.querySelector<HTMLElement>('[data-color-swatch-trigger]')?.click())
      expect(document.body.innerHTML.toLowerCase()).toContain('1a5fb4')
   })

   it('offers Link over text, lit over linked text, never over a chip alone, and hides while the editor is open', () => {
      const handlers = render(fieldOf([{ text: 'Go ' }, { text: 'here', link: 'https://a.test' }, fieldChipRun('client.name')]))
      select(0, 3)
      expect(button('Link').className).not.toContain('text-accent-text')
      select(3, 7)
      expect(button('Link').className).toContain('text-accent-text')
      act(() => button('Link').click())
      expect(handlers.onLink).toHaveBeenCalledOnce()
      select(0, 7, { linkEditor: { start: 0, end: 7, href: null } })
      expect(bar()).toBeNull()
   })

   it('offers Insert field on a document with data only', () => {
      render(fieldOf())
      select(0, 7)
      expect(container.querySelector('button[aria-label="Insert a data field (or type {)"]')).toBeNull()
      const handlers = render(fieldOf(), true)
      act(() => button('Insert a data field (or type {)').click())
      expect(handlers.onInsertField).toHaveBeenCalledOnce()
   })

   it('stays away from a chip selected whole and from an open picker', () => {
      render(fieldOf([{ text: 'Dear ' }, fieldChipRun('client.name'), { text: ' and more' }]))
      select(5, 6)
      expect(bar()).toBeNull()
      select(0, 4, { picker: { query: '', active: 0, anchor: { left: 0, top: 0, width: 0, height: 0 } } })
      expect(bar()).toBeNull()
   })
})

describe('the color button', () => {
   const popover = (): HTMLElement | null => document.querySelector<HTMLElement>('.pqc-root')
   const swatchBar = (): string => button('Text color').querySelector<HTMLElement>('[data-format-color-bar]')?.style.background ?? ''
   const inPopover = (text: string): HTMLElement | undefined =>
      Array.from(document.querySelectorAll<HTMLElement>('body > div button')).find(element => element.textContent === text)

   it('sits between Italic and Link and shows the color of the selection', () => {
      render(fieldOf([{ text: 'Go ' }, { text: 'here', color: '#b91c1c' }]))
      select(0, 3)
      expect(Array.from(bar()?.querySelectorAll('button') ?? []).map(element => element.getAttribute('aria-label'))).toEqual(['Bold', 'Italic', 'Text color', 'Link'])
      expect([button('Text color').getAttribute('aria-pressed'), swatchBar()]).toEqual(['false', 'currentcolor'])
      select(3, 7)
      expect([button('Text color').getAttribute('aria-pressed'), swatchBar()]).toEqual(['true', 'rgb(185, 28, 28)'])
   })

   it('offers the accent, and no way back while the words have no color', () => {
      const handlers = render(fieldOf())
      select(0, 7)
      act(() => button('Text color').click())
      expect(popover()).not.toBeNull()
      expect(inPopover('Back to Body')).toBeUndefined()
      act(() => document.querySelector<HTMLElement>('[data-style-accent-choice]')?.click())
      expect(handlers.onColor.mock.calls).toEqual([['accent']])
      expect(popover()).toBeNull()
   })

   it('takes the color off with the name of the block style', () => {
      const handlers = render(fieldOf([{ text: 'Go here', color: '#b91c1c' }]))
      select(0, 7)
      act(() => button('Text color').click())
      act(() => inPopover('Back to Body')?.click())
      expect(handlers.onColor.mock.calls).toEqual([[null]])
   })
   it('names a heading\'s style and shows the heading\'s own color under the words\'', () => {
      const heading = { kind: 'block' as const, id: 'paragraph', type: 'h3' as const, color: '#1d4ed8' as const }
      const field = { ...fieldOf(), document: flowDocument([{ ...heading, richText: [{ text: TEXT, color: '#b91c1c' }] }]) }
      render(field)
      select(0, 7)
      act(() => button('Text color').click())
      expect(inPopover('Back to Heading 2')).toBeDefined()
      render({ ...field, document: flowDocument([{ ...heading, richText: [{ text: TEXT }] }]) })
      expect(document.querySelector<HTMLInputElement>('.pqc-hex-input')?.value).toBe('1d4ed8')
   })

   it('is not offered on the title, whose text carries no marks', () => {
      const title = { kind: 'title' as const, id: 'paragraph', richText: [{ text: TEXT }] }
      render({ ...fieldOf(), target: { ...TARGET, field: { kind: 'title' } }, document: flowDocument([title]) }, true)
      act(() => store.set({ target: { ...TARGET, field: { kind: 'title' } }, selection: { anchor: 0, caret: { offset: 7, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
      expect(Array.from(bar()?.querySelectorAll('button') ?? []).map(element => element.getAttribute('aria-label'))).toEqual(['Insert a data field (or type {)'])
   })
})
