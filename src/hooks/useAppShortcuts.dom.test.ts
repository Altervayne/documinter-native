// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useAppShortcuts, type AppShortcutActions } from './useAppShortcuts'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function actions(overrides: Partial<AppShortcutActions> = {}): AppShortcutActions {
   return {
      hasDocument: true, binderOpen: false, kind: 'documint',
      togglePane: vi.fn(), undo: vi.fn(), redo: vi.fn(), save: vi.fn(), openExport: vi.fn(), newDocument: vi.fn(), openBinder: vi.fn(),
      ...overrides,
   }
}

function Harness({ value }: { value: AppShortcutActions }) {
   useAppShortcuts(value)
   return null
}

function mount(value: AppShortcutActions): AppShortcutActions {
   act(() => root.render(createElement(Harness, { value })))
   return value
}

function press(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true, ...options })
   act(() => { document.dispatchEvent(event) })
   return event
}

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

describe('with a document open', () => {
   it('saves, exports, undoes, redoes and toggles the panes', () => {
      const value = mount(actions())
      press('s')
      press('e')
      press('z')
      press('y')
      press('Z', { shiftKey: true })
      press('D', { shiftKey: true })
      press('T', { shiftKey: true })
      expect(value.save).toHaveBeenCalledOnce()
      expect(value.openExport).toHaveBeenCalledOnce()
      expect(value.undo).toHaveBeenCalledOnce()
      expect(value.redo).toHaveBeenCalledTimes(2)
      expect(value.togglePane).toHaveBeenNthCalledWith(1, 'wysiwyg')
      expect(value.togglePane).toHaveBeenNthCalledWith(2, 'typst')
   })

   it('toggles the source of a Typst document on Ctrl+Shift+T', () => {
      const value = mount(actions({ kind: 'typst' }))
      press('t', { shiftKey: true })
      expect(value.togglePane).toHaveBeenCalledWith('typst-source')
   })

   it('leaves undo to a focused text field', () => {
      const value = mount(actions())
      const field = document.createElement('input')
      document.body.appendChild(field)
      field.focus()
      expect(press('z').defaultPrevented).toBe(false)
      expect(value.undo).not.toHaveBeenCalled()
   })
})

describe('with no document open', () => {
   it('does nothing on the document shortcuts, yet keeps them from the webview', () => {
      const value = mount(actions({ hasDocument: false }))
      for (const [key, shiftKey] of [['s', false], ['e', false], ['z', false], ['y', false], ['z', true], ['d', true], ['k', true], ['t', true], ['e', true]] as const) {
         expect(press(key, { shiftKey }).defaultPrevented).toBe(true)
      }
      expect(value.save).not.toHaveBeenCalled()
      expect(value.openExport).not.toHaveBeenCalled()
      expect(value.undo).not.toHaveBeenCalled()
      expect(value.redo).not.toHaveBeenCalled()
      expect(value.togglePane).not.toHaveBeenCalled()
   })

   it('opens the New document dialog on Ctrl+N and the Binder on Ctrl+O', () => {
      const value = mount(actions({ hasDocument: false }))
      expect(press('n').defaultPrevented).toBe(true)
      expect(press('o').defaultPrevented).toBe(true)
      expect(value.newDocument).toHaveBeenCalledOnce()
      expect(value.openBinder).toHaveBeenCalledOnce()
   })
})

describe('around them', () => {
   it('Ctrl+N and Ctrl+O wait while a dialog is open', () => {
      const value = mount(actions())
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.appendChild(dialog)
      press('n')
      press('o')
      expect(value.newDocument).not.toHaveBeenCalled()
      expect(value.openBinder).not.toHaveBeenCalled()
   })

   it('the Binder view stands save, export and undo down, but not Ctrl+N and Ctrl+O', () => {
      const value = mount(actions({ binderOpen: true }))
      press('s')
      press('e')
      press('z')
      press('n')
      press('o')
      expect(value.save).not.toHaveBeenCalled()
      expect(value.openExport).not.toHaveBeenCalled()
      expect(value.undo).not.toHaveBeenCalled()
      expect(value.newDocument).toHaveBeenCalledOnce()
      expect(value.openBinder).toHaveBeenCalledOnce()
   })

   it('ignores a key without Ctrl or with Alt', () => {
      const value = mount(actions())
      press('s', { ctrlKey: false })
      press('s', { altKey: true })
      expect(value.save).not.toHaveBeenCalled()
   })
})

describe('the page zoom of a Typst document', () => {
   it('fits the width on Ctrl+0 and shows the actual size on Ctrl+1, read from the key an AZERTY keyboard types them on', () => {
      const zoom = vi.fn()
      mount(actions({ kind: 'typst', zoom }))
      const fit = press('à', { code: 'Digit0' })
      const actual = press('&', { code: 'Digit1' })
      expect(zoom).toHaveBeenNthCalledWith(1, { kind: 'set', zoom: { kind: 'fitWidth' } })
      expect(zoom).toHaveBeenNthCalledWith(2, { kind: 'set', zoom: { kind: 'percent', percent: 100 } })
      expect(fit.defaultPrevented && actual.defaultPrevented).toBe(true)
   })

   it('zooms in on Ctrl+= and Ctrl++ (Shift held), out on Ctrl+-', () => {
      const zoom = vi.fn()
      const value = mount(actions({ kind: 'typst', zoom }))
      press('=', { code: 'Equal' })
      press('+', { code: 'Equal', shiftKey: true })
      press('-', { code: 'Digit6' })
      expect(zoom.mock.calls.map(call => call[0])).toEqual([
         { kind: 'step', direction: 1 },
         { kind: 'step', direction: 1 },
         { kind: 'step', direction: -1 },
      ])
      expect(value.togglePane).not.toHaveBeenCalled()
   })

   it('leaves the zoom keys alone while no Typst page is shown', () => {
      mount(actions({ kind: 'typst', zoom: null }))
      expect(press('0', { code: 'Digit0' }).defaultPrevented).toBe(false)
   })

   it('still toggles the panes and undoes with the zoom on', () => {
      const zoom = vi.fn()
      const value = mount(actions({ kind: 'typst', zoom }))
      press('e', { shiftKey: true })
      press('z')
      expect(value.togglePane).toHaveBeenCalledWith('typst-canvas')
      expect(value.undo).toHaveBeenCalledOnce()
      expect(zoom).not.toHaveBeenCalled()
   })
})

describe('the rulers of a Typst page', () => {
   it('toggle on Ctrl+R, and the webview never reloads', () => {
      const toggleRulers = vi.fn()
      mount(actions({ kind: 'typst', toggleRulers }))
      const event = press('r', { code: 'KeyR' })
      expect(toggleRulers).toHaveBeenCalledOnce()
      expect(event.defaultPrevented).toBe(true)
   })

   it('still take Ctrl+R from the reload with no page shown, or in the Binder', () => {
      mount(actions({ kind: 'typst', toggleRulers: null, binderOpen: true }))
      expect(press('r', { code: 'KeyR' }).defaultPrevented).toBe(true)
   })

   it('read the R a layout types, and the key in its place on a layout without Latin letters', () => {
      const toggleRulers = vi.fn()
      mount(actions({ kind: 'typst', toggleRulers }))
      // Dvorak types P on the key in R's place: Ctrl+P is not the rulers.
      expect(press('p', { code: 'KeyR' }).defaultPrevented).toBe(false)
      // A Cyrillic layout types the letter ka there.
      press('\u043a', { code: 'KeyR' })
      // Dvorak's R key, wherever it sits.
      press('r', { code: 'KeyO' })
      expect(toggleRulers).toHaveBeenCalledTimes(2)
   })

   it('leave Ctrl+Shift+R alone', () => {
      const toggleRulers = vi.fn()
      mount(actions({ kind: 'typst', toggleRulers }))
      expect(press('R', { code: 'KeyR', shiftKey: true }).defaultPrevented).toBe(false)
      expect(toggleRulers).not.toHaveBeenCalled()
   })
})

describe('Ctrl+D on a Typst page', () => {
   it('never reaches the webview while a Typst page is shown, on QWERTY, AZERTY and a layout without Latin letters', () => {
      mount(actions({ kind: 'typst', takesDuplicateKey: true }))
      expect(press('d', { code: 'KeyD' }).defaultPrevented).toBe(true)
      expect(press('\u0432', { code: 'KeyD' }).defaultPrevented).toBe(true)
   })

   it('is left alone with no Typst page shown, and Ctrl+Shift+D keeps toggling the pane', () => {
      const value = mount(actions({ kind: 'typst', takesDuplicateKey: false }))
      expect(press('d', { code: 'KeyD' }).defaultPrevented).toBe(false)
      act(() => root.render(createElement(Harness, { value: { ...value, takesDuplicateKey: true } })))
      press('D', { code: 'KeyD', shiftKey: true })
      expect(value.togglePane).toHaveBeenCalledWith('wysiwyg')
   })
})

describe('the guides of a Typst page', () => {
   it('toggle on Ctrl+; and leave the rulers alone', () => {
      const toggleGuides = vi.fn()
      const toggleRulers = vi.fn()
      mount(actions({ kind: 'typst', toggleGuides, toggleRulers }))
      const event = press(';', { code: 'Semicolon' })
      expect(event.defaultPrevented).toBe(true)
      expect([toggleGuides.mock.calls.length, toggleRulers.mock.calls.length]).toEqual([1, 0])
   })

   it('read the semicolon wherever the layout types it: AZERTY unshifted, German with Shift', () => {
      const toggleGuides = vi.fn()
      mount(actions({ kind: 'typst', toggleGuides }))
      press(';', { code: 'Comma' })
      press(';', { code: 'Comma', shiftKey: true })
      expect(toggleGuides).toHaveBeenCalledTimes(2)
   })

   it('take the key in its US place where it types a letter outside ASCII, never a colon or an ASCII letter', () => {
      const toggleGuides = vi.fn()
      mount(actions({ kind: 'typst', toggleGuides }))
      press('\u00f6', { code: 'Semicolon' })
      press('\u0436', { code: 'Semicolon' })
      expect(toggleGuides).toHaveBeenCalledTimes(2)
      // Shift+; is a colon; Dvorak types S on that key, which is Ctrl+S.
      expect(press(':', { code: 'Semicolon', shiftKey: true }).defaultPrevented).toBe(false)
      press('s', { code: 'Semicolon' })
      expect(toggleGuides).toHaveBeenCalledTimes(2)
   })

   it('do nothing with no page shown', () => {
      mount(actions({ kind: 'typst', toggleGuides: null }))
      expect(() => press(';', { code: 'Semicolon' })).not.toThrow()
   })
})
