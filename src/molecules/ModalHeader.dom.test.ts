// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ModalHeader } from './ModalHeader'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

function render(props: Parameters<typeof ModalHeader>[0]): HTMLElement {
   act(() => root.render(createElement(ModalHeader, props)))
   return host.querySelector<HTMLElement>('[data-modal-title-row]')!
}

describe('ModalHeader', () => {
   it('shows the title in band text, with no close button unless asked', () => {
      const row = render({ title: 'Save as' })
      expect(row.textContent).toBe('Save as')
      expect(row.classList.contains('text-band-text')).toBe(true)
      expect(row.querySelector('button')).toBeNull()
   })

   it('shows the subtitle in band muted', () => {
      const row = render({ title: 'Import', subtitle: '3 templates' })
      const subtitle = [...row.querySelectorAll('div')].find(element => element.textContent === '3 templates')
      expect(subtitle?.classList.contains('text-band-muted')).toBe(true)
   })

   it('closes from a labelled band button', () => {
      const onClose = vi.fn()
      const row = render({ title: 'Export', onClose, closeLabel: 'Close' })
      const close = row.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!
      expect(close.classList.contains('text-band-muted')).toBe(true)
      expect(close.classList.contains('hover:bg-band-hover')).toBe(true)
      act(() => close.click())
      expect(onClose).toHaveBeenCalledTimes(1)
   })

   it('places its own controls before the close button', () => {
      const row = render({
         title: 'Matrix',
         actions: createElement('button', { type: 'button', 'data-action': '' }, 'f(x)'),
         onClose: () => {},
         closeLabel: 'Cancel',
      })
      const buttons = [...row.querySelectorAll('button')]
      expect(buttons.map(button => button.getAttribute('aria-label') ?? button.textContent)).toEqual(['f(x)', 'Cancel'])
   })
})
