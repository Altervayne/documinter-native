// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { TypstBlocksPanel } from './index'
import { flowDocument } from '../../lib/typst/emitTestDocuments'
import { BLOCKS_CATEGORY_CHOICE } from '../../lib/panelSettings'

// The Blocks catalog keeps its category across sessions: a chip picked before the panel goes away is the one
// pressed when it comes back, and a bad stored category shows All.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function mount(): void {
   const editing = { document: flowDocument([]), selectedId: null, templateMode: null } as unknown as TypstEditing
   root = createRoot(container)
   act(() => root.render(createElement(LangProvider, {
      lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children: createElement(TypstEditingProvider, { value: editing, children: createElement(TypstBlocksPanel) }) }),
   })))
}

function chip(label: string): HTMLButtonElement {
   const button = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="group"] button[aria-pressed]')).find(element => element.textContent === label)
   if (button === undefined) throw new Error(`no ${label} chip`)
   return button
}

function pressedChips(): string[] {
   return Array.from(container.querySelectorAll('[role="group"] button[aria-pressed="true"]')).map(element => element.textContent ?? '')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   localStorage.clear()
})

describe('the Blocks catalog category', () => {
   it('comes back as it was left', () => {
      mount()
      expect(pressedChips()).toEqual(['All'])
      act(() => chip('Layout').click())
      act(() => root.unmount())
      mount()
      expect(pressedChips()).toEqual(['Layout'])
   })

   it('offers a Shapes chip after Media and before Advanced that lists the five shape cards, the Path card and the Library card', () => {
      mount()
      const chips = Array.from(container.querySelectorAll('[role="group"] button[aria-pressed]')).map(element => element.textContent)
      expect(chips).toEqual(['All', 'Text', 'Layout', 'Media', 'Shapes', 'Advanced'])
      act(() => chip('Shapes').click())
      expect(pressedChips()).toEqual(['Shapes'])
      const cards = Array.from(container.querySelectorAll('button[title$="Drag onto the page."]')).map(element => element.querySelector('span.font-semibold')?.textContent)
      expect(cards).toEqual(['Rectangle', 'Ellipse', 'Line', 'Polygon', 'Star'])
      // The Path card and the Library card follow them, and drag nowhere.
      expect(container.querySelectorAll('.preview-shapes')).toHaveLength(7)
      // The line's miniature carries its two end handles, the Path card's its two ends.
      expect(container.querySelectorAll('.preview-shape-handle')).toHaveLength(4)
   })

   it('comes back on Shapes after a restart', () => {
      mount()
      act(() => chip('Shapes').click())
      act(() => root.unmount())
      mount()
      expect(pressedChips()).toEqual(['Shapes'])
   })

   it('shows All when the stored category is not one', () => {
      localStorage.setItem(BLOCKS_CATEGORY_CHOICE.key, JSON.stringify('gadgets'))
      mount()
      expect(pressedChips()).toEqual(['All'])
   })
})
