// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { QuoteBlock } from './QuoteBlock'
import { LangProvider } from '../../../contexts/LangContext'
import type { Block } from '../../../types'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

const QUOTE: Block = {
   id: 'quote', type: 'quote',
   richText: [{ text: 'The passage.' }],
   richAttribution: [{ text: 'The source' }],
}

let latest: Block = QUOTE

/** The block as the document keeps it: every patch merges into it, like commitActiveEdit does. */
function Harness({ first, readOnly }: { first: Block; readOnly?: boolean }) {
   const [block, setBlock] = useState<Block>(first)
   useEffect(() => { latest = block }, [block])
   return createElement(QuoteBlock, { block, readOnly, patch: partial => setBlock(current => ({ ...current, ...partial })) })
}

function mount(first: Block, readOnly = false): void {
   const noop = () => {}
   act(() => root.render(createElement(LangProvider, {
      lang: 'en', setLang: noop,
      children: createElement(Harness, { first, readOnly }),
   })))
}

const passage = () => host.querySelector<HTMLElement>('blockquote')
const source = () => host.querySelector<HTMLElement>('figcaption [contenteditable]')

/** Types into an editable the way the page does: focus, change its content, blur to commit. */
function typeInto(element: HTMLElement, text: string): void {
   act(() => { element.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); element.focus() })
   act(() => { element.textContent = text })
   act(() => { element.blur() })
}

describe('QuoteBlock editing', () => {
   it('renders the passage and the source as editable fields', () => {
      mount(QUOTE)
      expect(passage()?.getAttribute('contenteditable')).toBe('true')
      expect(passage()?.textContent).toBe('The passage.')
      expect(source()?.getAttribute('contenteditable')).toBe('true')
      expect(source()?.textContent).toBe('The source')
   })

   it('commits an edited passage and leaves the source alone', () => {
      mount(QUOTE)
      typeInto(passage()!, 'Another passage.')
      expect(latest.richText).toEqual([{ text: 'Another passage.' }])
      expect(latest.richAttribution).toEqual([{ text: 'The source' }])
   })

   it('commits an edited source and leaves the passage alone', () => {
      mount(QUOTE)
      typeInto(source()!, 'New source')
      expect(latest.richAttribution).toEqual([{ text: 'New source' }])
      expect(latest.richText).toEqual([{ text: 'The passage.' }])
   })

   it('removes the source field when the source is cleared', () => {
      mount(QUOTE)
      typeInto(source()!, '')
      expect(latest.richAttribution).toBeUndefined()
      expect(latest.richText).toEqual([{ text: 'The passage.' }])
   })

   it('shows an empty source field with its placeholder while editing, and commits a first source', () => {
      mount({ id: 'quote', type: 'quote', richText: [{ text: 'Only a passage.' }] })
      expect(source()?.getAttribute('data-placeholder')).toBe('Author or source (optional)')
      typeInto(source()!, 'Someone')
      expect(latest.richAttribution).toEqual([{ text: 'Someone' }])
   })

   it('marks an empty source line so it shows only while the quote has focus, keeping the export height at rest', () => {
      mount({ id: 'quote', type: 'quote', richText: [{ text: 'Only a passage.' }] })
      expect(host.querySelector('figcaption')?.classList.contains('is-empty')).toBe(true)
      typeInto(source()!, 'Someone')
      expect(host.querySelector('figcaption')?.classList.contains('is-empty')).toBe(false)
   })
})

describe('QuoteBlock read-only', () => {
   it('renders both fields as plain text with no editable element', () => {
      mount(QUOTE, true)
      expect(host.querySelector('[contenteditable]')).toBeNull()
      expect(passage()?.textContent).toBe('The passage.')
      expect(host.querySelector('figcaption')?.textContent).toBe('The source')
   })

   it('draws no source line when the quote has none', () => {
      mount({ id: 'quote', type: 'quote', richText: [{ text: 'Only a passage.' }] }, true)
      expect(host.querySelector('figcaption')).toBeNull()
   })
})
