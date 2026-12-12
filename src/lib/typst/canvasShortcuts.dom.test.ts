// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { canvasShortcutOf, isHistoryInput, isPageTextInput, typedTextOf, type CanvasShortcut } from './canvasShortcuts'

// Real keydown events dispatched on real elements, read by a listener on the surface the way the page canvas reads
// them.

let surface: HTMLDivElement

beforeEach(() => {
   surface = document.createElement('div')
   surface.tabIndex = -1
   document.body.appendChild(surface)
})

afterEach(() => {
   document.body.innerHTML = ''
})

function place(markup: string, parent: Element = surface): HTMLElement {
   const holder = document.createElement('div')
   holder.innerHTML = markup
   const element = holder.firstElementChild as HTMLElement
   parent.appendChild(element)
   return element
}

function press(target: Element, init: KeyboardEventInit): CanvasShortcut | null {
   let shortcut: CanvasShortcut | null = null
   const listener = (event: KeyboardEvent): void => { shortcut = canvasShortcutOf(event, surface) }
   document.addEventListener('keydown', listener)
   target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
   document.removeEventListener('keydown', listener)
   return shortcut
}

describe('canvasShortcutOf', () => {
   it('reads each shortcut on the canvas and on a region', () => {
      const region = place('<button type="button" data-region-id="para">region</button>')
      for (const target of [surface, region]) {
         expect(press(target, { key: 'F10', code: 'F10', shiftKey: true })).toBe('menu')
         expect(press(target, { key: 'ContextMenu', code: 'ContextMenu' })).toBe('menu')
         expect(press(target, { key: 'Enter', code: 'Enter' })).toBe('edit')
         expect(press(target, { key: 'd', code: 'KeyD', ctrlKey: true })).toBe('duplicate')
         expect(press(target, { key: 'ArrowUp', code: 'ArrowUp', altKey: true })).toBe('moveUp')
         expect(press(target, { key: 'ArrowDown', code: 'ArrowDown', altKey: true })).toBe('moveDown')
      }
   })

   it('reads the stacking keys: Ctrl with an arrow or a bracket steps one, Shift takes it to the end', () => {
      const keys: [KeyboardEventInit, CanvasShortcut][] = [
         [{ key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true }, 'bringForward'],
         [{ key: 'ArrowDown', code: 'ArrowDown', ctrlKey: true }, 'sendBackward'],
         [{ key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true, shiftKey: true }, 'bringToFront'],
         [{ key: 'ArrowDown', code: 'ArrowDown', ctrlKey: true, shiftKey: true }, 'sendToBack'],
         [{ key: ']', code: 'BracketRight', ctrlKey: true }, 'bringForward'],
         [{ key: '[', code: 'BracketLeft', ctrlKey: true }, 'sendBackward'],
         [{ key: '}', code: 'BracketRight', ctrlKey: true, shiftKey: true }, 'bringToFront'],
         [{ key: '{', code: 'BracketLeft', ctrlKey: true, shiftKey: true }, 'sendToBack'],
         // The Command key on macOS, and AltGr (Ctrl and Alt together) on a layout that types the brackets with it.
         [{ key: 'ArrowUp', code: 'ArrowUp', metaKey: true }, 'bringForward'],
         [{ key: ']', code: 'Minus', ctrlKey: true, altKey: true }, 'bringForward'],
         [{ key: '[', code: 'Digit5', ctrlKey: true, altKey: true }, 'sendBackward'],
      ]
      for (const [init, expected] of keys) expect(press(surface, init), JSON.stringify(init)).toBe(expected)
      // The arrows alone, with Alt, or with Alt and Shift keep their meaning; so do text-field targets.
      expect(press(surface, { key: 'ArrowUp', code: 'ArrowUp' })).toBeNull()
      expect(press(surface, { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true, altKey: true })).toBeNull()
      expect(press(surface, { key: ']', code: 'BracketRight' })).toBeNull()
      const input = place('<input type="text">')
      expect(press(input, { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true })).toBeNull()
   })

   it('finds Ctrl+D by its letter on AZERTY, and by its place on a layout without Latin letters', () => {
      expect(press(surface, { key: 'd', code: 'KeyD', ctrlKey: true })).toBe('duplicate')
      expect(press(surface, { key: 'D', code: 'KeyD', metaKey: true })).toBe('duplicate')
      expect(press(surface, { key: String.fromCodePoint(0x432), code: 'KeyD', ctrlKey: true })).toBe('duplicate')
      // On a layout whose key in D's place types another Latin letter, that letter's own key wins.
      expect(press(surface, { key: 'e', code: 'KeyD', ctrlKey: true })).toBeNull()
   })

   it('reads Cut, Copy and Paste by their letter, and by their place on a layout without Latin letters', () => {
      for (const [letter, code, shortcut] of [['x', 'KeyX', 'cut'], ['c', 'KeyC', 'copy'], ['v', 'KeyV', 'paste']] as const) {
         expect(press(surface, { key: letter, code, ctrlKey: true })).toBe(shortcut)
         expect(press(surface, { key: letter.toUpperCase(), code, metaKey: true })).toBe(shortcut)
         expect(press(surface, { key: String.fromCodePoint(0x44f), code, ctrlKey: true })).toBe(shortcut)
         // A layout whose key in that place types another Latin letter keeps that letter's own meaning.
         expect(press(surface, { key: 'q', code, ctrlKey: true })).toBeNull()
         expect(press(surface, { key: letter, code, ctrlKey: true, repeat: true })).toBeNull()
         expect(press(surface, { key: letter, code })).toBeNull()
         expect(press(surface, { key: letter, code, ctrlKey: true, shiftKey: true })).toBeNull()
         expect(press(surface, { key: letter, code, ctrlKey: true, altKey: true })).toBeNull()
      }
   })

   it('leaves native copy and paste to text fields, editable text, menus and windows', () => {
      const input = place('<input type="text">')
      const editable = place('<div contenteditable="true"><span>text</span></div>').firstElementChild as Element
      const menu = place('<div role="menu"><button type="button">item</button></div>').firstElementChild as Element
      const editorWindow = place('<div role="dialog" aria-modal="false"><button type="button">Close</button></div>', document.body)
      for (const target of [input, editable, menu, editorWindow.firstElementChild as Element]) {
         for (const [letter, code] of [['x', 'KeyX'], ['c', 'KeyC'], ['v', 'KeyV']]) {
            expect(press(target, { key: letter, code, ctrlKey: true })).toBeNull()
         }
      }
   })

   it('leaves Ctrl+Shift+D to the pane toggle and AltGr combinations alone', () => {
      expect(press(surface, { key: 'D', code: 'KeyD', ctrlKey: true, shiftKey: true })).toBeNull()
      expect(press(surface, { key: 'd', code: 'KeyD', ctrlKey: true, altKey: true })).toBeNull()
   })

   it('takes no Enter, arrow, D or F10 with the wrong modifiers', () => {
      expect(press(surface, { key: 'Enter', shiftKey: true })).toBeNull()
      expect(press(surface, { key: 'Enter', ctrlKey: true })).toBeNull()
      expect(press(surface, { key: 'ArrowUp' })).toBeNull()
      expect(press(surface, { key: 'ArrowUp', altKey: true, shiftKey: true })).toBeNull()
      expect(press(surface, { key: 'd' })).toBeNull()
      expect(press(surface, { key: 'F10' })).toBeNull()
   })

   it('reads P as the pen, by its letter or its place, with no modifier and no repeat', () => {
      expect(press(surface, { key: 'p', code: 'KeyP' })).toBe('pen')
      expect(press(surface, { key: 'P', code: 'KeyP' })).toBe('pen')
      expect(press(surface, { key: String.fromCodePoint(0x437), code: 'KeyP' })).toBe('pen')
      // A layout whose key in P's place types another Latin letter keeps that letter's own meaning.
      expect(press(surface, { key: 'o', code: 'KeyP' })).toBeNull()
      expect(press(surface, { key: 'p', code: 'KeyP', repeat: true })).toBeNull()
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
         expect(press(surface, { key: 'p', code: 'KeyP', ...modifier }), JSON.stringify(modifier)).toBeNull()
      }
   })

   it('never reads P while typing in a field or editable text, or from a menu', () => {
      const targets = [
         place('<input type="text">'),
         place('<textarea></textarea>'),
         place('<div contenteditable="true"><span>text</span></div>').firstElementChild as Element,
         place('<div role="textbox"><span>text</span></div>').firstElementChild as Element,
         place('<div role="menu"><button type="button">item</button></div>').firstElementChild as Element,
      ]
      for (const target of targets) expect(press(target, { key: 'p', code: 'KeyP' }), target.outerHTML).toBeNull()
   })

   it('runs no window or copy again on a held key, but moves again', () => {
      expect(press(surface, { key: 'Enter', repeat: true })).toBeNull()
      expect(press(surface, { key: 'd', code: 'KeyD', ctrlKey: true, repeat: true })).toBeNull()
      expect(press(surface, { key: 'ArrowDown', altKey: true, repeat: true })).toBe('moveDown')
      expect(press(surface, { key: 'ContextMenu', repeat: true })).toBe('menu')
   })

   it('never acts while typing in a field or editable text, or from a menu', () => {
      const input = place('<input type="text">')
      const editable = place('<div contenteditable="true"><span>text</span></div>').firstElementChild as Element
      const menu = place('<div role="menu"><button type="button">item</button></div>').firstElementChild as Element
      for (const target of [input, editable, menu]) {
         expect(press(target, { key: 'Enter' })).toBeNull()
         expect(press(target, { key: 'd', code: 'KeyD', ctrlKey: true })).toBeNull()
         expect(press(target, { key: 'ArrowUp', altKey: true })).toBeNull()
         expect(press(target, { key: 'F10', shiftKey: true })).toBeNull()
      }
   })

   it('never acts from a portaled window or a panel outside the canvas', () => {
      const editorWindow = place('<div role="dialog" aria-modal="false"><button type="button">Close</button></div>', document.body)
      const dataPanel = place('<div><span tabindex="-1">field</span></div>', document.body)
      for (const target of [editorWindow.firstElementChild as Element, dataPanel.firstElementChild as Element]) {
         expect(press(target, { key: 'ArrowUp', altKey: true })).toBeNull()
         expect(press(target, { key: 'd', code: 'KeyD', ctrlKey: true })).toBeNull()
      }
   })

   it('leaves Enter to a button of the page\'s chrome, which it activates', () => {
      const toolbar = place('<div data-selection-toolbar=""><button type="button">Duplicate</button></div>')
      const button = toolbar.firstElementChild as Element
      expect(press(button, { key: 'Enter' })).toBeNull()
      expect(press(button, { key: 'd', code: 'KeyD', ctrlKey: true })).toBe('duplicate')
      expect(press(place('<div data-break-marker-id="brk"><span>marker</span></div>').firstElementChild as Element, { key: 'Enter' })).toBe('edit')
   })

   it('stands down for a press something inside already handled, or one being composed', () => {
      const inner = place('<span>inner</span>')
      inner.addEventListener('keydown', event => event.preventDefault())
      expect(press(inner, { key: 'Enter' })).toBeNull()
      expect(press(surface, { key: 'Enter', isComposing: true })).toBeNull()
   })
})

function typed(target: Element, init: KeyboardEventInit): string | null {
   let text: string | null = null
   const listener = (event: KeyboardEvent): void => { text = typedTextOf(event, surface) }
   document.addEventListener('keydown', listener)
   target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
   document.removeEventListener('keydown', listener)
   return text
}

describe('typedTextOf', () => {
   it('reads the character a plain key types on the canvas and on a region, Shift and AltGr included', () => {
      const region = place('<button type="button" data-region-id="para">region</button>')
      for (const target of [surface, region]) {
         expect(typed(target, { key: 'a', code: 'KeyA' })).toBe('a')
         expect(typed(target, { key: 'P', code: 'KeyP', shiftKey: true })).toBe('P')
         expect(typed(target, { key: ' ', code: 'Space' })).toBe(' ')
         expect(typed(target, { key: '@', code: 'Digit0', ctrlKey: true, altKey: true })).toBe('@')
         expect(typed(target, { key: String.fromCodePoint(0x1F600) })).toBe(String.fromCodePoint(0x1F600))
      }
   })

   it('reads nothing for a named key, a shortcut, a held key, a composition, or a press it does not own', () => {
      for (const init of [
         { key: 'Enter' }, { key: 'Dead', code: 'BracketLeft' }, { key: 'ArrowUp' }, { key: 'd', ctrlKey: true }, { key: 'd', metaKey: true },
         { key: 'd', altKey: true }, { key: 'a', repeat: true }, { key: 'a', isComposing: true },
      ]) {
         expect(typed(surface, init), JSON.stringify(init)).toBeNull()
      }
      expect(typed(place('<input type="text">'), { key: 'a' })).toBeNull()
      expect(typed(place('<div data-selection-toolbar=""><button type="button">Bold</button></div>').firstElementChild as Element, { key: ' ' })).toBeNull()
   })
})

describe('the page text input', () => {
   it('is found by its mark, on itself and inside it', () => {
      const input = place('<div data-typst-text-input=""><span>inner</span></div>')
      expect(isPageTextInput(input)).toBe(true)
      expect(isPageTextInput(input.firstElementChild)).toBe(true)
      expect(isPageTextInput(place('<textarea></textarea>'))).toBe(false)
      expect(isPageTextInput(null)).toBe(false)
   })

   it('tells an input\'s own undo and redo from typing', () => {
      expect(isHistoryInput({ inputType: 'historyUndo' })).toBe(true)
      expect(isHistoryInput({ inputType: 'historyRedo' })).toBe(true)
      expect(isHistoryInput({ inputType: 'insertText' })).toBe(false)
   })
})
