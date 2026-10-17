// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { AppBand, BandTitle, BAND_HEIGHT_PX, BAND_ROW_ONE_PX, BAND_ROW_TWO_PX } from './AppBand'
import { HeaderBoundary } from './errors/HeaderBoundary'
import { LangProvider } from '../contexts/LangContext'
import { clearErrorLog, rootErrorCaptureOptions } from '../lib/errors'
import type { Lang } from '../lib/i18n'

// The band is one component for every screen: two rows at 40 and 36 px, the wordmark and the window controls
// its own, the rows slots. It reads only the language, so it renders with a LangProvider and nothing else (the
// error screen draws it above every other provider), and it catches nothing itself.

vi.mock('@tauri-apps/api/window', () => ({
   getCurrentWindow: () => ({
      isMaximized:    () => Promise.resolve(false),
      onResized:      () => Promise.resolve(() => {}),
      minimize:       () => {},
      toggleMaximize: () => {},
      close:          () => {},
   }),
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
   clearErrorLog()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container, rootErrorCaptureOptions())
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   delete (window as Window & { isTauri?: boolean }).isTauri
   consoleError.mockRestore()
})

function render(children: ReactNode, lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children })))
}

function rowOne(): HTMLElement {
   const row = container.querySelector<HTMLElement>('[data-band-row="one"]')
   if (row === null) throw new Error('no row one')
   return row
}

function rowTwo(): HTMLElement {
   const row = container.querySelector<HTMLElement>('[data-band-row="two"]')
   if (row === null) throw new Error('no row two')
   return row
}

function inTauri(): void {
   ;(window as Window & { isTauri?: boolean }).isTauri = true
}

function Broken(): null {
   throw new TypeError('Cannot read properties of undefined (reading "label")')
}

function buttonLabels(row: HTMLElement): (string | null)[] {
   return [...row.querySelectorAll('button')].map(button => button.getAttribute('aria-label'))
}

describe('the heights', () => {
   it('are 40 and 36 px, 76 in all, written in one place', () => {
      expect(BAND_ROW_ONE_PX).toBe(40)
      expect(BAND_ROW_TWO_PX).toBe(36)
      expect(BAND_HEIGHT_PX).toBe(76)
      render(createElement(AppBand))
      expect(rowOne().style.height).toBe('40px')
      expect(rowTwo().style.height).toBe('36px')
      expect(container.querySelectorAll('[data-band-row]')).toHaveLength(2)
   })

   it('are the same whatever the slots hold', () => {
      render(createElement(AppBand, { rowOne: createElement('span', null, 'verbs'), rowTwo: createElement('span', null, 'context') }))
      expect(rowOne().style.height).toBe('40px')
      expect(rowTwo().style.height).toBe('36px')
   })
})

describe('the wordmark and the window controls', () => {
   it('render with a LangProvider and no other provider, in the desktop shell', () => {
      inTauri()
      render(createElement(AppBand))
      expect(rowOne().textContent).toContain('Documinter')
      expect(rowOne().querySelector('svg')).not.toBeNull()
      expect(buttonLabels(rowOne())).toEqual(['Minimize', 'Maximize', 'Close'])
   })

   it('speak the app language', () => {
      inTauri()
      render(createElement(AppBand), 'fr')
      expect(buttonLabels(rowOne())).toEqual(['Réduire', 'Agrandir', 'Fermer'])
   })

   it('show the wordmark but no window controls outside the desktop shell', () => {
      render(createElement(AppBand))
      expect(rowOne().textContent).toContain('Documinter')
      expect(rowOne().querySelectorAll('button')).toHaveLength(0)
   })

   it('put the wordmark first and the window controls last in row one', () => {
      inTauri()
      render(createElement(AppBand, { rowOne: createElement('span', { 'data-verbs': '' }, 'verbs') }))
      const children = [...rowOne().children]
      expect(children[0].textContent).toBe('Documinter')
      expect(children[1].getAttribute('data-verbs')).toBe('')
      expect(children[children.length - 1].querySelectorAll('button')).toHaveLength(3)
   })
})

describe('the slots', () => {
   it('put rowOne between the wordmark and the controls and rowTwo in row two', () => {
      render(createElement(AppBand, { rowOne: createElement('b', null, 'file'), rowTwo: createElement('i', null, 'tabs') }))
      expect(rowOne().querySelector('b')?.textContent).toBe('file')
      expect(rowTwo().querySelector('i')?.textContent).toBe('tabs')
      expect(rowOne().querySelector('i')).toBeNull()
      expect(rowTwo().querySelector('b')).toBeNull()
   })

   it('keep both rows when a slot is empty', () => {
      render(createElement(AppBand, { rowTwo: createElement(BandTitle, null, 'Welcome') }))
      expect(rowOne().textContent).toBe('Documinter')
      expect(rowTwo().textContent).toBe('Welcome')
   })

   it('lets a crashed row replace only itself', () => {
      inTauri()
      render(createElement(AppBand, {
         rowOne: createElement(HeaderBoundary, { saveStatus: 'dirty', neverSaved: false, children: createElement(Broken) }),
         rowTwo: createElement('i', null, 'tabs'),
      }))
      expect(rowOne().textContent).toContain('The menu bar stopped working')
      expect(rowOne().textContent).toContain('Documinter')
      expect(rowOne().querySelectorAll('button[aria-label="Close"]')).toHaveLength(1)
      expect(rowTwo().querySelector('i')?.textContent).toBe('tabs')
   })
})

describe('the drag regions', () => {
   it('are on both rows, bare, so every empty stretch drags the window', () => {
      render(createElement(AppBand))
      for (const row of [rowOne(), rowTwo()]) expect(row.getAttribute('data-tauri-drag-region')).toBe('true')
   })

   it('are never on a control: the window buttons and the wordmark let a press fall through to the row', () => {
      inTauri()
      render(createElement(AppBand))
      for (const control of container.querySelectorAll<HTMLElement>('button, [role="button"], [tabindex]')) {
         expect(control.hasAttribute('data-tauri-drag-region'), control.outerHTML.slice(0, 80)).toBe(false)
      }
      const wordmark = rowOne().firstElementChild
      expect(wordmark?.className).toContain('pointer-events-none')
      expect(wordmark?.hasAttribute('data-tauri-drag-region')).toBe(false)
   })

   it('leave a plain row-two title as a pass-through, so the row beside it drags', () => {
      render(createElement(AppBand, { rowTwo: createElement(BandTitle, null, 'Welcome') }))
      const title = rowTwo().firstElementChild
      expect(title?.className).toContain('pointer-events-none')
      expect(title?.hasAttribute('data-tauri-drag-region')).toBe(false)
   })
})
