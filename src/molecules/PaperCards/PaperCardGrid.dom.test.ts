// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { pickPaper } from '../../lib/typst/paperChoice'
import { PaperCardGrid } from './PaperCardGrid'
import type { Lang } from '../../lib/i18n'
import type { PageShape, PaperChoiceId } from '../../lib/typst/paperCatalog'

// The paper cards: one Tab stop, the ring moved by the keys apart from the choice, Enter or Space picking, the
// Custom row and its fields, and each card drawn in the shape a click on it gives.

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

function Harness({ start, withCustomFields }: { start: PageShape; withCustomFields: boolean }) {
   const [page, setPage] = useState(start)
   useEffect(() => noteShown(page), [page])
   return createElement(PaperCardGrid, {
      page,
      ariaLabel: 'Paper',
      onPick: id => {
         picks.push(id)
         setPage(before => pickPaper(before, id))
      },
      onCustomSide: withCustomFields
         ? (side, millimetres) => setPage(before => typeof before.paper === 'string' ? before : { ...before, paper: { ...before.paper, [side]: millimetres } })
         : undefined,
   })
}

function render(start: PageShape, { lang = 'en', withCustomFields = true }: { lang?: Lang; withCustomFields?: boolean } = {}): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness, { start, withCustomFields }) })))
}

function card(id: PaperChoiceId): HTMLElement {
   const element = container.querySelector<HTMLElement>(`[data-paper-card="${id}"]`)
   if (element === null) throw new Error(`no ${id} card`)
   return element
}

function focusedCard(): string | null {
   return (document.activeElement as HTMLElement | null)?.getAttribute('data-paper-card') ?? null
}

function press(key: string, options: KeyboardEventInit = {}): void {
   const target = document.activeElement ?? card('a4')
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })) })
}

function sheetSize(id: PaperChoiceId): [number, number] {
   const sheet = card(id).querySelector<HTMLElement>('.paper-sheet')
   return [Number.parseFloat(sheet?.style.width ?? ''), Number.parseFloat(sheet?.style.height ?? '')]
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

describe('PaperCardGrid', () => {
   it('draws the four groups, fifteen cards and Custom in its own row, never a native select', () => {
      render({ paper: 'a4', landscape: false })
      expect(container.querySelector('select')).toBeNull()
      expect([...container.querySelectorAll('.paper-group-header')].map(header => header.textContent)).toEqual(['ISO', 'US', 'Presentation', 'Envelopes and cards'])
      expect(container.querySelectorAll('[role="option"]')).toHaveLength(15)
      expect(card('custom').className).toContain('is-custom')
      expect(card('custom').textContent).toContain('Any width and height, from 20 mm to 5000 mm')
      // The cards round to the whole millimetre for room, under one line naming the unit.
      expect(card('us-letter').textContent).toBe('Letter216 x 279')
      expect(container.querySelector('.paper-sizes-in')?.textContent).toBe('Sizes in millimetres')
   })

   it('is one Tab stop, the chosen card, which alone wears the choice', () => {
      render({ paper: 'us-legal', landscape: false })
      const stops = [...container.querySelectorAll('[role="option"]')].filter(option => option.getAttribute('tabindex') === '0')
      expect(stops.map(option => option.getAttribute('data-paper-card'))).toEqual(['us-legal'])
      expect([...container.querySelectorAll('[aria-selected="true"]')].map(option => option.getAttribute('data-paper-card'))).toEqual(['us-legal'])
      expect(card('us-legal').querySelector('.paper-card-check')).not.toBeNull()
   })

   it('moves the ring with the arrows, Home and End, without picking', () => {
      render({ paper: 'a4', landscape: false })
      act(() => card('a4').focus())
      press('ArrowRight')
      expect(focusedCard()).toBe('a5')
      press('ArrowDown')
      expect(focusedCard()).toBe('us-tabloid')
      press('ArrowDown')
      press('ArrowDown')
      expect(focusedCard()).toBe('custom')
      press('ArrowUp')
      expect(focusedCard()).toBe('dl')
      press('End')
      expect(focusedCard()).toBe('custom')
      press('Home')
      expect(focusedCard()).toBe('a3')
      expect(card('a3').getAttribute('tabindex')).toBe('0')
      expect(card('a4').getAttribute('tabindex')).toBe('-1')
      expect(picks).toEqual([])
      expect(current).toEqual({ paper: 'a4', landscape: false })
   })

   it('jumps by type-ahead, a repeated letter cycling, and picks on Enter or Space', () => {
      render({ paper: 'a4', landscape: false })
      act(() => card('a4').focus())
      press('b')
      expect(focusedCard()).toBe('iso-b5')
      press('b')
      expect(focusedCard()).toBe('eu-business-card')
      expect(card('a4').getAttribute('aria-selected')).toBe('true')
      press('Enter')
      expect(picks).toEqual(['eu-business-card'])
      expect(current).toEqual({ paper: 'eu-business-card', landscape: true })
      press('ArrowLeft')
      press(' ')
      expect(current).toEqual({ paper: 'iso-c5', landscape: true })
   })

   it('lets Escape and Ctrl+Enter reach the dialog around it', () => {
      render({ paper: 'a4', landscape: false })
      act(() => card('a4').focus())
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      act(() => { card('a4').dispatchEvent(escape) })
      expect(escape.defaultPrevented).toBe(false)
      press('Enter', { ctrlKey: true })
      expect(picks).toEqual([])
   })

   it('draws every card in the shape a click gives, at one scale', () => {
      render({ paper: 'a4', landscape: true })
      const [a3Width, a3Height] = sheetSize('a3')
      expect(a3Width).toBeGreaterThan(a3Height)
      const [slideWidth, slideHeight] = sheetSize('presentation-16-9')
      expect(slideWidth).toBeGreaterThan(slideHeight)
      expect(card('a3').textContent).toContain('420 x 297')
      // Tabloid, the longest sheet, spans 46 px; A4 is drawn at the same scale.
      expect(sheetSize('us-tabloid')[0]).toBeCloseTo(46, 0)
      expect(sheetSize('a4')[0] / sheetSize('us-tabloid')[0]).toBeCloseTo(297 / 431.8, 2)
   })

   it('opens Custom\'s fields under the grid when picked, filled from the page and Width focused', () => {
      render({ paper: 'a4', landscape: true })
      act(() => card('custom').click())
      expect(current.paper).toEqual({ width: 297, height: 210 })
      const fields = container.querySelector('[data-paper-custom]')
      expect(fields?.textContent).toContain('Custom size')
      expect(fields?.textContent).toContain('20 mm to 5000 mm')
      const width = document.activeElement as HTMLInputElement
      expect(width.getAttribute('aria-label')).toBe('Custom size: Width')
      expect(width.value).toBe('297')
      expect(card('custom').textContent).toContain('297 x 210')
   })

   it('leaves Custom\'s fields to the host when it does not take its sides', () => {
      render({ paper: { width: 170, height: 240 }, landscape: false }, { withCustomFields: false })
      expect(container.querySelector('[data-paper-custom]')).toBeNull()
      expect(card('custom').getAttribute('aria-selected')).toBe('true')
   })

   it('names the papers and writes sizes the French way', () => {
      render({ paper: 'us-letter', landscape: false }, { lang: 'fr' })
      expect(card('us-letter').textContent).toBe('Letter216 x 279')
      expect(container.querySelector('.paper-sizes-in')?.textContent).toBe('Tailles en millimètres')
      expect([...container.querySelectorAll('.paper-group-header')].map(header => header.textContent)).toEqual(['ISO', 'US', 'Présentation', 'Enveloppes et cartes'])
      expect(card('custom').textContent).toContain('Personnalisé')
   })
})
