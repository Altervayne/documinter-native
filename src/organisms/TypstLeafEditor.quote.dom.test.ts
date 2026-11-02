// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { translations } from '../lib/i18n'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { TypstLeafEditor } from './TypstLeafEditor'

// The Typst quote window is the Documint quote on the page: the passage and the source line, with no style or
// color of its own to pick.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en

let container: HTMLDivElement
let root: Root

function lang(child: ReturnType<typeof createElement>): ReturnType<typeof createElement> {
   return createElement(LangProvider, { lang: 'en', setLang: () => {}, children: child })
}

function open(quote: ReturnType<typeof leaf>): void {
   const editing = {
      document: flowDocument([quote]),
      editor: { nodeId: 'quote', anchorRect: new DOMRect(10, 10, 100, 30) },
      commit: () => [],
      closeEditor: () => {},
      templateMode: null,
   } as unknown as TypstEditing
   act(() => root.render(lang(createElement(TypstEditingProvider, { value: editing, children: createElement(TypstLeafEditor) }))))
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
   document.body.innerHTML = ''
})

describe('the Typst quote window', () => {
   it('shows the passage and the source as two editable fields', () => {
      open(leaf('quote', 'quote', { richText: [{ text: 'The passage.' }], richAttribution: [{ text: 'The source' }] }))
      const figure = document.body.querySelector('figure.doc-quote')
      expect(figure).not.toBeNull()
      expect(figure?.querySelector('blockquote')?.textContent).toBe('The passage.')
      expect(figure?.querySelector('figcaption [contenteditable]')?.textContent).toBe('The source')
   })

   it('offers the empty source line with its placeholder while the quote has no source', () => {
      open(leaf('quote', 'quote', { richText: [{ text: 'The passage.' }] }))
      const source = document.body.querySelector('figcaption [contenteditable]')
      expect(source?.getAttribute('data-placeholder')).toBe(en.quoteSourcePlaceholder)
   })
})
