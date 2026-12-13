// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment, useLayoutEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { createTextCaretStore, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { fieldChipRun } from '../lib/inline'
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

function render(field: EditedField, hasFields = false, handlers = { onToggleMark: vi.fn(), onLink: vi.fn(), onInsertField: vi.fn() }): typeof handlers {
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
