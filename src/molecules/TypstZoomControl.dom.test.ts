// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstZoomControl } from './TypstZoomControl'
import type { Lang } from '../lib/i18n'
import type { CanvasZoom, ZoomCommand } from '../lib/typst/canvasZoom'

// The canvas toolbar's zoom control: zoom out, the level opening the zoom menu, zoom in. It only reports commands:
// the zoom is a view the tab keeps, never a document edit.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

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

function renderControl(zoom: CanvasZoom, shownPercent: number | null, onCommand: (command: ZoomCommand) => void, lang: Lang = 'en'): void {
   const control = createElement(TypstZoomControl, { zoom, shownPercent, onCommand })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: control })))
}

function level(): HTMLButtonElement {
   const button = container.querySelector<HTMLButtonElement>('[data-zoom-level]')
   if (button === null) throw new Error('no level button')
   return button
}

function menuItem(label: string): HTMLButtonElement | undefined {
   return Array.from(document.body.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.closest('[data-zoom-control]') === null && button.textContent?.startsWith(label))
}

describe('the zoom control', () => {
   it('reads the percent the page shows, and names Fit width in its tooltip', () => {
      renderControl({ kind: 'fitWidth' }, 87.4, () => {})
      expect(level().textContent).toBe('87%')
      expect(level().title).toBe('Zoom: Fit width')
   })

   it('names the level in its tooltip at a percent, in French with a space before the sign', () => {
      renderControl({ kind: 'percent', percent: 150 }, 150, () => {}, 'fr')
      expect(level().textContent).toBe('150\u00a0%')
      expect(level().title).toBe('Zoom\u00a0: 150\u00a0%')
   })

   it('steps out and in with its two buttons', () => {
      const onCommand = vi.fn()
      renderControl({ kind: 'fitWidth' }, 87, onCommand)
      act(() => { container.querySelector<HTMLButtonElement>('[aria-label="Zoom out"]')?.click() })
      act(() => { container.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')?.click() })
      expect(onCommand.mock.calls.map(call => call[0])).toEqual([{ kind: 'step', direction: -1 }, { kind: 'step', direction: 1 }])
   })

   it('opens the menu: the commands, the named zooms with the current one checked, then the presets', () => {
      const onCommand = vi.fn()
      renderControl({ kind: 'percent', percent: 200 }, 200, onCommand)
      act(() => { level().click() })
      expect(level().getAttribute('aria-expanded')).toBe('true')
      expect(menuItem('Fit width')?.getAttribute('aria-pressed')).toBe('false')
      expect(menuItem('200%')?.getAttribute('aria-pressed')).toBe('true')
      act(() => { menuItem('300%')?.click() })
      expect(onCommand).toHaveBeenCalledWith({ kind: 'set', zoom: { kind: 'percent', percent: 300 } })
      expect(menuItem('300%')).toBeUndefined()
   })
})
