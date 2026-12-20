// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import type { ReadOnlyReason } from '../../lib/blockClipboard/menuState'
import { LangProvider } from '../../contexts/LangContext'
import { BLOCKS_CATEGORY_CHOICE } from '../../lib/panelSettings'
import { DocumintBlocksPanel } from './index'

// The Documint Blocks catalog: its cards, search and chips, and how it reads on a read-only tab.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function mount(readOnly: ReadOnlyReason | null = null, lang: 'en' | 'fr' = 'en'): void {
   root = createRoot(container)
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {}, children: createElement(DocumintBlocksPanel, { readOnly }),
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

function cardNames(): string[] {
   return Array.from(container.querySelectorAll('.grid > button')).map(element => element.querySelector('span.font-semibold')?.textContent ?? '')
}

function typeSearch(value: string): void {
   const input = container.querySelector('input') as HTMLInputElement
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      setter?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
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

describe('the Documint Blocks panel', () => {
   it('shows the 15 cards in catalog order, with no Heading 2', () => {
      mount()
      expect(cardNames()).toEqual([
         'Paragraph', 'Heading 3', 'Heading 4', 'Callout', 'Quote', 'List', 'Checklist', 'Two columns', 'Divider', 'Image', 'Table', 'Chart', 'Diagram', 'Code block', 'Math',
      ])
      expect(container.querySelector('[data-catalog]')).not.toBeNull()
   })

   it('offers the chips All, Text, Layout, Media and Advanced, with no Shapes', () => {
      mount()
      const chips = Array.from(container.querySelectorAll('[role="group"] button[aria-pressed]')).map(element => element.textContent)
      expect(chips).toEqual(['All', 'Text', 'Layout', 'Media', 'Advanced'])
      act(() => chip('Layout').click())
      expect(cardNames()).toEqual(['Two columns', 'Divider'])
   })

   it('reads a stored Shapes category as All', () => {
      localStorage.setItem(BLOCKS_CATEGORY_CHOICE.key, JSON.stringify('shapes'))
      mount()
      expect(pressedChips()).toEqual(['All'])
      expect(cardNames()).toHaveLength(15)
   })

   it('searches the name and the description, and says so when nothing matches', () => {
      mount()
      typeSearch('tab')
      expect(cardNames()).toEqual(['Table'])
      typeSearch('gantt')
      expect(container.textContent).toContain('No block matches "gantt".')
      act(() => chip('Media').click())
      expect(container.textContent).toContain('No block matches "gantt" in Media.')
   })

   it('searches French names without the accents', () => {
      mount(null, 'fr')
      typeSearch('equation')
      expect(cardNames()).toEqual(['Formule'])
      typeSearch('encadre')
      expect(cardNames()).toEqual(['Encadré'])
   })

   it('leaves the cards enabled and the note out on an editable tab', () => {
      mount()
      expect(container.querySelectorAll('[aria-disabled="true"]')).toHaveLength(0)
      expect(container.textContent).not.toContain('cannot be added')
   })

   it('disables every card and gives the reason on a preview tab, keeping the descriptions', () => {
      mount('preview')
      expect(container.querySelectorAll('.grid > [aria-disabled="true"]')).toHaveLength(15)
      expect(container.textContent).toContain('Blocks cannot be added while previewing.')
      expect(container.textContent).toContain('Rich text')
   })

   it('names a recovery copy as the reason', () => {
      mount('recoveryCopy')
      expect(container.textContent).toContain('Blocks cannot be added to a recovery copy.')
   })

   it('lets neither a click nor a pointer press on a disabled card do anything', () => {
      mount('preview')
      const card = container.querySelector('.grid > button') as HTMLButtonElement
      act(() => {
         card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }))
         card.click()
      })
      expect(container.querySelectorAll('.grid > [aria-disabled="true"]')).toHaveLength(15)
      expect(document.body.querySelector('.drag-funnel')).toBeNull()
   })
})
