// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { BinderSwitcher } from './BinderSwitcher'
import { LangProvider } from '../contexts/LangContext'
import { NativeBinderProvider, type NativeBinderControls } from '../contexts/NativeBinderContext'

// Ctrl+Shift+O opens and closes the header Binder menu, the list of the other Binders to switch to.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const CONTROLS: NativeBinderControls = {
   activePath: 'C:\\Binders\\A', activeName: 'Client work', busy: false, error: null,
   known: [
      { path: 'C:\\Binders\\A', name: 'Client work', lastOpenedAt: '2026-10-02T00:00:00Z' },
      { path: 'C:\\Binders\\B', name: 'Archive', lastOpenedAt: '2026-10-01T00:00:00Z' },
   ],
   switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
   deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {}, pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
}

function press(): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: 'O', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })
   act(() => { document.dispatchEvent(event) })
   return event
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
      createElement(NativeBinderProvider, { value: CONTROLS, children: createElement(BinderSwitcher) }) })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('Ctrl+Shift+O', () => {
   it('opens the Binder menu with the other Binders, and closes it again', () => {
      expect(container.textContent).not.toContain('Archive')
      expect(press().defaultPrevented).toBe(true)
      expect(container.textContent).toContain('Archive')
      press()
      expect(container.textContent).not.toContain('Archive')
   })

   it('waits while a dialog is open', () => {
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.appendChild(dialog)
      press()
      expect(container.textContent).not.toContain('Archive')
   })
})
