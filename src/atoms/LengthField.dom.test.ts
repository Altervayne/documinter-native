// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LengthField, type LengthRange } from './LengthField'
import { SliderWithNumberInput } from './SliderWithNumberInput'
import { LangProvider } from '../contexts/LangContext'
import { LengthUnitContext } from '../contexts/LengthUnitContext'
import { enteredLength, enteredMillimetres, type EnteredLength, type LengthUnit, type StoredLength } from '../lib/lengthUnits'
import type { Lang } from '../lib/i18n'

// The length field driven through real DOM events: it writes only when its text changes, refuses what it cannot
// take, and keeps what was typed exactly.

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

interface HarnessOptions {
   unit?:      LengthUnit
   lang?:      Lang
   range?:     LengthRange
   fixedUnit?: LengthUnit
   allowEmpty?: boolean
}

/** A field holding its value as the model would: each commit stored through `store`, then shown again. */
function renderField(initial: StoredLength | null, onCommit: (length: EnteredLength | null) => void, options: HarnessOptions = {}): void {
   function Harness() {
      const [value, setValue] = useState(initial)
      return createElement(LengthField, {
         value,
         range:      options.range,
         fixedUnit:  options.fixedUnit,
         allowEmpty: options.allowEmpty,
         ariaLabel:  'Left',
         onCommit:   length => {
            onCommit(length)
            setValue(length === null ? null : enteredLength(length))
         },
      })
   }
   act(() => root.render(wrap(createElement(Harness), options)))
}

function wrap(element: ReturnType<typeof createElement>, options: HarnessOptions): ReturnType<typeof createElement> {
   const withUnit = createElement(LengthUnitContext.Provider, { value: { unit: options.unit ?? 'mm', setUnit: () => {} } }, element)
   return createElement(LangProvider, { lang: options.lang ?? 'en', setLang: () => {}, children: withUnit })
}

function input(): HTMLInputElement {
   const element = container.querySelector('input')
   if (element === null) throw new Error('no input')
   return element
}

function focus(element: HTMLInputElement): void {
   act(() => { element.dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
}

function type(element: HTMLInputElement, text: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   focus(element)
   act(() => {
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

function help(): string | null {
   return container.querySelector('.length-field-help')?.textContent ?? null
}

function unitLabel(): string | null {
   return container.querySelector('.number-field-unit')?.textContent ?? null
}

describe('LengthField', () => {
   it('shows the stored length in the app unit, and tabbing through it writes nothing', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 25 }, onCommit, { unit: 'in' })
      expect(input().value).toBe('0.98')
      expect(unitLabel()).toBe('in')
      focus(input())
      blur(input())
      key(input(), 'Enter')
      type(input(), '0,98 in')
      key(input(), 'Enter')
      expect(onCommit).not.toHaveBeenCalled()
      expect(input().value).toBe('0.98')
   })

   it('shows the stored value exactly on hover', () => {
      renderField({ unit: 'mm', value: 22.345 }, () => {}, { unit: 'cm' })
      expect(input().value).toBe('2.23')
      expect(input().title).toBe('Exactly 22.345 mm')
   })

   it('takes another unit typed, stores it exactly and says what it came to', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 20 }, onCommit)
      type(input(), '1in')
      expect(unitLabel()).toBeNull()
      key(input(), 'Enter')
      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(enteredMillimetres(onCommit.mock.calls[0][0])).toBe(25.4)
      expect(input().value).toBe('25.4')
      expect(unitLabel()).toBe('mm')
      expect(help()).toBe('1 in = 25.4 mm')
      type(input(), '25.5')
      expect(help()).toBeNull()
   })

   it('keeps an unknown unit as typed, flagged, and writes nothing', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 20 }, onCommit)
      type(input(), '12px')
      key(input(), 'Enter')
      blur(input())
      expect(onCommit).not.toHaveBeenCalled()
      expect(input().value).toBe('12px')
      expect(input().getAttribute('aria-invalid')).toBe('true')
      expect(container.querySelector('.number-field')?.className).toContain('is-invalid')
      expect(help()).toBe('Use mm, cm, in or pt.')
   })

   it('refuses a value out of range and states the range in the unit', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 20 }, onCommit, { unit: 'cm', range: { minMm: 0, maxMm: 100 } })
      type(input(), '12')
      key(input(), 'Enter')
      expect(onCommit).not.toHaveBeenCalled()
      expect(input().value).toBe('12')
      expect(help()).toBe('From 0 cm to 10 cm.')
      type(input(), '-1 mm')
      blur(input())
      expect(onCommit).not.toHaveBeenCalled()
   })

   it('speaks French: a decimal comma, inches as po, the range in French', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 25.4 }, onCommit, { unit: 'in', lang: 'fr', range: { minMm: 0, maxMm: 100 } })
      expect(input().value).toBe('1')
      expect(unitLabel()).toBe('po')
      type(input(), '5 pouces')
      key(input(), 'Enter')
      expect(help()).toBe('De 0 po à 3,94 po.')
      type(input(), '2,5cm')
      key(input(), 'Enter')
      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(input().value).toBe('0,98')
      expect(help()).toBe('2,5 cm = 0,98 po')
   })

   it('puts the shown value back on Escape', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 20 }, onCommit)
      type(input(), '12px')
      key(input(), 'Enter')
      key(input(), 'Escape')
      expect(input().value).toBe('20')
      expect(help()).toBeNull()
      expect(onCommit).not.toHaveBeenCalled()
   })

   it('steps an inch field to the next sixteenth, Shift ten of them, each a commit', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 25 }, onCommit, { unit: 'in' })
      focus(input())
      key(input(), 'ArrowUp')
      expect(onCommit).toHaveBeenLastCalledWith({ mm: 25.4, unit: 'in', number: 1 })
      expect(input().value).toBe('1')
      key(input(), 'ArrowUp', true)
      expect(onCommit.mock.calls[1][0]).toMatchObject({ unit: 'in', number: 1.625 })
      expect(input().value).toBe('1.63')
   })

   it('keeps a value typed in points in points', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 5 }, onCommit)
      type(input(), '12 pt')
      key(input(), 'Enter')
      expect(enteredLength(onCommit.mock.calls[0][0])).toEqual({ unit: 'pt', value: 12 })
      expect(input().title).toBe('Exactly 12 pt')
   })

   it('shows a stroke in points whatever the app unit', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'pt', value: 1.5 }, onCommit, { unit: 'in', fixedUnit: 'pt' })
      expect(input().value).toBe('1.5')
      expect(unitLabel()).toBe('pt')
   })

   it('clears on empty only where it may', () => {
      const onCommit = vi.fn()
      renderField({ unit: 'mm', value: 20 }, onCommit, { allowEmpty: true })
      type(input(), '')
      blur(input())
      expect(onCommit).toHaveBeenCalledWith(null)
      const kept = vi.fn()
      renderField({ unit: 'mm', value: 20 }, kept)
      type(input(), ' ')
      blur(input())
      expect(kept).not.toHaveBeenCalled()
      expect(input().value).toBe('20')
   })
})

describe('SliderWithNumberInput in length mode', () => {
   function renderSlider(initialMm: number, onChange: (mm: number) => void, unit: LengthUnit = 'mm'): void {
      function Harness() {
         const [value, setValue] = useState(initialMm)
         return createElement(SliderWithNumberInput, {
            label: 'Top', value, min: 0, max: 40, step: 1, isLength: true,
            onChange: next => {
               onChange(next)
               setValue(next)
            },
         })
      }
      act(() => root.render(wrap(createElement(Harness), { unit })))
   }

   it('stores a typed inch as 25.4 mm, not snapped to the slider, and only on Enter', () => {
      const onChange = vi.fn()
      renderSlider(20, onChange)
      type(input(), '1')
      type(input(), '1in')
      expect(onChange).not.toHaveBeenCalled()
      key(input(), 'Enter')
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith(25.4)
      expect(input().value).toBe('25.4')
   })

   it('shows the value in the app unit and refuses one past the slider', () => {
      const onChange = vi.fn()
      renderSlider(20, onChange, 'in')
      expect(input().value).toBe('0.79')
      type(input(), '2')
      key(input(), 'Enter')
      expect(onChange).not.toHaveBeenCalled()
      expect(help()).toBe('From 0 in to 1.57 in.')
   })
})
