// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import type { Lang } from '../lib/i18n'
import type { RawStubView } from '../lib/typst/rawQuarantine'
import { TypstQuarantineFrame } from './TypstQuarantineFrame'

// A raw node in error is an empty stub; its label sits in chrome by the room the stub has.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const TALL = { left: 10, top: 100, width: 300, height: 120 }
const SHORT = { left: 10, top: 100, width: 300, height: 24 }

const SYNTAX: RawStubView = { title: 'Raw Typst error - line 3', detail: 'unclosed delimiter', isPageEffect: false, canReplace: false, isFocused: false, firstPage: 0 }
const PAGE_BREAK: RawStubView = { ...SYNTAX, detail: 'Page breaks belong to the flow: use a Page break block.', isPageEffect: true, canReplace: true }

let container: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
})

interface Drawn {
   box?:       typeof TALL
   raw:        RawStubView
   pageIndex?: number
   lang?:      Lang
}

function draw({ box = TALL, raw, pageIndex = 0, lang = 'en' }: Drawn) {
   const onGoToError = vi.fn()
   const onReplacePageBreak = vi.fn()
   const frame = createElement(TypstQuarantineFrame, { box, state: 'error', onGoToError, raw, pageIndex, onReplacePageBreak })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: frame })))
   return { onGoToError, onReplacePageBreak }
}

function buttonNamed(name: string): HTMLButtonElement | undefined {
   return Array.from(container.querySelectorAll('button')).find(button => button.textContent === name)
}

describe('the label of a raw stub', () => {
   it('is one line with the line number, the compiler\'s words and Go to error on a tall stub', () => {
      const { onGoToError } = draw({ raw: SYNTAX })
      expect(container.querySelector('[data-raw-stub]')).not.toBeNull()
      expect(container.textContent).toBe('Raw Typst error - line 3: unclosed delimiterGo to error')
      act(() => buttonNamed('Go to error')?.click())
      expect(onGoToError).toHaveBeenCalledTimes(1)
   })

   it('hangs above the frame as a tab on a stub too short to hold it, without the compiler\'s words', () => {
      draw({ box: SHORT, raw: SYNTAX })
      const tab = container.querySelector('.-translate-y-full')
      expect(tab?.textContent).toBe('Raw Typst error - line 3Go to error')
      expect(tab?.className).toContain('-top-[3px]')
   })

   it('is a card with the app\'s sentence and Replace for a page break, Replace first', () => {
      const { onReplacePageBreak, onGoToError } = draw({ raw: PAGE_BREAK })
      expect(container.textContent).toBe('Raw Typst error - line 3Page breaks belong to the flow: use a Page break block.Replace with Page break blockGo to error')
      act(() => buttonNamed('Replace with Page break block')?.click())
      expect(onReplacePageBreak).toHaveBeenCalledTimes(1)
      expect(onGoToError).not.toHaveBeenCalled()
   })

   it('has no Replace when the page cannot stay the same, only the sentence and Go to error', () => {
      draw({ raw: { ...PAGE_BREAK, canReplace: false } })
      expect(buttonNamed('Replace with Page break block')).toBeUndefined()
      expect(container.textContent).toContain('Page breaks belong to the flow')
      expect(buttonNamed('Go to error')).toBeDefined()
   })

   it('shows the code-around sentence with no Replace when code on both sides keeps the break in place', () => {
      draw({ raw: { ...PAGE_BREAK, detail: 'Move the code before or after the page break out of this block, then replace it with a Page break block.', canReplace: false } })
      expect(container.textContent).toContain('Move the code before or after the page break out of this block')
      expect(buttonNamed('Replace with Page break block')).toBeUndefined()
   })

   it('names Pro as where the source is edited in Focused, on a tall stub and on a tab', () => {
      draw({ raw: { ...SYNTAX, isFocused: true } })
      expect(container.textContent).toBe('Raw Typst error - line 3: unclosed delimiterEdited in Pro density.Go to error')
      draw({ box: SHORT, raw: { ...SYNTAX, isFocused: true } })
      expect(container.textContent).toBe('Raw Typst error - line 3: Edited in Pro densityGo to error')
   })

   it('tags a piece on a later page as the continuation, with no buttons', () => {
      draw({ raw: { ...SYNTAX, firstPage: 0 }, pageIndex: 1 })
      expect(container.textContent).toBe('Continued')
      expect(container.querySelector('button')).toBeNull()
   })

   it('is worded in French with its accents and spacing', () => {
      draw({ raw: { ...SYNTAX, title: 'Erreur (Typst brut) - ligne 3', isFocused: true }, lang: 'fr' })
      expect(container.textContent).toBe('Erreur (Typst brut) - ligne 3 : unclosed delimiterModifié en densité Pro.Aller à l\'erreur')
   })

   it('draws only the Go to error button over an error panel, as before', () => {
      const frame = createElement(TypstQuarantineFrame, { box: TALL, state: 'error', onGoToError: () => {} })
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: frame })))
      expect(container.querySelector('[data-raw-stub]')).toBeNull()
      expect(container.textContent).toBe('Go to error')
   })
})
