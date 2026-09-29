// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { pickPaper } from '../../lib/typst/paperChoice'
import { PaperPicker } from './PaperPicker'
import type { PageShape, PaperChoiceId } from '../../lib/typst/paperCatalog'

// The template settings' paper field: the compact trigger and the cards in a popover. Keys open it on the chosen
// card, a pick or Escape closes it and gives the focus back, Custom leaves the focus to the host, a press outside
// closes it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let current: PageShape
let picks: PaperChoiceId[]

/** The page the harness shows, kept for the assertions. */
function noteShown(page: PageShape): void {
   current = page
}

function Harness() {
   const [page, setPage] = useState<PageShape>({ paper: 'a4', landscape: false })
   useEffect(() => noteShown(page), [page])
   return createElement(PaperPicker, {
      page,
      ariaLabel: 'Paper',
      onPick: id => {
         picks.push(id)
         setPage(before => pickPaper(before, id))
      },
   })
}

function render(): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
}

function trigger(): HTMLButtonElement {
   const element = container.querySelector<HTMLButtonElement>('.paper-trigger')
   if (element === null) throw new Error('no trigger')
   return element
}

function popover(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('.paper-popover')
}

function card(id: PaperChoiceId): HTMLElement {
   const element = document.body.querySelector<HTMLElement>(`[data-paper-card="${id}"]`)
   if (element === null) throw new Error(`no ${id} card`)
   return element
}

function press(target: Element, key: string): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
   act(() => { target.dispatchEvent(event) })
   return event
}

function focusedCard(): string | null {
   return (document.activeElement as HTMLElement | null)?.getAttribute('data-paper-card') ?? null
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   picks = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('PaperPicker', () => {
   it('shows the page\'s silhouette, its paper and its size on the trigger', () => {
      render()
      expect(trigger().textContent).toBe('A4210 x 297 mm')
      expect(trigger().querySelector('.paper-sheet')).not.toBeNull()
      expect(trigger().getAttribute('aria-haspopup')).toBe('listbox')
      expect(trigger().getAttribute('aria-expanded')).toBe('false')
      expect(popover()).toBeNull()
   })

   it('opens on Enter, Space or Down with the focus on the chosen card', () => {
      for (const key of ['Enter', ' ', 'ArrowDown']) {
         render()
         act(() => trigger().focus())
         press(trigger(), key)
         expect(popover()).not.toBeNull()
         expect(trigger().getAttribute('aria-expanded')).toBe('true')
         expect(focusedCard()).toBe('a4')
         press(document.activeElement as Element, 'Escape')
      }
   })

   it('picks with the keys, closes and gives the focus back to the trigger', () => {
      render()
      act(() => trigger().focus())
      press(trigger(), 'Enter')
      press(document.activeElement as Element, 'End')
      press(document.activeElement as Element, 'ArrowUp')
      press(document.activeElement as Element, 'ArrowRight')
      expect(focusedCard()).toBe('presentation-4-3')
      press(document.activeElement as Element, 'Enter')
      expect(picks).toEqual(['presentation-4-3'])
      expect(current).toEqual({ paper: 'presentation-4-3', landscape: true })
      expect(popover()).toBeNull()
      expect(document.activeElement).toBe(trigger())
      expect(trigger().textContent).toBe('Slide 4:3280 x 210 mm')
   })

   it('closes on Escape without it reaching template mode, the focus back on the trigger', () => {
      render()
      let windowSaw = false
      const listener = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) windowSaw = true }
      window.addEventListener('keydown', listener)
      act(() => trigger().click())
      expect(focusedCard()).toBe('a4')
      const escape = press(document.activeElement as Element, 'Escape')
      window.removeEventListener('keydown', listener)
      expect(escape.defaultPrevented).toBe(true)
      expect(windowSaw).toBe(false)
      expect(popover()).toBeNull()
      expect(document.activeElement).toBe(trigger())
      expect(picks).toEqual([])
   })

   it('closes on a click on a card, and on Custom leaves the focus to the host', () => {
      render()
      act(() => trigger().click())
      act(() => card('a5').click())
      expect(current.paper).toBe('a5')
      expect(popover()).toBeNull()
      act(() => trigger().click())
      act(() => card('custom').click())
      expect(current.paper).toEqual({ width: 148, height: 210 })
      expect(popover()).toBeNull()
      expect(document.activeElement).not.toBe(trigger())
      expect(trigger().textContent).toBe('Custom148 x 210 mm')
   })

   it('closes on a press outside, and toggles on the trigger', () => {
      render()
      act(() => trigger().click())
      act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
      expect(popover()).toBeNull()
      act(() => trigger().click())
      expect(popover()).not.toBeNull()
      act(() => trigger().click())
      expect(popover()).toBeNull()
   })
})
