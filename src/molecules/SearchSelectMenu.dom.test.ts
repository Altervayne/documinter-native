// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { SearchSelectMenu, type SearchSelectOption } from './SearchSelectMenu'
import { filterSearchOptions } from '../lib/foldForSearch'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

type Anchor = 'intro' | 'resume' | 'cafe' | 'closing'

const ANCHORS: SearchSelectOption<Anchor>[] = [
   { value: 'intro',   label: 'Introduction, #intro' },
   { value: 'resume',  label: 'Résumé of the year, #resume' },
   { value: 'cafe',    label: 'Café menu, #cafe' },
   { value: 'closing', label: 'Closing words, #closing' },
]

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
})

function render(value: Anchor | null, onChange: (value: Anchor) => void = () => {}): void {
   act(() => root.render(createElement(SearchSelectMenu<Anchor>, {
      options: ANCHORS, value, onChange, ariaLabel: 'Linked element', searchPlaceholder: 'Search elements', noMatch: 'No element matches "{query}".',
   })))
}

const trigger = () => container.querySelector<HTMLButtonElement>('button')!
const searchInput = () => document.querySelector<HTMLInputElement>('input[type="text"]')
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const rowLabels = () => rows().map(row => row.textContent)

function open(): void {
   act(() => { trigger().click() })
}

function type(text: string): void {
   const input = searchInput()!
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
   act(() => {
      setter.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function press(key: string): void {
   act(() => { searchInput()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}

describe('filterSearchOptions', () => {
   it('ignores accents and letter case, in the query and in the label', () => {
      expect(filterSearchOptions(ANCHORS, 'resume').map(option => option.value)).toEqual(['resume'])
      expect(filterSearchOptions(ANCHORS, 'RÉSUMÉ').map(option => option.value)).toEqual(['resume'])
      expect(filterSearchOptions(ANCHORS, 'cafe').map(option => option.value)).toEqual(['cafe'])
      expect(filterSearchOptions(ANCHORS, 'café').map(option => option.value)).toEqual(['cafe'])
   })

   it('keeps every option for an empty query and drops them all for no match', () => {
      expect(filterSearchOptions(ANCHORS, '  ')).toHaveLength(4)
      expect(filterSearchOptions(ANCHORS, 'zzz')).toEqual([])
   })
})

describe('SearchSelectMenu', () => {
   it('is an app-drawn combobox with a search popover, never a native select', () => {
      render('cafe')
      expect(container.querySelector('select')).toBeNull()
      expect(trigger().getAttribute('role')).toBe('combobox')
      expect(trigger().textContent).toBe('Café menu, #cafe')
      expect(searchInput()).toBeNull()
      open()
      expect(searchInput()).not.toBeNull()
      expect(trigger().getAttribute('aria-expanded')).toBe('true')
   })

   it('portals the popover to the popover layer above the panels', () => {
      render(null)
      open()
      const popover = document.querySelector<HTMLElement>('[data-search-select]')!
      expect(popover.parentElement).toBe(document.body)
      expect(popover.className).toContain('z-[9999]')
   })

   it('moves the focus to the search line and opens on the chosen option', () => {
      render('resume')
      open()
      expect(document.activeElement).toBe(searchInput())
      // The chosen option is both lit and selected: the selected tint, deeper while lit.
      expect(rows().findIndex(row => row.classList.contains('bg-selected-hover'))).toBe(1)
      expect(rows()[1].getAttribute('aria-selected')).toBe('true')
      expect(rows()[1].classList.contains('bg-hover')).toBe(false)
   })

   it('filters as it is typed, so a search without accents finds the accented name', () => {
      render(null)
      open()
      expect(rows()).toHaveLength(4)
      type('resume')
      expect(rowLabels()).toEqual(['Résumé of the year, #resume'])
      type('#c')
      expect(rowLabels()).toEqual(['Café menu, #cafe', 'Closing words, #closing'])
   })

   it('says so when nothing matches', () => {
      render(null)
      open()
      type('zzz')
      expect(rows()).toHaveLength(0)
      expect(document.querySelector('[data-search-no-match]')?.textContent).toBe('No element matches "zzz".')
   })

   it('walks the list with the arrows, wrapping, and jumps with Home and End', () => {
      render(null)
      open()
      const activeIndex = () => rows().findIndex(row => row.classList.contains('bg-hover'))
      expect(activeIndex()).toBe(0)
      press('ArrowDown')
      expect(activeIndex()).toBe(1)
      press('ArrowUp')
      press('ArrowUp')
      expect(activeIndex()).toBe(3)
      press('Home')
      expect(activeIndex()).toBe(0)
      press('End')
      expect(activeIndex()).toBe(3)
      expect(searchInput()?.getAttribute('aria-activedescendant')).toBe(rows()[3].id)
   })

   it('picks the active row with Enter and closes', () => {
      const onChange = vi.fn()
      render(null, onChange)
      open()
      type('clos')
      press('Enter')
      expect(onChange).toHaveBeenCalledWith('closing')
      expect(searchInput()).toBeNull()
   })

   it('picks the clicked row', () => {
      const onChange = vi.fn()
      render(null, onChange)
      open()
      act(() => { rows()[2].click() })
      expect(onChange).toHaveBeenCalledWith('cafe')
      expect(searchInput()).toBeNull()
   })

   it('closes on Escape without picking, hands the focus back, and keeps the Escape from the window behind', () => {
      const onChange = vi.fn()
      const outer = vi.fn()
      document.addEventListener('keydown', outer)
      render(null, onChange)
      open()
      press('Escape')
      document.removeEventListener('keydown', outer)
      expect(onChange).not.toHaveBeenCalled()
      expect(searchInput()).toBeNull()
      expect(document.activeElement).toBe(trigger())
      expect(outer).not.toHaveBeenCalled()
   })

   it('closes on a press outside', () => {
      render(null)
      open()
      act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
      expect(searchInput()).toBeNull()
   })

   it('opens from the keyboard with the arrow on the trigger', () => {
      render(null)
      act(() => { trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })) })
      expect(searchInput()).not.toBeNull()
   })
})
