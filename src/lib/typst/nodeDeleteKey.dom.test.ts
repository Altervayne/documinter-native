// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { isNodeDeleteKey, selectionAfterRemoval } from './nodeDeleteKey'

// Real keydown events dispatched on real elements, read by a listener on the surface the way the page canvas and
// the Structure panel read them.

let surface: HTMLDivElement

beforeEach(() => {
   surface = document.createElement('div')
   surface.tabIndex = -1
   document.body.appendChild(surface)
})

afterEach(() => {
   document.body.innerHTML = ''
})

/** Appends `markup` inside `parent` and returns its first element. */
function place(markup: string, parent: Element = surface): HTMLElement {
   const holder = document.createElement('div')
   holder.innerHTML = markup
   const element = holder.firstElementChild as HTMLElement
   parent.appendChild(element)
   return element
}

/** Presses `key` on `target` and reports whether the surface would delete the selected node. */
function press(target: Element, key = 'Delete', init: KeyboardEventInit = {}): boolean {
   let deletes = false
   const listener = (event: KeyboardEvent): void => { deletes = isNodeDeleteKey(event, surface) }
   document.addEventListener('keydown', listener)
   target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
   document.removeEventListener('keydown', listener)
   return deletes
}

// ###########
// # TARGETS #
// ###########

describe('isNodeDeleteKey', () => {
   it('deletes on Delete and Backspace aimed at the surface or a plain element inside it', () => {
      const region = place('<button type="button">region</button>')
      expect(press(surface, 'Delete')).toBe(true)
      expect(press(surface, 'Backspace')).toBe(true)
      expect(press(region, 'Delete')).toBe(true)
   })

   it('ignores every other key and any modifier', () => {
      expect(press(surface, 'x')).toBe(false)
      expect(press(surface, 'Enter')).toBe(false)
      expect(press(surface, 'Delete', { ctrlKey: true })).toBe(false)
      expect(press(surface, 'Delete', { metaKey: true })).toBe(false)
      expect(press(surface, 'Backspace', { altKey: true })).toBe(false)
      expect(press(surface, 'Delete', { shiftKey: true })).toBe(false)
   })

   it('deletes once for a held key and never while an input method composes', () => {
      expect(press(surface, 'Delete', { repeat: true })).toBe(false)
      expect(press(surface, 'Backspace', { isComposing: true })).toBe(false)
   })

   it('stands down for a press something inside already handled', () => {
      const inner = place('<span>inner</span>')
      inner.addEventListener('keydown', event => event.preventDefault())
      expect(press(inner)).toBe(false)
   })

   it('never deletes while typing in a field, a text area, a select or editable text', () => {
      expect(press(place('<input type="text">'), 'Backspace')).toBe(false)
      expect(press(place('<textarea></textarea>'), 'Backspace')).toBe(false)
      expect(press(surface.appendChild(document.createElement('select')))).toBe(false)
      const editable = place('<div contenteditable="true"><span>text</span></div>')
      expect(press(editable.firstElementChild as Element, 'Backspace')).toBe(false)
      expect(press(place('<div contenteditable="false"><span>chrome</span></div>').firstElementChild as Element)).toBe(true)
   })

   it('never deletes from a menu, a list or a text box role inside the surface', () => {
      expect(press(place('<div role="menu"><button type="button">item</button></div>').firstElementChild as Element)).toBe(false)
      expect(press(place('<div role="listbox"><div role="option">a</div></div>').firstElementChild as Element)).toBe(false)
      expect(press(place('<div role="textbox">code</div>'))).toBe(false)
   })

   it('refuses a press from outside the surface, such as a portaled editor window', () => {
      const editorWindow = place('<div role="dialog" aria-modal="false"><button type="button">Close</button></div>', document.body)
      expect(press(editorWindow.firstElementChild as Element)).toBe(false)
   })

   it('still deletes when the surface itself lives in a floating panel window', () => {
      const panelWindow = place('<div role="dialog" aria-modal="false"></div>', document.body)
      panelWindow.appendChild(surface)
      expect(press(surface)).toBe(true)
   })

   it('never deletes while a menu, a popover or a modal is open over the app', () => {
      const menu = place('<div class="fixed z-[9999]">menu</div>', document.body)
      expect(press(surface)).toBe(false)
      menu.remove()
      const modal = place('<div class="fixed inset-0 z-[10000]">dialog</div>', document.body)
      expect(press(surface)).toBe(false)
      modal.remove()
      const ariaModal = place('<div role="dialog" aria-modal="true">dialog</div>', document.body)
      expect(press(surface)).toBe(false)
      ariaModal.remove()
      expect(press(surface)).toBe(true)
   })

   it('keeps deleting while a toast or a drag ghost shows, which never take the pointer', () => {
      place('<div class="fixed z-[9999] pointer-events-none">Saved</div>', document.body)
      expect(press(surface)).toBe(true)
   })
})

// #############
// # SELECTION #
// #############

describe('selectionAfterRemoval', () => {
   const siblings = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

   it('selects the next sibling', () => {
      expect(selectionAfterRemoval(siblings, 0)).toBe('b')
      expect(selectionAfterRemoval(siblings, 1)).toBe('c')
   })

   it('selects the previous sibling when the last one goes', () => {
      expect(selectionAfterRemoval(siblings, 2)).toBe('b')
   })

   it('selects nothing when the list empties', () => {
      expect(selectionAfterRemoval([{ id: 'only' }], 0)).toBeNull()
   })
})
