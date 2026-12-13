// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment, useLayoutEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { createTextCaretStore, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { updateLeaf } from '../lib/typst/model/operations'
import { createPageHostStore, type PageHostStore } from '../lib/typst/pageHosts'
import { TypstKindLabel } from './TypstKindLabel'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { TypstDocument } from '../lib/typst/model/types'

// The kind label of a paragraph typed in, whose box sits at x 60, y 100 on page 0 drawn at scale 2.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const REGIONS: ClickRegion[] = [{ id: 'paragraph', page: 0, x: 60, y: 100, width: 400, height: 24 }]

function fieldOf(document: TypstDocument): EditedField {
   return { target: { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }, key: 'body', modelText: 'Bonjour monde', shownText: 'Bonjour monde', fields: [], defaultPage: 0, document }
}

let container: HTMLDivElement
let root: Root
let store: TextCaretStore
let hosts: PageHostStore

function Page() {
   const [element, setElement] = useState<HTMLDivElement | null>(null)
   useLayoutEffect(() => {
      if (element === null) return
      hosts.set(0, { element, scale: 2 })
      return () => hosts.remove(0, element)
   }, [element])
   return createElement('div', { ref: setElement, 'data-page-index': 0 })
}

function render(document: TypstDocument, lang: 'en' | 'fr' = 'en'): { onSelectBlock: () => void; onTurnInto: (kind: string) => void } {
   const handlers = { onSelectBlock: vi.fn(), onTurnInto: vi.fn() }
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children:
      createElement(Fragment, null, createElement(Page), createElement(TypstKindLabel, { store, field: fieldOf(document), hosts, regions: REGIONS, ...handlers })) })))
   return handlers
}

function label(): HTMLButtonElement | null {
   return container.querySelector<HTMLButtonElement>('[data-typst-kind-label]')
}

function openMenu(): void {
   act(() => label()?.click())
}

function row(text: string): HTMLElement {
   const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')].find(element => element.textContent?.includes(text))
   if (found === undefined) throw new Error(`No row ${text}`)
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
   document.body.innerHTML = ''
})

describe('the kind label', () => {
   it('names the kind in the left margin beside the block, at the page scale', () => {
      render(buildTypstFixture())
      expect(label()?.textContent).toBe('Paragraph')
      expect(label()?.style.left).toBe('112px')
      expect(label()?.style.top).toBe('200px')
      expect(label()?.title).toBe('Paragraph: turn into another kind, or select the block')
   })

   it('opens a menu: Select block, then Turn into the other text kinds, the current one checked', () => {
      const handlers = render(buildTypstFixture())
      openMenu()
      expect(document.body.textContent).toContain('Turn into')
      for (const kind of ['Paragraph', 'Heading', 'Quote', 'Callout', 'List']) row(kind)
      act(() => row('Heading').click())
      expect(handlers.onTurnInto).toHaveBeenCalledWith('heading')
      openMenu()
      act(() => row('Select block').click())
      expect(handlers.onSelectBlock).toHaveBeenCalledOnce()
   })

   it('names a slot by its label and offers no Turn into on it', () => {
      render(updateLeaf(buildTypstFixture(), 'paragraph', { slot: { label: 'Objet', placeholder: '' } }).document, 'fr')
      expect(label()?.textContent).toBe('Objet')
      openMenu()
      row('S\u00e9lectionner le bloc')
      expect(document.body.textContent).not.toContain('Transformer en')
   })
})
