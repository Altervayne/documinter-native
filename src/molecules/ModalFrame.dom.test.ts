// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ModalFrame } from './ModalFrame'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   // A transformed, clipping parent, like an editor window: the frame must not sit inside it.
   host.style.transform = 'scale(1)'
   host.style.overflow = 'hidden'
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

function render(props: Parameters<typeof ModalFrame>[0]): void {
   act(() => root.render(createElement(ModalFrame, props)))
}

function scrims(): HTMLElement[] {
   return [...document.body.querySelectorAll<HTMLElement>('[data-modal-scrim]')]
}

function press(element: Element): void {
   act(() => { element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
}

describe('ModalFrame', () => {
   it('sits on the body, on the modal layer, behind one 40% scrim, centered with 32 px clear on every side', () => {
      render({ children: 'Body', label: 'A dialog' })
      const [scrim] = scrims()
      expect(scrim.parentElement).toBe(document.body)
      expect(host.contains(scrim)).toBe(false)
      for (const name of ['fixed', 'inset-0', 'z-[10000]', 'bg-black/40', 'p-8', 'flex', 'items-center', 'justify-center']) {
         expect(scrim.classList.contains(name)).toBe(true)
      }
      const panel = scrim.firstElementChild as HTMLElement
      expect(panel.getAttribute('role')).toBe('dialog')
      expect(panel.getAttribute('aria-modal')).toBe('true')
      expect(panel.getAttribute('aria-label')).toBe('A dialog')
      // The scrim's padding is the 32 px clear; the panel fills at most what is left, so its height is capped at
      // the window less 64 px.
      for (const name of ['flex', 'flex-col', 'max-h-full']) expect(panel.classList.contains(name)).toBe(true)
   })

   it('keeps the header and the footer outside the body, and only the body scrolls', () => {
      render({ children: 'Body', header: 'Title', footer: 'Buttons' })
      const panel = scrims()[0].firstElementChild as HTMLElement
      const parts = [...panel.children] as HTMLElement[]
      expect(parts.map(part => Object.keys(part.dataset)[0])).toEqual(['modalHeader', 'modalBody', 'modalFooter'])
      const [header, body, footer] = parts
      expect(header.classList.contains('shrink-0')).toBe(true)
      expect(footer.classList.contains('shrink-0')).toBe(true)
      expect(body.classList.contains('overflow-y-auto')).toBe(true)
      expect(body.classList.contains('min-h-0')).toBe(true)
      expect(body.textContent).toBe('Body')
   })

   it('lets a body that scrolls inside itself shrink instead', () => {
      render({ children: 'Body', scrollBody: false })
      const body = document.body.querySelector<HTMLElement>('[data-modal-body]')
      expect(body?.classList.contains('overflow-y-auto')).toBe(false)
      expect(body?.classList.contains('overflow-hidden')).toBe(true)
      expect(body?.classList.contains('min-h-0')).toBe(true)
   })

   it('draws its own card unless the content brings one', () => {
      render({ children: 'Body' })
      expect((scrims()[0].firstElementChild as HTMLElement).classList.contains('bg-dialog')).toBe(true)
      render({ children: 'Body', bare: true })
      expect((scrims()[0].firstElementChild as HTMLElement).classList.contains('bg-dialog')).toBe(false)
   })

   it('puts the header on the band, the strip between the header and the body, the footer in front', () => {
      render({ children: 'Body', header: 'Title', strip: 'Choice', footer: 'Buttons' })
      const panel = scrims()[0].firstElementChild as HTMLElement
      const parts = [...panel.children] as HTMLElement[]
      expect(parts.map(part => Object.keys(part.dataset)[0])).toEqual(['modalHeader', 'modalStrip', 'modalBody', 'modalFooter'])
      const [header, strip, , footer] = parts
      expect(header.classList.contains('bg-band')).toBe(true)
      expect(header.classList.contains('text-band-text')).toBe(true)
      for (const name of ['shrink-0', 'bg-strip', 'border-b', 'border-border']) expect(strip.classList.contains(name)).toBe(true)
      expect(strip.textContent).toBe('Choice')
      expect(footer.classList.contains('bg-footer')).toBe(true)
   })

   it('draws no surface of its own around bare content', () => {
      render({ children: 'Body', bare: true })
      const panel = scrims()[0].firstElementChild as HTMLElement
      expect(panel.querySelector('[data-modal-header], [data-modal-strip], [data-modal-footer]')).toBeNull()
      for (const name of ['bg-dialog', 'bg-band', 'bg-strip', 'bg-footer']) expect(panel.classList.contains(name)).toBe(false)
   })

   it('dismisses on a press on the scrim only, never on one inside the dialog', () => {
      const onDismiss = vi.fn()
      render({ children: createElement('button', { type: 'button' }, 'Inside'), onDismiss })
      press(document.body.querySelector('button') as HTMLButtonElement)
      expect(onDismiss).not.toHaveBeenCalled()
      press(scrims()[0])
      expect(onDismiss).toHaveBeenCalledTimes(1)
   })

   it('closes only the dialog on top when two are stacked', () => {
      const outer = vi.fn()
      const inner = vi.fn()
      render({ onDismiss: outer, children: createElement(ModalFrame, { onDismiss: inner, children: 'Question' }) })
      const stacked = scrims()
      expect(stacked).toHaveLength(2)
      press(stacked.find(scrim => scrim.textContent === 'Question') as HTMLElement)
      expect(inner).toHaveBeenCalledTimes(1)
      expect(outer).not.toHaveBeenCalled()
   })

   it('carries the data attributes and the key handler of its dialog', () => {
      const onKeyDown = vi.fn()
      render({ children: 'Body', dataAttributes: { 'data-new-document-dialog': '' }, onKeyDown })
      const panel = document.body.querySelector<HTMLElement>('[data-new-document-dialog]')
      expect(panel?.getAttribute('role')).toBe('dialog')
      act(() => { panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(onKeyDown).toHaveBeenCalledTimes(1)
   })
})
