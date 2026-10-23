// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { CountDigits } from './CountDigits'
import { countDigitsLayout } from '../lib/countDigits'

// The digits of a count pill are SVG text, so they sit at the exact middle of their pill at any display scaling:
// a box the digits' cap height tall, the baseline on its bottom edge, the text anchored at its middle.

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
})

function render(value: number, fontSize: number): SVGSVGElement {
   act(() => root.render(createElement(CountDigits, { value, fontSize })))
   return container.querySelector('svg')!
}

describe('CountDigits', () => {
   it('is a cap-height box with the baseline on its bottom edge, the digits started by the optical layout', () => {
      const svg = render(4, 11.5)
      const height = Number(svg.getAttribute('height'))
      expect(height).toBeCloseTo(0.728 * 11.5, 5)
      expect(Number(svg.getAttribute('width'))).toBeCloseTo(countDigitsLayout('4', 11.5).width, 5)
      const text = svg.querySelector('text')!
      expect(Number(text.getAttribute('y'))).toBeCloseTo(height, 5)
      expect(Number(text.getAttribute('x'))).toBeCloseTo(countDigitsLayout('4', 11.5).startX, 5)
      expect(text.textContent).toBe('4')
   })

   it('stays text: the number is its text content, once', () => {
      render(7, 10)
      expect(container.textContent).toBe('7')
   })
})
