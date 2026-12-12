// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstCanvasBar } from './TypstCanvasBar'
import { LangProvider } from '../contexts/LangContext'
import type { CatalogDensity } from '../lib/typst/blockKinds'
import type { Lang } from '../lib/i18n'

// The Typst canvas bar as the writer meets it on a narrow pane: it folds its labels to icons, then moves its
// trailing items into a More menu, one level per measure, back up only once the level above fits, and never
// overlaps. The widths are stubbed (jsdom lays nothing out), as the band's give-way test does.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let resizeCallbacks: Array<() => void>

// The width each group needs at each level (0 full, 1 folded, then one more item moved per level), and what French
// adds to the left group (its longer words). With the bar's 24 px reserve the bar needs 724, 574, 514, 454, 394
// and 324 px in English.
const LEFT  = [200, 150, 150, 150, 150, 150, 150]
const RIGHT = [500, 400, 340, 280, 220, 150, 100]
const FRENCH_EXTRA = 60
let available = 0
let currentLang: Lang = 'en'

const calls = {
   onCompile: vi.fn(), onToggleSnap: vi.fn(), onShow: vi.fn(), onEdit: vi.fn(), onNewFromJson: vi.fn(), onCommand: vi.fn(), onDensity: vi.fn(),
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   resizeCallbacks = []
   currentLang = 'en'
   for (const call of Object.values(calls)) call.mockClear()
   vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resizeCallbacks.push(callback) }
      observe() {}
      unobserve() {}
      disconnect() {}
   })
   Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) { return this.hasAttribute('data-give-way-level') ? available : 0 },
   })
   Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
         const parent = this.parentElement
         if (parent === null || !parent.hasAttribute('data-give-way-level')) return 0
         const level = Number(parent.getAttribute('data-give-way-level'))
         return this === parent.firstElementChild ? LEFT[level] + (currentLang === 'fr' ? FRENCH_EXTRA : 0) : RIGHT[level]
      },
   })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
   Reflect.deleteProperty(HTMLElement.prototype, 'offsetWidth')
   vi.unstubAllGlobals()
})

// ==== Rendering ====

interface BarOptions {
   lang?:       Lang
   isTemplate?: boolean
   hasSamples?: boolean
   isSnapping?: boolean
   density?:    CatalogDensity
}

function render(options: BarOptions = {}): void {
   currentLang = options.lang ?? 'en'
   const bar = createElement(TypstCanvasBar, {
      documentKey: 'tab-1',
      isTemplate:  options.isTemplate ?? false,
      onCompile:   calls.onCompile,
      samples:     options.hasSamples === false ? null : {
         entries: [
            { id: 'a', name: 'Spring fair', countText: '18 items' },
            { id: 'b', name: 'Autumn fair', countText: '4 items' },
         ],
         activeId:      'a',
         onShow:        calls.onShow,
         onEdit:        calls.onEdit,
         onNewFromJson: calls.onNewFromJson,
      },
      isSnapping:   options.isSnapping ?? true,
      onToggleSnap: calls.onToggleSnap,
      zoom:         { zoom: { kind: 'fitWidth' }, shownPercent: 100, onCommand: calls.onCommand },
      status:       { result: null, hasLastGoodResult: false, isCompileSlow: true, activity: null },
      density:      options.density === undefined ? null : { value: options.density, onChange: calls.onDensity },
   })
   act(() => root.render(createElement(LangProvider, { lang: currentLang, setLang: () => {}, children: bar })))
}

function resizeTo(width: number): void {
   available = width
   act(() => { for (const callback of resizeCallbacks) callback() })
}

function bar(): HTMLElement {
   return container.querySelector<HTMLElement>('[data-give-way-level]')!
}

function level(): number {
   return Number(bar().getAttribute('data-give-way-level'))
}

function button(name: string): HTMLButtonElement | undefined {
   return [...bar().querySelectorAll<HTMLButtonElement>('button')].find(candidate => (candidate.getAttribute('aria-label') ?? candidate.textContent) === name)
}

function more(): HTMLButtonElement | null {
   return bar().querySelector<HTMLButtonElement>('[data-bar-more]')
}

function openMore(): HTMLElement {
   act(() => more()!.click())
   return document.body.querySelector<HTMLElement>('[role="menu"]')!
}

/** Opens the menu and presses the row; the menu is opened before the press, so it is drawn when the row is read. */
function pressRow(label: string): void {
   const menu = openMore()
   act(() => menuRow(menu, label).click())
}

function menuRow(menu: HTMLElement, label: string): HTMLElement {
   const found = [...menu.querySelectorAll<HTMLElement>('[data-menu-row]')].find(row => row.textContent?.startsWith(label))
   if (found === undefined) throw new Error(`No menu row "${label}"`)
   return found
}

// ==== The stages ====

describe('the canvas bar give-way', () => {
   it('draws every label and no More menu when it fits', () => {
      available = 800
      render()
      expect(level()).toBe(0)
      expect(button('Compile')!.textContent).toBe('Compile')
      expect(button('Snap')!.textContent).toBe('Snap')
      expect(bar().textContent).toContain('Content')
      expect(bar().textContent).toContain('Compiling...')
      expect(more()).toBeNull()
   })

   it('folds the labels to icons first, keeping the words in tooltips', () => {
      available = 600
      render()
      expect(level()).toBe(1)
      const compile = button('Compile')!
      expect(compile.textContent).toBe('')
      expect(compile.title).toBe('Compile')
      expect(button('Snap')!.textContent).toBe('')
      expect(button('Snap')!.title).toContain('Snap to margins')
      const mode = bar().querySelector<HTMLElement>('[role="img"]')!
      expect(mode.getAttribute('aria-label')).toBe('Content')
      expect(bar().querySelector<HTMLElement>('[role="status"]')!.title).toBe('Compiling...')
      expect(more()).toBeNull()
   })

   it('then moves the compile status into a More menu', () => {
      available = 520
      render()
      expect(level()).toBe(2)
      expect(bar().querySelector('[role="status"]')).toBeNull()
      expect(button('Snap')).toBeDefined()
      expect(more()).not.toBeNull()
      expect(openMore().textContent).toContain('Compiling...')
   })

   it('then the zoom, Snap and the sample picker, one level at a time', () => {
      available = 460
      render()
      expect(level()).toBe(3)
      expect(bar().querySelector('[data-zoom-control]')).toBeNull()
      expect(button('Snap')).toBeDefined()

      resizeTo(400)
      expect(level()).toBe(4)
      expect(button('Snap')).toBeUndefined()
      expect(bar().textContent).toContain('Spring fair')

      resizeTo(330)
      expect(level()).toBe(5)
      expect(bar().textContent).not.toContain('Spring fair')
      expect(more()).not.toBeNull()
   })

   it('keeps Compile and the mode, and a sideways scroll as the last resort, at any width', () => {
      available = 40
      render()
      expect(level()).toBe(5)
      expect(button('Compile')).toBeDefined()
      expect(bar().querySelector('[role="img"]')).not.toBeNull()
      expect(bar().className).toContain('overflow-x-auto')
      expect(bar().children[0].className).toContain('shrink-0')
      expect(bar().children[1].className).toContain('shrink-0')
   })

   it('steps back up only once the level above is known to fit', () => {
      available = 330
      render()
      expect(level()).toBe(5)
      resizeTo(393)
      expect(level()).toBe(5)
      resizeTo(394)
      expect(level()).toBe(4)
      resizeTo(453)
      expect(level()).toBe(4)
      resizeTo(454)
      expect(level()).toBe(3)
      resizeTo(513)
      expect(level()).toBe(3)
      resizeTo(514)
      expect(level()).toBe(2)
      resizeTo(573)
      expect(level()).toBe(2)
      resizeTo(574)
      expect(level()).toBe(1)
      resizeTo(723)
      expect(level()).toBe(1)
      resizeTo(724)
      expect(level()).toBe(0)
   })

   it('starts again from the full form when the language changes, so French gives way by itself', () => {
      available = 730
      render()
      expect(level()).toBe(0)
      render({ lang: 'fr' })
      expect(level()).toBe(1)
      expect(button('Compiler')!.title).toBe('Compiler')
      expect(button('Magnétisme')).toBeDefined()
      available = 520
      render({ lang: 'fr' })
      resizeTo(460)
      expect(more()!.getAttribute('aria-label')).toBe('Plus')
   })

   it('starts again from the full form when the mode changes', () => {
      available = 730
      render()
      expect(level()).toBe(0)
      render({ isTemplate: true })
      expect(level()).toBe(0)
      expect(bar().textContent).toContain('Page template')
      resizeTo(600)
      expect(level()).toBe(1)
      expect(bar().querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('Page template')
   })

   it('has fewer levels on a document with no data fields', () => {
      available = 330
      render({ hasSamples: false })
      // Status, zoom and Snap are the three items there are: the last level is the fourth.
      expect(level()).toBe(4)
   })
})

// ==== The More menu ====

describe('the More menu', () => {
   it('holds each moved item with its label, state and shortcut, one click away', () => {
      available = 330
      render()
      const menu = openMore()
      // The sample picker: both samples, the shown one checked, with their counts, and the two actions.
      expect(menuRow(menu, 'Spring fair').getAttribute('aria-checked')).toBe('true')
      expect(menuRow(menu, 'Spring fair').textContent).toContain('18 items')
      expect(menuRow(menu, 'Autumn fair').getAttribute('aria-checked')).toBe('false')
      menuRow(menu, 'Edit sample data')
      menuRow(menu, 'New sample from JSON')
      // Snap, with its state.
      expect(menuRow(menu, 'Snap').getAttribute('aria-checked')).toBe('true')
      // The zoom, its items with their shortcuts, the current zoom checked.
      expect(menuRow(menu, 'Zoom in').textContent).toContain('Ctrl+=')
      expect(menuRow(menu, 'Fit width').getAttribute('aria-checked')).toBe('true')
      expect(menu.textContent).toContain('Compiling...')
   })

   it('runs the moved items\' actions', () => {
      available = 330
      render()
      pressRow('Autumn fair')
      expect(calls.onShow).toHaveBeenCalledWith('b')
      pressRow('Snap')
      expect(calls.onToggleSnap).toHaveBeenCalledTimes(1)
      pressRow('Zoom in')
      expect(calls.onCommand).toHaveBeenCalledWith({ kind: 'step', direction: 1 })
      pressRow('Edit sample data')
      expect(calls.onEdit).toHaveBeenCalledTimes(1)
   })

   it('lists only what has moved', () => {
      available = 520
      render()
      const menu = openMore()
      expect(menu.textContent).toContain('Compiling...')
      expect(menu.textContent).not.toContain('Zoom in')
      expect(menu.textContent).not.toContain('Spring fair')
   })

   it('speaks French', () => {
      available = 330
      render({ lang: 'fr' })
      const menu = openMore()
      expect(menu.textContent).toContain('Données d\'exemple')
      menuRow(menu, 'Magnétisme')
      menuRow(menu, 'Zoom avant')
   })
})

// ==== The density level ====

// The level toggle sits right after Compile, folds to icons with the labels, and is the last item to move into More.
// Its give-way adds one level to the bar: with every other item, six levels of widths (0 to 6).
describe('the density level in the bar', () => {
   function levelRadios(): HTMLButtonElement[] {
      return [...bar().querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]')]
   }

   it('draws no toggle when the document offers none', () => {
      available = 800
      render()
      expect(levelRadios()).toEqual([])
   })

   it('draws the three levels after Compile, the current one checked, and runs a change', () => {
      available = 800
      render({ density: 'standard' })
      const radios = levelRadios()
      expect(radios.map(radio => radio.textContent)).toEqual(['Focused', 'Standard', 'Pro'])
      expect(radios.map(radio => radio.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
      expect(bar().firstElementChild!.firstElementChild).toBe(button('Compile'))
      expect(bar().firstElementChild!.children[1].getAttribute('role')).toBe('radiogroup')
      act(() => radios[0].click())
      expect(calls.onDensity).toHaveBeenCalledWith('focused')
   })

   it('keeps the mode pill in Standard and Pro and takes it out in Focused', () => {
      available = 800
      for (const density of ['standard', 'pro'] as const) {
         render({ density })
         expect(bar().textContent).toContain('Content')
      }
      render({ density: 'focused' })
      expect(bar().textContent).not.toContain('Content')
   })

   it('folds to icons with the labels, each name kept in a tooltip', () => {
      available = 640
      render({ density: 'standard' })
      expect(level()).toBe(1)
      expect(levelRadios().map(radio => radio.textContent)).toEqual(['Focused', 'Standard', 'Pro'])
      expect(levelRadios().every(radio => radio.querySelector('.sr-only') !== null)).toBe(true)
      expect(levelRadios().map(radio => radio.title)).toEqual(['Focused', 'Standard', 'Pro'])
   })

   it('moves into the More menu last, after the sample picker, and runs a change from there', () => {
      available = 40
      render({ density: 'standard' })
      expect(level()).toBe(6)
      expect(levelRadios()).toEqual([])
      const menu = openMore()
      const radios = [...menu.querySelectorAll<HTMLElement>('[role="radio"]')]
      expect(radios.map(radio => radio.textContent)).toEqual(['Focused', 'Standard', 'Pro'])
      act(() => radios[2].click())
      expect(calls.onDensity).toHaveBeenCalledWith('pro')
   })

   it('speaks French', () => {
      available = 900
      render({ density: 'focused', lang: 'fr' })
      expect(levelRadios().map(radio => radio.textContent)).toEqual(['Épuré', 'Standard', 'Pro'])
   })
})
