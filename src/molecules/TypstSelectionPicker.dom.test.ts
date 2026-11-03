// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstSelectionPicker } from './TypstSelectionPicker'
import type { Lang } from '../lib/i18n'
import type { SelectionCandidate } from '../lib/typst/selectionCandidates'

// The popover a Ctrl+click opens over stacked items: its rows under their group heads with the icon, the name, the
// chips and the digit, the first row lit; the arrows, Enter, Escape and the digits drive it, hover and the arrows ring
// the item on the page, and a press or a scroll outside closes it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const stamp: SelectionCandidate = { kind: 'node', nodeId: 'stamp', copy: null, blockKind: 'placed', isPageItem: false, name: 'Reference stamp', group: 'front', chips: ['flow'], dot: null }
const text: SelectionCandidate = { kind: 'node', nodeId: 'seal-text', copy: null, blockKind: 'paragraph', isPageItem: false, name: 'Seal text', group: 'text', chips: [], dot: null }
const star: SelectionCandidate = {
   kind: 'node', nodeId: 'seal', copy: null, blockKind: 'star', isPageItem: true, name: 'Gold seal', group: 'back', chips: ['template'], dot: '#c9a24a',
}
const band: SelectionCandidate = {
   kind: 'node', nodeId: 'band', copy: null, blockKind: 'rectangle', isPageItem: true, name: 'Header band', group: 'back', chips: ['template', 'locked'], dot: '#1f3a5f',
}
const templateRow: SelectionCandidate = { kind: 'template', masterId: 'master', name: 'Letterhead', group: 'back', chips: [], dot: null }
const guide: SelectionCandidate = { kind: 'guide', masterId: 'master', guideId: 'g1', axis: 'vertical', mm: 170, group: 'guides', chips: [], dot: null }

const FIVE = [text, star, band, templateRow, guide]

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
   document.body.innerHTML = ''
})

interface Spies {
   onPick:  ReturnType<typeof vi.fn>
   onRing:  ReturnType<typeof vi.fn>
   onClose: ReturnType<typeof vi.fn>
}

function open(candidates: readonly SelectionCandidate[], lang: Lang = 'en'): Spies {
   const spies = { onPick: vi.fn(), onRing: vi.fn(), onClose: vi.fn() }
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {}, children: createElement(TypstSelectionPicker, { request: { x: 40, y: 50, page: 1, candidates }, ...spies }),
   })))
   return spies
}

function picker(): HTMLElement {
   const found = document.body.querySelector<HTMLElement>('[data-selection-picker]')
   if (found === null) throw new Error('no picker')
   return found
}

function rows(): HTMLElement[] {
   return Array.from(picker().querySelectorAll<HTMLElement>('[data-candidate-index]'))
}

function press(init: KeyboardEventInit): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { document.body.dispatchEvent(event) })
   return event
}

describe('the popover', () => {
   it('titles itself with the count and lists the rows under their group heads, with chips and digits', () => {
      open(FIVE)
      expect(picker().querySelector('[data-picker-title]')?.textContent).toBe('Select5 items under the pointer')
      expect(Array.from(picker().querySelectorAll('[data-picker-head]')).map(head => head.textContent)).toEqual(['Text', 'Behind text and page items', 'Guides'])
      expect(rows().map(row => row.textContent)).toEqual([
         'Seal text1',
         'Gold sealTemplate2',
         'Header bandTemplateLocked3',
         'Page template, Letterhead4',
         'Vertical guide, 170 mm5',
      ])
   })

   it('draws a dot in a shape\'s own color in place of its icon', () => {
      open(FIVE)
      const dot = rows()[1].querySelector<HTMLElement>('[data-candidate-dot]')
      expect(dot?.style.background).toMatch(/c9a24a|201, 162, 74/i)
      expect(rows()[0].querySelector('[data-candidate-dot]')).toBeNull()
   })

   it('heads a group again where the rows come back to it', () => {
      open([text, star, text])
      expect(Array.from(picker().querySelectorAll('[data-picker-head]')).map(head => head.textContent)).toEqual(['Text', 'Behind text and page items', 'Text'])
   })

   it('lists the keys in a footer line', () => {
      open(FIVE)
      expect(picker().querySelector('[data-picker-footer]')?.textContent).toBe('UpDownEnterselectEscclose1-9')
   })

   it('lights the first row, which a plain click selects, and rings it', () => {
      const { onRing } = open([stamp, text])
      expect(rows()[0].getAttribute('aria-selected')).toBe('true')
      expect(rows()[1].getAttribute('aria-selected')).toBe('false')
      expect(onRing).toHaveBeenLastCalledWith('stamp')
   })

   it('lights and rings the row under the pointer, and rings nothing for a guide', () => {
      const { onRing } = open([stamp, text, guide])
      act(() => { rows()[1].dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
      expect(rows()[1].getAttribute('aria-selected')).toBe('true')
      expect(onRing).toHaveBeenLastCalledWith('seal-text')
      act(() => { rows()[2].dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
      expect(onRing).toHaveBeenLastCalledWith(null)
   })

   it('clears the ring when it closes', () => {
      const { onRing } = open([stamp, text])
      act(() => root.render(createElement('div')))
      expect(onRing).toHaveBeenLastCalledWith(null)
   })

   it('is written in French, accents kept', () => {
      open(FIVE, 'fr')
      expect(picker().querySelector('[data-picker-title]')?.textContent).toBe('Sélectionner5 éléments sous le pointeur')
      expect(Array.from(picker().querySelectorAll('[data-picker-head]')).map(head => head.textContent)).toEqual(['Texte', 'Derrière le texte et éléments de page', 'Repères'])
      expect(rows().map(row => row.textContent)).toEqual([
         'Seal text1',
         'Gold sealModèle2',
         'Header bandModèleVerrouillé3',
         'Modèle de page, Letterhead4',
         'Repère vertical, 170 mm5',
      ])
      expect(picker().querySelector('[data-picker-footer]')?.textContent).toBe('HautBasEntréechoisirÉchapfermer1-9')
   })
})

describe('the keys', () => {
   it('move the lit row with Up and Down, wrapping, and ring the item', () => {
      const { onRing } = open([stamp, text, star])
      press({ key: 'ArrowDown' })
      expect(rows()[1].getAttribute('aria-selected')).toBe('true')
      expect(onRing).toHaveBeenLastCalledWith('seal-text')
      press({ key: 'ArrowUp' })
      press({ key: 'ArrowUp' })
      expect(rows()[2].getAttribute('aria-selected')).toBe('true')
      expect(onRing).toHaveBeenLastCalledWith('seal')
      press({ key: 'ArrowDown' })
      expect(rows()[0].getAttribute('aria-selected')).toBe('true')
   })

   it('pick the lit row with Enter', () => {
      const { onPick } = open([stamp, text, star])
      press({ key: 'ArrowDown' })
      expect(press({ key: 'Enter' }).defaultPrevented).toBe(true)
      expect(onPick).toHaveBeenCalledExactlyOnceWith(text)
   })

   it('pick row n with the digit n, by its place on a layout whose digit row types symbols', () => {
      const { onPick } = open([stamp, text, star])
      press({ key: '3', code: 'Digit3' })
      press({ key: '"', code: 'Digit3', shiftKey: true })
      press({ key: '&', code: 'Digit1' })
      press({ key: '2', code: 'Numpad2' })
      expect(onPick.mock.calls.map(call => call[0])).toEqual([star, star, stamp, text])
   })

   it('ignore a digit past the last row, and leave the other keys alone', () => {
      const { onPick, onClose } = open([stamp, text])
      expect(press({ key: '9', code: 'Digit9' }).defaultPrevented).toBe(true)
      expect(onPick).not.toHaveBeenCalled()
      expect(press({ key: 'a', code: 'KeyA' }).defaultPrevented).toBe(false)
      expect(press({ key: '1', code: 'Digit1', ctrlKey: true }).defaultPrevented).toBe(false)
      expect(onPick).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
   })

   it('close with Escape, which no handler beneath sees', () => {
      const { onClose } = open([stamp, text])
      const beneath = vi.fn()
      document.addEventListener('keydown', beneath)
      const event = press({ key: 'Escape' })
      document.removeEventListener('keydown', beneath)
      expect(onClose).toHaveBeenCalledOnce()
      expect(event.defaultPrevented).toBe(true)
      expect(beneath).not.toHaveBeenCalled()
   })

   it('pick a row on a click', () => {
      const { onPick } = open([stamp, text])
      act(() => rows()[1].click())
      expect(onPick).toHaveBeenCalledExactlyOnceWith(text)
   })
})

describe('dismissal', () => {
   it('closes on a press outside, not on one inside', () => {
      const { onClose } = open([stamp, text])
      act(() => { rows()[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(onClose).not.toHaveBeenCalled()
      act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(onClose).toHaveBeenCalledOnce()
   })

   it('closes on a scroll outside, not on the list\'s own', () => {
      const { onClose } = open([stamp, text])
      act(() => { picker().querySelector('[role="listbox"]')?.dispatchEvent(new Event('scroll')) })
      expect(onClose).not.toHaveBeenCalled()
      act(() => { document.body.dispatchEvent(new Event('scroll')) })
      expect(onClose).toHaveBeenCalledOnce()
   })

   it('sits on the popover layer', () => {
      open([stamp, text])
      expect(picker().className).toContain('z-[9999]')
   })
})
