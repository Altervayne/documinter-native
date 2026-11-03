// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing, type TypstPenMode } from '../../contexts/TypstEditingContext'
import { TypstBlocksPanel } from './index'
import { flowDocument } from '../../lib/typst/emitTestDocuments'
import { BLOCKS_CATEGORY_CHOICE } from '../../lib/panelSettings'

// The Path card inserts nothing: a click arms the pen, the card shows it while the pen is armed or drawing, and a click
// while it is armed puts the pen away. Its key cap shows the shortcut, and a drag does nothing.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

// What the harness exposes to the tests: the pen as the panel last saw it, a way to move it from outside, and the calls.
const stage = { pen: 'off' as TypstPenMode, setPen: (_mode: TypstPenMode): void => {}, armCalls: 0, disarmCalls: 0, commits: 0 }

function countCall(name: 'armCalls' | 'disarmCalls' | 'commits'): void {
   stage[name] += 1
}

function Harness({ lang }: { lang: 'en' | 'fr' }) {
   const [mode, setMode] = useState<TypstPenMode>('off')
   useEffect(() => {
      stage.pen = mode
      stage.setPen = setMode
   }, [mode])
   const editing = {
      document: flowDocument([]),
      selectedId: null,
      templateMode: null,
      pen: mode,
      setPen: setMode,
      armPen: () => { countCall('armCalls'); setMode('armed') },
      disarmPen: () => { countCall('disarmCalls'); setMode('off') },
      commit: () => { countCall('commits'); return [] },
   } as unknown as TypstEditing
   return createElement(LangProvider, {
      lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(TypstEditingProvider, { value: editing, children: createElement(TypstBlocksPanel) }) }),
   })
}

function mount(lang: 'en' | 'fr' = 'en'): void {
   root = createRoot(container)
   act(() => root.render(createElement(Harness, { lang })))
}

function pathCard(): HTMLButtonElement {
   const card = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))
      .find(element => element.querySelector('kbd.catalog-card-key') !== null)
   if (card === undefined) throw new Error('no Path card')
   return card
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   stage.pen = 'off'
   stage.armCalls = 0
   stage.disarmCalls = 0
   stage.commits = 0
   container = document.createElement('div')
   document.body.appendChild(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   localStorage.clear()
})

describe('the Path card', () => {
   it('sits among the shape cards with its name, its line and the P key cap', () => {
      localStorage.setItem(BLOCKS_CATEGORY_CHOICE.key, JSON.stringify('shapes'))
      mount()
      const card = pathCard()
      expect(card.querySelector('span.font-semibold')?.textContent).toBe('Path')
      expect(card.textContent).toContain('Draw with the pen')
      expect(card.querySelector('kbd.catalog-card-key')?.textContent).toBe('P')
      expect(card.querySelector('.preview-path-dot')).not.toBeNull()
      expect(card.getAttribute('aria-pressed')).toBe('false')
   })

   it('is named in French, with its accents', () => {
      mount('fr')
      const card = pathCard()
      expect(card.querySelector('span.font-semibold')?.textContent).toBe('Tracé')
      expect(card.textContent).toContain('Dessiner à la plume')
   })

   it('arms the pen on a click, shows its armed look, and puts the pen away on a second click', () => {
      mount()
      const resting = pathCard().className
      expect(resting).not.toContain('border-accent-fill')
      act(() => pathCard().click())
      expect(stage.armCalls).toBe(1)
      expect(stage.pen).toBe('armed')
      expect(pathCard().getAttribute('aria-pressed')).toBe('true')
      expect(pathCard().className).toContain('border-accent-fill')
      act(() => pathCard().click())
      expect(stage.disarmCalls).toBe(1)
      expect(stage.pen).toBe('off')
      expect(pathCard().getAttribute('aria-pressed')).toBe('false')
      expect(pathCard().className).toBe(resting)
   })

   it('shows the armed look while a path is being drawn, and a click then puts the pen away', () => {
      mount()
      act(() => stage.setPen('drawing'))
      expect(pathCard().getAttribute('aria-pressed')).toBe('true')
      expect(pathCard().className).toContain('border-accent-fill')
      act(() => pathCard().click())
      expect(stage.disarmCalls).toBe(1)
      expect(stage.pen).toBe('off')
   })

   it('goes back to its resting look when the pen leaves from elsewhere', () => {
      mount()
      act(() => pathCard().click())
      act(() => stage.setPen('off'))
      expect(pathCard().getAttribute('aria-pressed')).toBe('false')
   })

   it('is never dragged: a press and a move start no drag and insert nothing', () => {
      mount()
      const card = pathCard()
      act(() => { card.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 })) })
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 300, clientY: 300 })) })
      act(() => { window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 300, clientY: 300 })) })
      // A dragged card would leave a ghost of itself, key cap included, under the pointer.
      expect(document.body.querySelectorAll('kbd.catalog-card-key')).toHaveLength(1)
      expect(stage.commits).toBe(0)
      expect(stage.armCalls).toBe(0)
      expect(stage.pen).toBe('off')
   })
})
