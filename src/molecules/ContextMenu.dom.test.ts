// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ContextMenu, type ContextMenuEntry } from './ContextMenu'
import { SUBMENU_HOVER_DELAY_MS } from '../hooks/useContextMenuNavigation'
import { submenuPosition } from '../hooks/useViewportClampedPosition'

// The shared context menu: submenus (hover with a delay, Right / Enter, Left / Esc), the keys taken on the window
// before anything under the menu sees them, letter jump, segmented rows on the keyboard, readable disabled rows,
// and dismissal that treats the menu and its submenus as one tree.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let onClose: ReturnType<typeof vi.fn<() => void>>
let openerKeys: string[]
let documentKeys: string[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   onClose = vi.fn<() => void>()
   openerKeys = []
   documentKeys = []
   document.addEventListener('keydown', recordDocumentKey)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   document.removeEventListener('keydown', recordDocumentKey)
   vi.useRealTimers()
})

function recordDocumentKey(event: KeyboardEvent): void {
   documentKeys.push(event.key)
}

/** The menu over an opener that holds DOM focus and records every key it receives, as the canvas would. */
function render(entries: ContextMenuEntry[]): void {
   const opener = createElement('div', {
      'data-opener': '',
      tabIndex: 0,
      onKeyDown: (event: { key: string }) => { openerKeys.push(event.key) },
   }, 'opener')
   act(() => root.render(createElement(Fragment, null, opener, createElement(ContextMenu, { position: { x: 10, y: 10 }, entries, onClose }))))
   const element = container.querySelector<HTMLElement>('[data-opener]')
   element?.focus()
}

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
   const target = document.activeElement ?? document.body
   act(() => { target.dispatchEvent(event) })
   return event
}

function row(label: string): HTMLElement {
   const found = Array.from(document.body.querySelectorAll<HTMLElement>('[data-menu-row]'))
      .find(element => (element.querySelector('span:not([aria-hidden])')?.textContent ?? element.textContent) === label || element.textContent === label)
   if (found === undefined) throw new Error(`No row "${label}"`)
   return found
}

function focusedLabel(): string | null {
   const focused = document.body.querySelectorAll('[data-focused]')
   return focused.length === 0 ? null : focused[focused.length - 1].textContent
}

function hover(element: Element): void {
   act(() => { element.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
}

function unhover(element: Element): void {
   act(() => { element.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })) })
}

function levels(): number {
   return document.body.querySelectorAll('[data-context-menu]').length
}

function item(label: string, extra: Partial<Extract<ContextMenuEntry, { onSelect: () => void }>> = {}) {
   return { label, onSelect: vi.fn(), ...extra }
}

// ############
// # POSITION #
// ############

describe('submenuPosition', () => {
   const viewport = { width: 1000, height: 800 }
   const size = { width: 200, height: 300 }

   it('opens to the right of its row, its top on the row, overlapping the parent edge', () => {
      expect(submenuPosition({ top: 100, left: 300, right: 500 }, size, viewport)).toEqual({ top: 100, left: 496 })
   })

   it('flips to the left of the row at the right edge, 8 px inside the window', () => {
      expect(submenuPosition({ top: 100, left: 600, right: 800 }, size, viewport)).toEqual({ top: 100, left: 404 })
      expect(submenuPosition({ top: 100, left: 100, right: 900 }, size, viewport).left).toBe(8)
   })

   it('shifts up to stay 8 px above the bottom, and never past the top', () => {
      expect(submenuPosition({ top: 700, left: 300, right: 500 }, size, viewport).top).toBe(492)
      expect(submenuPosition({ top: 700, left: 300, right: 500 }, { width: 200, height: 900 }, viewport).top).toBe(8)
   })
})

// ############
// # SUBMENUS #
// ############

describe('a submenu', () => {
   function withSubmenu(): ContextMenuEntry[] {
      return [
         item('Duplicate'),
         { type: 'submenu', id: 'insert', label: 'Insert below', entries: [item('Paragraph'), item('Table')] },
         item('Delete', { danger: true }),
      ]
   }

   it('opens on hover only once the pointer rests on its row', () => {
      vi.useFakeTimers()
      render(withSubmenu())
      hover(row('Insert below'))
      expect(levels()).toBe(1)
      act(() => { vi.advanceTimersByTime(SUBMENU_HOVER_DELAY_MS - 1) })
      expect(levels()).toBe(1)
      act(() => { vi.advanceTimersByTime(1) })
      expect(levels()).toBe(2)
      expect(row('Insert below').getAttribute('aria-expanded')).toBe('true')
   })

   it('keeps its submenu when the pointer crosses a sibling on its way into it', () => {
      vi.useFakeTimers()
      render(withSubmenu())
      hover(row('Insert below'))
      act(() => { vi.advanceTimersByTime(SUBMENU_HOVER_DELAY_MS) })
      hover(row('Delete'))
      unhover(row('Delete'))
      hover(document.body.querySelector('[data-menu-level="1"]') as Element)
      act(() => { vi.advanceTimersByTime(SUBMENU_HOVER_DELAY_MS * 2) })
      expect(levels()).toBe(2)
   })

   it('opens on Right or Enter on its first item, and closes on Left or Esc back on its row', () => {
      render(withSubmenu())
      key('ArrowDown')
      key('ArrowDown')
      expect(focusedLabel()).toBe('Insert below')
      key('ArrowRight')
      expect(levels()).toBe(2)
      expect(focusedLabel()).toBe('Paragraph')
      key('ArrowLeft')
      expect(levels()).toBe(1)
      expect(focusedLabel()).toBe('Insert below')
      key('Enter')
      expect(levels()).toBe(2)
      expect(focusedLabel()).toBe('Paragraph')
      key('Escape')
      expect(levels()).toBe(1)
      expect(onClose).not.toHaveBeenCalled()
      key('Escape')
      expect(onClose).toHaveBeenCalledTimes(1)
   })

   it('runs a submenu item with Enter and closes the menu', () => {
      const entries = withSubmenu()
      render(entries)
      key('ArrowDown')
      key('ArrowDown')
      key('ArrowRight')
      key('ArrowDown')
      key('Enter')
      const submenu = entries[1] as Extract<ContextMenuEntry, { type: 'submenu' }>
      expect((submenu.entries[1] as { onSelect: () => void }).onSelect).toHaveBeenCalledTimes(1)
      expect(onClose).toHaveBeenCalledTimes(1)
   })

   it('opens at once on a click, and a press inside it is not outside the menu', () => {
      render(withSubmenu())
      act(() => { row('Insert below').click() })
      expect(levels()).toBe(2)
      act(() => { row('Table').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(onClose).not.toHaveBeenCalled()
      act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(onClose).toHaveBeenCalledTimes(1)
   })

   it('wears the menu roles', () => {
      render(withSubmenu())
      expect(document.body.querySelector('[data-menu-level="0"]')?.getAttribute('role')).toBe('menu')
      expect(row('Insert below').getAttribute('aria-haspopup')).toBe('menu')
      expect(row('Insert below').getAttribute('aria-expanded')).toBe('false')
      expect(row('Duplicate').getAttribute('role')).toBe('menuitem')
   })
})

// ########
// # KEYS #
// ########

describe('the keys', () => {
   it('walk the items with Up, Down, Home and End, skipping disabled ones', () => {
      render([item('Edit'), item('Move up', { disabled: true }), item('Move down'), { type: 'separator' }, item('Delete')])
      expect(focusedLabel()).toBeNull()
      key('ArrowDown')
      expect(focusedLabel()).toBe('Edit')
      key('ArrowDown')
      expect(focusedLabel()).toBe('Move down')
      key('ArrowUp')
      expect(focusedLabel()).toBe('Edit')
      key('End')
      expect(focusedLabel()).toBe('Delete')
      key('Home')
      expect(focusedLabel()).toBe('Edit')
   })

   it('jump to the next item starting with a letter, skipping disabled ones, accents and case aside', () => {
      render([item('Duplicate'), item('Delete', { disabled: true }), item('Edit in window'), item('Duplicate all'), item('Éditer')])
      key('d')
      expect(focusedLabel()).toBe('Duplicate')
      key('d')
      expect(focusedLabel()).toBe('Duplicate all')
      key('E')
      expect(focusedLabel()).toBe('Éditer')
      key('e')
      expect(focusedLabel()).toBe('Edit in window')
   })

   it('run the focused item with Enter and close the menu', () => {
      const edit = item('Edit')
      render([edit, item('Delete')])
      key('Enter')
      expect(edit.onSelect).not.toHaveBeenCalled()
      key('ArrowDown')
      key('Enter')
      expect(edit.onSelect).toHaveBeenCalledTimes(1)
      expect(onClose).toHaveBeenCalledTimes(1)
   })

   it('never reach what is under the menu, which keeps the DOM focus', () => {
      render([item('Edit'), item('Delete')])
      const opener = document.activeElement
      for (const name of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'x', 'Escape']) {
         const event = key(name)
         expect(event.defaultPrevented).toBe(true)
      }
      expect(openerKeys).toEqual([])
      expect(documentKeys).toEqual([])
      expect(document.activeElement).toBe(opener)
   })

   it('let Ctrl+Z, the other shortcuts and Tab through', () => {
      render([item('Edit')])
      const undo = key('z', { ctrlKey: true })
      key('Tab')
      key('Delete')
      expect(undo.defaultPrevented).toBe(false)
      expect(openerKeys).toEqual(['z', 'Tab', 'Delete'])
      expect(documentKeys).toEqual(['z', 'Tab', 'Delete'])
   })
})

// ############
// # DISABLED #
// ############

describe('a disabled row', () => {
   it('shows its reason as a hint and a tooltip, stays hoverable, and runs nothing', () => {
      const moveUp = item('Move up', { disabled: true, hint: 'First block', title: 'This block is already first.' })
      render([moveUp, item('Delete')])
      const element = row('Move upFirst block')
      expect(element.hasAttribute('disabled')).toBe(false)
      expect(element.getAttribute('aria-disabled')).toBe('true')
      expect(element.title).toBe('This block is already first.')
      expect(element.className).toContain('text-faint')
      expect(element.className).not.toContain('opacity-')
      const hint = Array.from(element.querySelectorAll('span')).find(span => span.textContent === 'First block')
      expect(hint?.className).toContain('text-muted')
      hover(element)
      expect(focusedLabel()).toBeNull()
      act(() => { element.click() })
      expect(moveUp.onSelect).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
   })
})

// ################
// # SEGMENTED    #
// ################

describe('a segmented row', () => {
   it('joins the focus and changes its value with Left and Right, the menu staying open', () => {
      const onChange = vi.fn()
      render([
         item('Rulers'),
         { type: 'segmented', label: 'Units', value: 'mm', options: [{ value: 'mm', label: 'mm' }, { value: 'cm', label: 'cm' }, { value: 'in', label: 'in' }], onChange },
         item('Hide rulers'),
      ])
      key('ArrowDown')
      key('ArrowDown')
      expect(focusedLabel()).toContain('Units')
      key('ArrowRight')
      expect(onChange).toHaveBeenLastCalledWith('cm')
      key('ArrowLeft')
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onClose).not.toHaveBeenCalled()
      key('ArrowDown')
      expect(focusedLabel()).toBe('Hide rulers')
   })
})

// ##############
// # KEEPS OPEN #
// ##############

describe('an item that keeps the menu open', () => {
   it('runs and leaves the menu open, by a click or by Enter', () => {
      const lock = item('Locked', { keepsOpen: true })
      render([lock, item('Delete')])
      act(() => { row('Locked').click() })
      key('ArrowDown')
      key('Enter')
      expect(lock.onSelect).toHaveBeenCalledTimes(2)
      expect(onClose).not.toHaveBeenCalled()
   })
})

// #############
// # DISMISSAL #
// #############

describe('dismissal', () => {
   it('keeps the menu open on a scroll inside it, and closes it on a page scroll', () => {
      render([item('Edit')])
      const menu = document.body.querySelector('[data-menu-level="0"]') as Element
      act(() => { menu.dispatchEvent(new Event('scroll')) })
      expect(onClose).not.toHaveBeenCalled()
      act(() => { container.dispatchEvent(new Event('scroll')) })
      expect(onClose).toHaveBeenCalledTimes(1)
   })

   it('closes the submenus on a scroll of the menu holding their row', () => {
      render([{ type: 'submenu', id: 'zoom', label: 'Zoom', entries: [item('Fit width')] }])
      act(() => { row('Zoom').click() })
      expect(levels()).toBe(2)
      act(() => { document.body.querySelector('[data-menu-level="0"]')?.dispatchEvent(new Event('scroll')) })
      expect(levels()).toBe(1)
      expect(onClose).not.toHaveBeenCalled()
   })
})

// ###########
// # REBUILT #
// ###########

describe('entries rebuilt on every render', () => {
   it('keep the focus and the open submenu on the same ids', () => {
      const build = (lead: string[]): ContextMenuEntry[] => [
         ...lead.map(label => item(label)),
         item('Duplicate', { id: 'duplicate' }),
         { type: 'submenu', id: 'insert', label: 'Insert below', entries: [item('Paragraph', { id: 'paragraph' }), item('Table', { id: 'table' })] },
      ]
      render(build([]))
      key('ArrowDown')
      key('ArrowDown')
      key('ArrowRight')
      key('ArrowDown')
      expect(focusedLabel()).toBe('Table')
      render(build(['Edit in window', 'Replace...']))
      expect(levels()).toBe(2)
      expect(focusedLabel()).toBe('Table')
      key('ArrowLeft')
      expect(focusedLabel()).toBe('Insert below')
   })
})

// ###########
// # PREVIEW #
// ###########

describe('an item preview', () => {
   it('runs while the item holds the focus by pointer or keys, and ends on leave and on close', () => {
      const calls: string[] = []
      const select = (name: string) => item(name, { onPreview: previewing => calls.push(`${name}:${previewing}`) })
      render([select('Grid row'), select('Repeat')])
      hover(row('Grid row'))
      unhover(row('Grid row'))
      key('ArrowDown')
      key('ArrowDown')
      act(() => root.render(createElement(Fragment)))
      expect(calls).toEqual(['Grid row:true', 'Grid row:false', 'Grid row:true', 'Grid row:false', 'Repeat:true', 'Repeat:false'])
   })
})

// ############
// # CLAMPING #
// ############

describe('the clamp', () => {
   it('measures the menu at its layout size, not its box while the opening animation scales it down', () => {
      // A 1000 px tall menu drawn at 0.97 on its first frame: the box reads 970 px, the layout 1000 px.
      const offsetHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(1000)
      const offsetWidth = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
      const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 194, 970))
      const innerHeight = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1100)
      act(() => root.render(createElement(ContextMenu, { position: { x: 10, y: 900 }, entries: [item('Edit')], onClose })))
      const menu = document.querySelector<HTMLElement>('[role="menu"]')
      expect(menu?.style.top).toBe('88px')
      for (const spy of [offsetHeight, offsetWidth, box, innerHeight]) spy.mockRestore()
   })
})
