// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LIFT_SHOW_TIMEOUT_MS, TypstLiftedPixels } from './TypstLiftedPixels'

// The two lift images of a stamp, drawn at one pixel per point. jsdom loads no image, so each load or error is
// fired by hand, the way the webview would.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.useFakeTimers()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.useRealTimers()
})

function render(baseUrl = 'lift-base.png', layerUrl = 'lift-layer.png'): void {
   act(() => root.render(createElement(TypstLiftedPixels, {
      baseUrl,
      layerUrl,
      layer:    { x: 436, y: 100, width: 88, height: 50 },
      rotation: 0,
      pivot:    { x: 480, y: 125 },
      scale:    1,
   })))
}

function image(part: 'base' | 'layer'): HTMLImageElement {
   return container.querySelector(`[data-lifted-part="${part}"]`) as HTMLImageElement
}

function fire(part: 'base' | 'layer', type: 'load' | 'error'): void {
   act(() => { image(part).dispatchEvent(new Event(type)) })
}

/** Whether the pair is drawn; hidden, the page under it shows as it was, the item in place. */
function isDrawn(): boolean {
   return !image('base').classList.contains('invisible') && !image('layer').classList.contains('invisible')
}

describe('the lifted pixels of a placed item', () => {
   it('keeps the page as it was until both images have loaded, then shows them together', () => {
      render()
      expect(image('base').classList.contains('invisible')).toBe(true)
      expect(image('layer').classList.contains('invisible')).toBe(true)
      fire('base', 'load')
      expect(image('base').classList.contains('invisible')).toBe(true)
      fire('layer', 'load')
      expect(isDrawn()).toBe(true)
   })

   it('never hides the item behind a base whose layer failed to load', () => {
      render()
      fire('layer', 'error')
      fire('base', 'load')
      expect(image('base').classList.contains('invisible')).toBe(true)
   })

   it('gives up on a pair not loaded in time, and stays given up when it loads later', () => {
      render()
      fire('base', 'load')
      act(() => { vi.advanceTimersByTime(LIFT_SHOW_TIMEOUT_MS) })
      fire('layer', 'load')
      expect(isDrawn()).toBe(false)
   })

   it('keeps a pair shown once it is, whatever the time', () => {
      render()
      fire('base', 'load')
      fire('layer', 'load')
      act(() => { vi.advanceTimersByTime(LIFT_SHOW_TIMEOUT_MS * 4) })
      expect(isDrawn()).toBe(true)
   })

   it('starts over for a new lift', () => {
      render()
      fire('base', 'load')
      fire('layer', 'load')
      render('lift-base-2.png', 'lift-layer-2.png')
      expect(image('base').getAttribute('src')).toBe('lift-base-2.png')
      expect(isDrawn()).toBe(false)
   })

   it('logs each step when the lift trace is on', () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
      localStorage.setItem('documinter-typst-lift', '1')
      try {
         render()
         fire('base', 'load')
         fire('layer', 'error')
         const steps = log.mock.calls.map(call => String(call[0]))
         expect(steps).toEqual(['[typst-lift] base loaded', '[typst-lift] layer failed to load, the page stays as it is'])
      } finally {
         localStorage.removeItem('documinter-typst-lift')
         log.mockRestore()
      }
   })
})
