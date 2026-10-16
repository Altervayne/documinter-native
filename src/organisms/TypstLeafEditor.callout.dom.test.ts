// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { translations } from '../lib/i18n'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { CalloutBlock } from './WysiwygArea/blocks/CalloutBlock'
import { TypstLeafEditor } from './TypstLeafEditor'
import type { Block } from '../types'

// A callout's style and color live in two places: the Documint editor's block keeps its picker (the four styles and
// Custom color), and the Typst callout window shows the text alone, its style and color being set in the Block panel.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en

let container: HTMLDivElement
let root: Root

function lang(child: ReturnType<typeof createElement>): ReturnType<typeof createElement> {
   return createElement(LangProvider, { lang: 'en', setLang: () => {}, children: child })
}

function pickerButtons(): string[] {
   return Array.from(document.body.querySelectorAll('button')).map(button => button.getAttribute('aria-label') ?? button.textContent ?? '')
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

describe('the callout block\'s style picker', () => {
   const block: Block = { id: 'note', type: 'callout', richText: [{ text: 'Offer' }], style: 'warning' }

   it('shows in a Documint document: the four styles and Custom color', () => {
      act(() => root.render(lang(createElement(CalloutBlock, { block, patch: () => {} }))))
      expect(pickerButtons()).toEqual(expect.arrayContaining(['info', 'valid', 'warning', 'danger', en.calloutCustomColor]))
   })

   it('is hidden by the switch a Typst document sets', () => {
      act(() => root.render(lang(createElement(CalloutBlock, { block, patch: () => {}, hideStylePicker: true }))))
      expect(pickerButtons()).not.toContain('info')
      expect(pickerButtons()).not.toContain(en.calloutCustomColor)
      expect(document.body.textContent).toContain('Offer')
   })
})

describe('the Typst callout window', () => {
   it('shows the callout\'s text and no style or color picker', () => {
      const typst = flowDocument([leaf('note', 'callout', { richText: [{ text: 'Offer' }], style: 'info' })])
      const editing = {
         document: typst,
         editor: { nodeId: 'note', anchorRect: new DOMRect(10, 10, 100, 30) },
         commit: () => [],
         closeEditor: () => {},
         templateMode: null,
      } as unknown as TypstEditing
      act(() => root.render(lang(createElement(TypstEditingProvider, { value: editing, children: createElement(TypstLeafEditor) }))))
      expect(document.body.textContent).toContain('Offer')
      expect(pickerButtons()).not.toContain('info')
      expect(pickerButtons()).not.toContain('warning')
      expect(pickerButtons()).not.toContain(en.calloutCustomColor)
    })
})
