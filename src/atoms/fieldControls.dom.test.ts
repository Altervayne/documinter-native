// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NumberField } from './NumberField'
import { Checkbox } from './Checkbox'
import { Slider } from './Slider'
import { DateField } from '../molecules/DateField'
import { TokenField } from '../molecules/TokenField'

// The app's own value controls driven through real DOM events: typing, keys, blur. None renders a native
// number, date, range or checkbox input.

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

function render(element: ReturnType<typeof createElement>): void {
   act(() => root.render(element))
}

function input(): HTMLInputElement {
   const element = container.querySelector('input')
   if (element === null) throw new Error('no input')
   return element
}

function type(element: HTMLInputElement, text: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      setter?.call(element, text)
      element.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function key(element: Element, name: string, shiftKey = false): void {
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true })) })
}

function blur(element: HTMLInputElement): void {
   act(() => { element.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
}

describe('NumberField', () => {
   it('is a text input, never a native number input', () => {
      render(createElement(NumberField, { value: 3, onCommit: () => {}, ariaLabel: 'Quantity' }))
      expect(input().type).toBe('text')
      expect(container.querySelector('input[type="number"]')).toBeNull()
   })

   it('commits a typed number on Enter, read with a comma and grouping', () => {
      const onCommit = vi.fn()
      render(createElement(NumberField, { value: 3, onCommit, ariaLabel: 'Quantity' }))
      type(input(), '1 400,5')
      key(input(), 'Enter')
      expect(onCommit).toHaveBeenCalledWith(1400.5)
   })

   it('flags text that is not a number and never commits it', () => {
      const onCommit = vi.fn()
      render(createElement(NumberField, { value: 3, onCommit, ariaLabel: 'Quantity', invalidHint: 'Not a number' }))
      type(input(), 'two')
      blur(input())
      expect(onCommit).not.toHaveBeenCalled()
      expect(container.querySelector('.number-field')?.classList.contains('is-invalid')).toBe(true)
      expect(container.textContent).toContain('Not a number')
   })

   it('keeps the hint off the row of a compact field: it flags the field and rides on the input as tooltip and description', () => {
      render(createElement(NumberField, { value: 3, onCommit: () => {}, ariaLabel: 'Total', invalidHint: 'Not a number', unstyled: true }))
      type(input(), 'two')
      blur(input())
      expect(container.querySelector('.field-echo')).toBeNull()
      expect(container.querySelector('.number-field')?.classList.contains('is-invalid')).toBe(true)
      expect(input().getAttribute('aria-invalid')).toBe('true')
      expect(input().title).toBe('Not a number')
      const description = document.getElementById(input().getAttribute('aria-describedby') ?? '')
      expect(description?.textContent).toBe('Not a number')
      type(input(), '4')
      expect(input().title).toBe('')
      expect(input().hasAttribute('aria-describedby')).toBe(false)
   })

   it('steps with the arrow keys, ten times with Shift, inside its bounds', () => {
      const onCommit = vi.fn()
      render(createElement(NumberField, { value: 5, onCommit, ariaLabel: 'Quantity', min: 0, max: 12 }))
      key(input(), 'ArrowUp')
      expect(onCommit).toHaveBeenLastCalledWith(6)
      key(input(), 'ArrowUp', true)
      expect(onCommit).toHaveBeenLastCalledWith(12)
   })

   it('shows the formatted echo after the field', () => {
      render(createElement(NumberField, { value: 1400, onCommit: () => {}, ariaLabel: 'Total', echo: '= 1,400.00' }))
      expect(container.querySelector('.field-echo')?.textContent).toBe('= 1,400.00')
   })
})

describe('NumberField raw text', () => {
   it('clears raw text that is not a number when emptied, with no valid number typed first', () => {
      const onCommit = vi.fn()
      render(createElement(NumberField, { value: null, rawText: 'Field', allowEmpty: true, onCommit, ariaLabel: 'Discount' }))
      type(input(), '')
      blur(input())
      expect(onCommit).toHaveBeenCalledWith(null)
   })
})

describe('DateField', () => {
   it('commits an ISO date and refuses a date that does not exist', () => {
      const onCommit = vi.fn()
      render(createElement(DateField, { value: '2026-10-14', onCommit, ariaLabel: 'Due', invalidHint: 'Not a date' }))
      type(input(), '2026-02-30')
      key(input(), 'Enter')
      expect(onCommit).not.toHaveBeenCalled()
      expect(container.textContent).toContain('Not a date')
      type(input(), '2026-11-02')
      key(input(), 'Enter')
      expect(onCommit).toHaveBeenCalledWith('2026-11-02')
   })

   it('keeps the hint off the row of a compact field: it flags the field and rides on the input as tooltip and description', () => {
      render(createElement(DateField, { value: '2026-10-14', onCommit: () => {}, ariaLabel: 'Due', invalidHint: 'Not a date', unstyled: true }))
      type(input(), '2026-02-30')
      blur(input())
      expect(container.querySelector('.field-echo')).toBeNull()
      expect(container.querySelector('.date-field')?.classList.contains('is-invalid')).toBe(true)
      expect(input().classList.contains('date-field-bare')).toBe(true)
      expect(input().title).toBe('Not a date')
      const description = document.getElementById(input().getAttribute('aria-describedby') ?? '')
      expect(description?.textContent).toBe('Not a date')
   })

   it('clears raw text that is not a date when emptied', () => {
      const onCommit = vi.fn()
      render(createElement(DateField, { value: null, rawText: 'Field', allowEmpty: true, onCommit, ariaLabel: 'Due' }))
      type(input(), '')
      blur(input())
      expect(onCommit).toHaveBeenCalledWith(null)
   })

   it('commits nothing when an empty field is left empty', () => {
      const onCommit = vi.fn()
      render(createElement(DateField, { value: null, allowEmpty: true, onCommit, ariaLabel: 'Due' }))
      type(input(), '')
      blur(input())
      expect(onCommit).not.toHaveBeenCalled()
   })
})

describe('TokenField', () => {
   it('adds on Enter, splits on commas and refuses duplicates', () => {
      const onChange = vi.fn()
      render(createElement(TokenField, { tokens: ['BE'], onChange, ariaLabel: 'Values', removeLabel: 'Remove' }))
      type(input(), 'DE, BE')
      key(input(), 'Enter')
      expect(onChange).toHaveBeenCalledWith(['BE', 'DE'])
   })

   it('takes the last token back on Backspace in the empty input', () => {
      const onChange = vi.fn()
      render(createElement(TokenField, { tokens: ['BE', 'DE'], onChange, ariaLabel: 'Values', removeLabel: 'Remove' }))
      key(input(), 'Backspace')
      expect(onChange).toHaveBeenCalledWith(['BE'])
   })

   it('puts each token text in a truncating label, its full text as the title, the remove button beside it', () => {
      render(createElement(TokenField, { tokens: ['a-very-long-value-that-would-not-fit'], onChange: vi.fn(), ariaLabel: 'Values', removeLabel: 'Remove' }))
      const token = document.querySelector<HTMLElement>('.token-field-token')!
      expect(token.title).toBe('a-very-long-value-that-would-not-fit')
      expect(token.querySelector('.token-field-label')?.textContent).toBe('a-very-long-value-that-would-not-fit')
      expect(token.querySelector('.token-field-remove')).not.toBeNull()
   })
})

describe('Checkbox and Slider', () => {
   it('toggles a drawn checkbox with the checkbox role', () => {
      const onChange = vi.fn()
      render(createElement(Checkbox, { checked: false, onChange, label: 'Legend' }))
      const box = container.querySelector('[role="checkbox"]') as HTMLElement
      expect(container.querySelector('input')).toBeNull()
      act(() => box.click())
      expect(onChange).toHaveBeenCalledWith(true)
   })

   it('steps a drawn slider with the keys, inside its range', () => {
      const onChange = vi.fn()
      render(createElement(Slider, { value: 95, min: 10, max: 100, step: 5, onChange, ariaLabel: 'Width' }))
      const slider = container.querySelector('[role="slider"]') as HTMLElement
      expect(container.querySelector('input')).toBeNull()
      key(slider, 'ArrowRight')
      expect(onChange).toHaveBeenLastCalledWith(100)
      key(slider, 'Home')
      expect(onChange).toHaveBeenLastCalledWith(10)
   })
})
