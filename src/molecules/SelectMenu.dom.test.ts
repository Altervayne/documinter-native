// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { SelectMenu, type SelectMenuOption } from './SelectMenu'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

type Fruit = 'apple' | 'apricot' | 'banana' | 'blueberry' | 'cherry'

const FRUITS: SelectMenuOption<Fruit>[] = [
   { value: 'apple',     label: 'Apple' },
   { value: 'apricot',   label: 'Apricot' },
   { value: 'banana',    label: 'Banana', disabled: true },
   { value: 'blueberry', label: 'Blueberry' },
   { value: 'cherry',    label: 'Cherry' },
]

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

function render(value: Fruit | null, onChange: (value: Fruit) => void = () => {}): void {
   act(() => root.render(createElement(SelectMenu<Fruit>, {
      options: FRUITS, value, onChange, ariaLabel: 'Fruit', placeholder: 'Pick a fruit',
   })))
}

function trigger(): HTMLButtonElement {
   const element = container.querySelector('button')
   if (element === null) throw new Error('no trigger')
   return element
}

function list(): HTMLElement | null {
   return document.querySelector('[role="listbox"]')
}

function options(): HTMLElement[] {
   return [...document.querySelectorAll<HTMLElement>('[role="option"]')]
}

function key(name: string): void {
   act(() => { trigger().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
}

function activeLabel(): string | undefined {
   const id = trigger().getAttribute('aria-activedescendant')
   return id === null ? undefined : document.getElementById(id)?.textContent ?? undefined
}

describe('SelectMenu', () => {
   it('is an app-drawn combobox, never a native select', () => {
      render('apricot')
      expect(container.querySelector('select')).toBeNull()
      expect(trigger().getAttribute('role')).toBe('combobox')
      expect(trigger().getAttribute('aria-label')).toBe('Fruit')
      expect(trigger().textContent).toBe('Apricot')
   })

   it('shows the placeholder while no option matches the value', () => {
      render(null)
      expect(trigger().textContent).toBe('Pick a fruit')
   })

   it('opens on click and picks the clicked option', () => {
      const onChange = vi.fn()
      render('apple', onChange)
      act(() => trigger().click())
      expect(list()).not.toBeNull()
      expect(trigger().getAttribute('aria-expanded')).toBe('true')
      act(() => options()[4].click())
      expect(onChange).toHaveBeenCalledWith('cherry')
      expect(list()).toBeNull()
   })

   it('ignores a click on a disabled option', () => {
      const onChange = vi.fn()
      render('apple', onChange)
      act(() => trigger().click())
      act(() => options()[2].click())
      expect(onChange).not.toHaveBeenCalled()
      expect(list()).not.toBeNull()
   })

   it('walks the options with the arrows, skipping disabled ones, and picks with Enter', () => {
      const onChange = vi.fn()
      render('apricot', onChange)
      key('ArrowDown')
      expect(activeLabel()).toBe('Apricot')
      key('ArrowDown')
      expect(activeLabel()).toBe('Blueberry')
      key('ArrowUp')
      expect(activeLabel()).toBe('Apricot')
      key('End')
      expect(activeLabel()).toBe('Cherry')
      key('Enter')
      expect(onChange).toHaveBeenCalledWith('cherry')
      expect(list()).toBeNull()
   })

   it('closes on Escape without picking', () => {
      const onChange = vi.fn()
      render('apple', onChange)
      key('Enter')
      expect(list()).not.toBeNull()
      key('Escape')
      expect(list()).toBeNull()
      expect(onChange).not.toHaveBeenCalled()
   })

   it('jumps by type-ahead and cycles on a repeated letter', () => {
      render('cherry')
      key('b')
      expect(list()).not.toBeNull()
      expect(activeLabel()).toBe('Blueberry')
      key('a')
      expect(activeLabel()).toBe('Blueberry')
      key('Escape')
      render('cherry')
      vi.useFakeTimers()
      try {
         vi.advanceTimersByTime(1000)
         key('a')
         expect(activeLabel()).toBe('Apple')
         key('a')
         expect(activeLabel()).toBe('Apricot')
      } finally {
         vi.useRealTimers()
      }
   })

   it('closes on a press outside the list', () => {
      render('apple')
      act(() => trigger().click())
      act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
      expect(list()).toBeNull()
   })
})

describe('an option drawn as a sample', () => {
   it('shows its content in the list, its label as its name and on the trigger beside the trigger\'s own icon', () => {
      const options: SelectMenuOption<Fruit>[] = [{ value: 'apple', label: 'Apple', icon: 'x', labelContent: 'Sample' }, { value: 'cherry', label: 'Cherry' }]
      act(() => root.render(createElement(SelectMenu<Fruit>, { options, value: 'apple', onChange: () => {}, ariaLabel: 'Fruit', triggerIcon: 'i' })))
      const trigger = container.querySelector<HTMLElement>('[role="combobox"]')
      expect(trigger?.textContent).toBe('iApple')
      act(() => trigger?.click())
      const drawn = Array.from(document.querySelectorAll('[role="option"]'))
      expect(drawn.map(option => option.getAttribute('aria-label'))).toEqual(['Apple', null])
      expect(drawn[0].textContent).toContain('Sample')
   })
})
