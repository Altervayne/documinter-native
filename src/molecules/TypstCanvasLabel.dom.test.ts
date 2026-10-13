// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstCanvasLabel } from './TypstCanvasLabel'
import { LABEL_MARGIN_PX } from '../lib/typst/canvasLabelPlacement'

// jsdom lays nothing out, so the scroll area and the label report the boxes a browser would: the scroll area shows
// 800 x 600 px from (300, 100), and the label is drawn at its own left and top in screen pixels, moved by its margins,
// as wide as its text until a width is set on it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const VIEW = { left: 300, top: 100, width: 800, height: 600 }
const LABEL_HEIGHT = 22

let container: HTMLDivElement
let scroller: HTMLDivElement
let root: Root
let textWidth: number

function pixels(value: string): number {
   return value === '' ? 0 : Number.parseFloat(value)
}

function screenBox(element: HTMLElement): DOMRect {
   if (element === scroller) return new DOMRect(VIEW.left, VIEW.top, VIEW.width, VIEW.height)
   if (element.id !== 'label') return new DOMRect(0, 0, 0, 0)
   const width = element.style.width === '' ? textWidth : pixels(element.style.width)
   const lines = Math.ceil(textWidth / width)
   return new DOMRect(
      pixels(element.style.left) + pixels(element.style.marginLeft),
      pixels(element.style.top) + pixels(element.style.marginTop),
      width,
      LABEL_HEIGHT * lines,
   )
}

function label(): HTMLElement {
   const found = scroller.querySelector<HTMLElement>('#label')
   if (found === null) throw new Error('no label')
   return found
}

function render(left: number, top: number, flip?: { side: 'above' | 'below'; gap: number; across: number }): void {
   act(() => root.render(createElement(TypstCanvasLabel, { id: 'label', style: { left, top }, flip }, 'field: value')))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   textWidth = 200
   container = document.createElement('div')
   scroller = document.createElement('div')
   scroller.setAttribute('data-typst-canvas', '')
   Object.defineProperty(scroller, 'clientWidth', { value: VIEW.width })
   Object.defineProperty(scroller, 'clientHeight', { value: VIEW.height })
   container.appendChild(scroller)
   document.body.appendChild(container)
   vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return screenBox(this) })
   root = createRoot(scroller)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
})

describe('TypstCanvasLabel', () => {
   it('leaves a label inside the view alone', () => {
      render(500, 300)
      expect(label().style.marginLeft).toBe('')
      expect(label().style.marginTop).toBe('')
   })

   it('pulls a label cut by the left edge of the view back in', () => {
      render(240, 300)
      expect(label().style.marginLeft).toBe(`${VIEW.left + LABEL_MARGIN_PX - 240}px`)
   })

   it('measures again from where its own styles draw it on the next render', () => {
      render(240, 300)
      render(1000, 300)
      expect(label().style.marginLeft).toBe(`${VIEW.left + VIEW.width - LABEL_MARGIN_PX - 1200}px`)
      render(500, 300)
      expect(label().style.marginLeft).toBe('')
   })

   it('flips a tooltip under its value when the top of the view cuts it', () => {
      render(500, 90, { side: 'above', gap: 8, across: 14 })
      expect(label().style.marginTop).toBe(`${LABEL_HEIGHT + 8 * 2 + 14}px`)
   })

   it('wraps a label wider than the view at the view less the margins, and keeps it in', () => {
      textWidth = 1000
      render(200, 300)
      expect(label().style.width).toBe(`${VIEW.width - LABEL_MARGIN_PX * 2}px`)
      expect(label().style.whiteSpace).toBe('normal')
      expect(label().style.marginLeft).toBe(`${VIEW.left + LABEL_MARGIN_PX - 200}px`)
   })

   it('follows a scroll of the canvas', () => {
      render(500, 300)
      act(() => {
         label().style.left = '1000px'
         scroller.dispatchEvent(new Event('scroll'))
      })
      expect(label().style.marginLeft).toBe(`${VIEW.left + VIEW.width - LABEL_MARGIN_PX - 1200}px`)
   })
})
