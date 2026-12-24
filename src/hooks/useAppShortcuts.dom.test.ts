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
      hasDocument: true, mainMenuShown: false, kind: 'documint',
      togglePane: vi.fn(), undo: vi.fn(), redo: vi.fn(), save: vi.fn(), openExport: vi.fn(), newDocument: vi.fn(),
      toggleBinder: vi.fn(), toggleSettings: vi.fn(),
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

   it('runs the document\'s history from the Typst page\'s text input, whose text is the document\'s', () => {
      const value = mount(actions({ kind: 'typst' }))
      const input = document.createElement('textarea')
      input.setAttribute('data-typst-text-input', '')
      document.body.appendChild(input)
      input.focus()
      expect(press('z').defaultPrevented).toBe(true)
      press('y')
      press('Z', { shiftKey: true })
      expect(value.undo).toHaveBeenCalledOnce()
      expect(value.redo).toHaveBeenCalledTimes(2)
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

   it('opens the New document dialog on Ctrl+N, the Binder on Ctrl+O and Settings on Ctrl+,', () => {
      const value = mount(actions({ hasDocument: false }))
      expect(press('n').defaultPrevented).toBe(true)
      expect(press('o').defaultPrevented).toBe(true)
      expect(press(',', { code: 'Comma' }).defaultPrevented).toBe(true)
      expect(value.newDocument).toHaveBeenCalledOnce()
      expect(value.toggleBinder).toHaveBeenCalledOnce()
      expect(value.toggleSettings).toHaveBeenCalledOnce()
   })
})

describe('around them', () => {
   it('Ctrl+N, Ctrl+O and Ctrl+, wait while a dialog is open', () => {
      const value = mount(actions())
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.appendChild(dialog)
      press('n')
      press('o')
      press(',')
      expect(value.newDocument).not.toHaveBeenCalled()
      expect(value.toggleBinder).not.toHaveBeenCalled()
      expect(value.toggleSettings).not.toHaveBeenCalled()
   })

   it('the Main menu stands every document shortcut down, keeping the keys from the webview, but not Ctrl+N, Ctrl+O and Ctrl+,', () => {
      const value = mount(actions({ mainMenuShown: true }))
      for (const [key, shiftKey] of [['s', false], ['e', false], ['z', false], ['y', false], ['z', true], ['d', true], ['k', true], ['t', true], ['e', true]] as const) {
         expect(press(key, { shiftKey }).defaultPrevented).toBe(true)
      }
      press('n')
      press('o')
      press(',')
      expect(value.save).not.toHaveBeenCalled()
      expect(value.openExport).not.toHaveBeenCalled()
      expect(value.undo).not.toHaveBeenCalled()
      expect(value.redo).not.toHaveBeenCalled()
      expect(value.togglePane).not.toHaveBeenCalled()
      expect(value.newDocument).toHaveBeenCalledOnce()
      expect(value.toggleBinder).toHaveBeenCalledOnce()
      expect(value.toggleSettings).toHaveBeenCalledOnce()
   })

   it('the Main menu leaves undo to a focused field, as the documents do', () => {
      mount(actions({ mainMenuShown: true }))
      const field = document.createElement('input')
      document.body.appendChild(field)
      field.focus()
      expect(press('z').defaultPrevented).toBe(false)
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
      mount(actions({ kind: 'typst', toggleRulers: null, mainMenuShown: true }))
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

describe('Esc on the Main menu', () => {
   function escape(target: EventTarget = document): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      act(() => { target.dispatchEvent(event) })
      return event
   }

   it('goes back to the documents when nothing nearer is open', () => {
      const leaveMainMenu = vi.fn()
      mount(actions({ mainMenuShown: true, leaveMainMenu }))
      expect(escape().defaultPrevented).toBe(true)
      expect(leaveMainMenu).toHaveBeenCalledOnce()
   })

   it('does nothing in the workspace or with nothing open to go back to', () => {
      mount(actions({ leaveMainMenu: null }))
      expect(escape().defaultPrevented).toBe(false)
   })

   it('closes a modal, a menu, a list, the menu of an open trigger and a floating window first', () => {
      const leaveMainMenu = vi.fn()
      mount(actions({ mainMenuShown: true, leaveMainMenu }))
      const layers: [string, string][] = [['aria-modal', 'true'], ['role', 'menu'], ['role', 'listbox'], ['role', 'dialog']]
      for (const [name, value] of layers) {
         const layer = document.createElement('div')
         layer.setAttribute(name, value)
         document.body.appendChild(layer)
         escape()
         layer.remove()
      }
      const trigger = document.createElement('button')
      trigger.setAttribute('aria-haspopup', 'true')
      trigger.setAttribute('aria-expanded', 'true')
      document.body.appendChild(trigger)
      escape()
      trigger.remove()
      const floating = document.createElement('div')
      floating.className = 'paw-window'
      document.body.appendChild(floating)
      escape()
      floating.remove()
      expect(leaveMainMenu).not.toHaveBeenCalled()
      escape()
      expect(leaveMainMenu).toHaveBeenCalledOnce()
   })

   it('lets the layer that closes on Esc go first, even when it leaves the page before the Esc reaches the window', () => {
      const leaveMainMenu = vi.fn()
      mount(actions({ mainMenuShown: true, leaveMainMenu }))
      const menu = document.createElement('div')
      menu.setAttribute('role', 'menu')
      document.body.appendChild(menu)
      function closeMenu(event: KeyboardEvent): void { if (event.key === 'Escape') menu.remove() }
      document.addEventListener('keydown', closeMenu)
      escape()
      document.removeEventListener('keydown', closeMenu)
      expect(menu.isConnected).toBe(false)
      expect(leaveMainMenu).not.toHaveBeenCalled()
      escape()
      expect(leaveMainMenu).toHaveBeenCalledOnce()
   })

   it('clears a search field first, and the second Esc leaves', () => {
      const leaveMainMenu = vi.fn()
      mount(actions({ mainMenuShown: true, leaveMainMenu }))
      const search = document.createElement('input')
      search.value = 'report'
      search.addEventListener('keydown', event => { if (event.key === 'Escape') search.value = '' })
      document.body.appendChild(search)
      search.focus()
      escape(search)
      expect(search.value).toBe('')
      expect(leaveMainMenu).not.toHaveBeenCalled()
      escape(search)
      expect(leaveMainMenu).toHaveBeenCalledOnce()
   })

   it('stands aside for a handler that took the Esc, and for Esc with a modifier', () => {
      const leaveMainMenu = vi.fn()
      mount(actions({ mainMenuShown: true, leaveMainMenu }))
      function take(event: KeyboardEvent): void { event.preventDefault() }
      document.addEventListener('keydown', take)
      escape()
      document.removeEventListener('keydown', take)
      act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', shiftKey: true, bubbles: true, cancelable: true })) })
      expect(leaveMainMenu).not.toHaveBeenCalled()
   })
})

describe('on a section of the Main menu', () => {
   it('undoes in the section that has a history, never in the document behind it', () => {
      const sectionHistory = { undo: vi.fn(), redo: vi.fn() }
      const value = mount(actions({ mainMenuShown: true, sectionHistory }))
      press('z')
      press('y')
      press('Z', { shiftKey: true })
      expect(sectionHistory.undo).toHaveBeenCalledOnce()
      expect(sectionHistory.redo).toHaveBeenCalledTimes(2)
      expect(value.undo).not.toHaveBeenCalled()
      expect(value.redo).not.toHaveBeenCalled()
   })

   it('leaves the section\'s history alone from the workspace, and the document\'s on a section without one', () => {
      const sectionHistory = { undo: vi.fn(), redo: vi.fn() }
      const value = mount(actions({ sectionHistory }))
      press('z')
      expect(value.undo).toHaveBeenCalledOnce()
      expect(sectionHistory.undo).not.toHaveBeenCalled()
      const onHome = mount(actions({ mainMenuShown: true, sectionHistory: null }))
      expect(press('z').defaultPrevented).toBe(true)
      expect(onHome.undo).not.toHaveBeenCalled()
   })
})

describe('Ctrl+Shift+O', () => {
   it('asks for the Binder switcher from the workspace, and keeps the key from the webview', () => {
      const openBinderSwitcher = vi.fn()
      mount(actions({ openBinderSwitcher }))
      expect(press('O', { shiftKey: true }).defaultPrevented).toBe(true)
      expect(openBinderSwitcher).toHaveBeenCalledOnce()
   })

   it('leaves it to the rail\'s switcher on the Main menu, and does nothing off native', () => {
      const openBinderSwitcher = vi.fn()
      mount(actions({ mainMenuShown: true, openBinderSwitcher }))
      expect(press('O', { shiftKey: true }).defaultPrevented).toBe(false)
      mount(actions({ openBinderSwitcher: null }))
      expect(press('O', { shiftKey: true }).defaultPrevented).toBe(false)
      expect(openBinderSwitcher).not.toHaveBeenCalled()
   })

   it('waits while a dialog is open', () => {
      const openBinderSwitcher = vi.fn()
      mount(actions({ openBinderSwitcher }))
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.appendChild(dialog)
      press('O', { shiftKey: true })
      expect(openBinderSwitcher).not.toHaveBeenCalled()
   })
})
