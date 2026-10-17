// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { BinderSwitcher } from './BinderSwitcher'
import { LangProvider } from '../contexts/LangContext'
import { NativeBinderProvider, type NativeBinderControls } from '../contexts/NativeBinderContext'
import { BINDER_TABS_KEY } from '../lib/recovery/restoredTabs'

// The header switcher: Ctrl+Shift+O opens it on its search field, it lists the current Binder and every other one
// with its tab count, the search filters names and paths, the arrow keys and Enter switch, and Manage Binders opens
// Settings, Binders.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function makeControls(overrides: Partial<NativeBinderControls> = {}): NativeBinderControls {
   return {
      activePath: 'C:\\Binders\\A', activeName: 'Client work', busy: false, error: null, missingPaths: [],
      known: [
         { path: 'C:\\Binders\\A', name: 'Client work', lastOpenedAt: '2026-10-05T00:00:00Z' },
         { path: 'C:\\Binders\\B', name: 'Archive', lastOpenedAt: '2026-10-04T00:00:00Z' },
         { path: 'D:\\Thesis', name: 'Thesis', lastOpenedAt: '2026-10-03T00:00:00Z' },
         { path: 'F:\\USB\\Drafts', name: 'Old drafts', lastOpenedAt: '2026-10-02T00:00:00Z' },
      ],
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}),
      refreshBinders: vi.fn(), registerSwitchFlush: () => () => {}, pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
      ...overrides,
   }
}

function render(controls: NativeBinderControls, openTabCount = 3, onManage?: () => void): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
      createElement(NativeBinderProvider, { value: controls, children: createElement(BinderSwitcher, { openTabCount, onManage }) }) })))
}

function press(key = 'O', modifiers: KeyboardEventInit = { ctrlKey: true, shiftKey: true }): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key, ...modifiers, bubbles: true, cancelable: true })
   act(() => { (document.activeElement ?? document).dispatchEvent(event) })
   return event
}

function searchField(): HTMLInputElement {
   const input = document.querySelector<HTMLInputElement>('[data-binder-switcher] input')
   if (input === null) throw new Error('no search field')
   return input
}

function typeInto(input: HTMLInputElement, value: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      setter?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function rowNames(): string[] {
   return Array.from(document.querySelectorAll('[data-switcher-row]')).map(row => row.getAttribute('data-switcher-row') ?? '')
}

function highlightedRow(): string | null {
   return document.querySelector('[data-switcher-row].bg-hover')?.getAttribute('data-switcher-row') ?? null
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   localStorage.clear()
})

describe('Ctrl+Shift+O', () => {
   it('opens the switcher on its focused search field, and closes it again', () => {
      const controls = makeControls()
      render(controls)
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
      expect(press().defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(searchField())
      expect(controls.refreshBinders).toHaveBeenCalledTimes(1)
      act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })) })
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
   })

   it('waits while a dialog is open', () => {
      render(makeControls())
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.appendChild(dialog)
      press()
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
   })
})

describe('the list', () => {
   it('shows the current Binder, then every other present Binder with the tabs it brings back', () => {
      localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({
         'C:\\Binders\\B': { documentIds: ['one'], activeDocumentId: 'one' },
         'D:\\Thesis':     { documentIds: ['a', 'b', 'c', 'd'], activeDocumentId: 'c' },
      }))
      render(makeControls({ missingPaths: ['F:\\USB\\Drafts'] }))
      press()
      expect(document.querySelector('[data-switcher-current]')?.textContent).toContain('Client work')
      expect(rowNames()).toEqual(['C:\\Binders\\B', 'D:\\Thesis'])
      const rows = document.querySelectorAll('[data-switcher-row]')
      expect(rows[0].textContent).toContain('1 tab')
      expect(rows[1].textContent).toContain('4 tabs')
   })

   it('says a Binder with no kept tabs has none', () => {
      render(makeControls())
      press()
      expect(document.querySelector('[data-switcher-row]')?.textContent).toContain('No tabs')
   })

   it('says the current tabs stay with the Binder, in the singular for one, and nothing with none', () => {
      render(makeControls(), 3)
      press()
      expect(document.querySelector('[data-switcher-keep]')?.textContent).toBe('Its 3 tabs stay with it and come back when you return.')
      press()
      render(makeControls(), 1)
      press()
      expect(document.querySelector('[data-switcher-keep]')?.textContent).toBe('Its tab stays with it and comes back when you return.')
      press()
      render(makeControls(), 0)
      press()
      expect(document.querySelector('[data-switcher-keep]')).toBeNull()
   })

   it('offers New Binder, Open an existing Binder and Manage Binders, and no delete', () => {
      render(makeControls(), 3, () => {})
      press()
      const text = document.querySelector('[data-binder-switcher]')?.textContent ?? ''
      expect(text).toContain('New Binder...')
      expect(text).toContain('Open an existing Binder...')
      expect(text).toContain('Manage Binders...')
      expect(container.querySelector('[aria-label="Delete Binder"]')).toBeNull()
   })
})

describe('search and keyboard', () => {
   it('filters the other Binders by name and by path, and says when nothing matches', () => {
      render(makeControls())
      press()
      typeInto(searchField(), 'thes')
      expect(rowNames()).toEqual(['D:\\Thesis'])
      typeInto(searchField(), 'binders\\b')
      expect(rowNames()).toEqual(['C:\\Binders\\B'])
      typeInto(searchField(), 'zzz')
      expect(rowNames()).toEqual([])
      expect(document.body.textContent).toContain('No Binder matches "zzz".')
   })

   it('moves the highlight with the arrow keys, wrapping, and switches to it with Enter', () => {
      const controls = makeControls()
      render(controls)
      press()
      expect(highlightedRow()).toBe('C:\\Binders\\B')
      press('ArrowDown', {})
      expect(highlightedRow()).toBe('D:\\Thesis')
      press('ArrowDown', {})
      expect(highlightedRow()).toBe('F:\\USB\\Drafts')
      press('ArrowDown', {})
      expect(highlightedRow()).toBe('C:\\Binders\\B')
      press('ArrowUp', {})
      expect(highlightedRow()).toBe('F:\\USB\\Drafts')
      press('Enter', {})
      expect(controls.switchBinder).toHaveBeenCalledWith('F:\\USB\\Drafts')
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
   })

   it('switches to the first match on Enter while searching', () => {
      const controls = makeControls()
      render(controls)
      press()
      typeInto(searchField(), 'arch')
      press('Enter', {})
      expect(controls.switchBinder).toHaveBeenCalledWith('C:\\Binders\\B')
   })

   it('closes on Escape', () => {
      render(makeControls())
      press()
      press('Escape', {})
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
   })
})

describe('Manage Binders', () => {
   it('closes the list and hands over to Settings, Binders, where the full list lives', () => {
      const onManage = vi.fn()
      render(makeControls(), 3, onManage)
      press()
      const manage = Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Manage Binders...')
      act(() => manage?.click())
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
      expect(onManage).toHaveBeenCalledOnce()
      expect(document.querySelector('[data-manage-binders]')).toBeNull()
   })

   it('is left out where nothing handles it', () => {
      render(makeControls())
      press()
      expect(Array.from(document.querySelectorAll('button')).some(button => button.textContent === 'Manage Binders...')).toBe(false)
   })
})

describe('on the Main menu\'s rail', () => {
   function renderRail(controls: NativeBinderControls, props: { folded?: boolean; openRequested?: boolean; onOpenRequestHandled?: () => void } = {}): void {
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
         createElement(NativeBinderProvider, { value: controls, children: createElement(BinderSwitcher, { openTabCount: 2, look: 'rail', ...props }) }) })))
   }

   it('shows the name over the folder path, and opens the list on a click', () => {
      renderRail(makeControls())
      const trigger = container.querySelector<HTMLElement>('[data-rail-binder]')
      expect(trigger?.textContent).toBe('Client workC:\\Binders\\A')
      expect(trigger?.title).toBe('Client work. Switch Binder')
      act(() => { trigger?.click() })
      expect(document.querySelector('[data-switcher-current]')?.textContent).toContain('Client work')
      expect(rowNames()).toEqual(['C:\\Binders\\B', 'D:\\Thesis', 'F:\\USB\\Drafts'])
   })

   it('folds to the icon alone, the name kept as its label', () => {
      renderRail(makeControls(), { folded: true })
      const trigger = container.querySelector<HTMLElement>('[data-rail-binder]')
      expect(trigger?.textContent).toBe('')
      expect(trigger?.getAttribute('aria-label')).toBe('Client work')
   })

   it('opens once on a request, and says it did', () => {
      const handled = vi.fn()
      renderRail(makeControls(), { openRequested: true, onOpenRequestHandled: handled })
      expect(document.querySelector('[data-binder-switcher]')).not.toBeNull()
      expect(document.activeElement).toBe(searchField())
      expect(handled).toHaveBeenCalledOnce()
   })

   it('paints its list above the page: portaled to the body, fixed, on the popover layer', () => {
      renderRail(makeControls())
      act(() => { container.querySelector<HTMLElement>('[data-rail-binder]')?.click() })
      const list = document.querySelector<HTMLElement>('[data-binder-switcher]')!
      expect(container.contains(list)).toBe(false)
      expect(list.parentElement).toBe(document.body)
      expect(list.className).toContain('fixed')
      expect(list.className).toContain('z-[9999]')
   })

   it('keeps the 320 px list on screen when the rail head sits near the right edge', () => {
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
         return this.hasAttribute('data-binder-switcher') ? 320 : 0
      })
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
         return this.hasAttribute('data-binder-switcher') ? 400 : 0
      })
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
         return (this.contains(document.querySelector('[data-rail-binder]')) && this !== document.body
            ? new DOMRect(window.innerWidth - 100, 20, 240, 40)
            : new DOMRect(0, 0, 0, 0))
      })
      renderRail(makeControls())
      act(() => { container.querySelector<HTMLElement>('[data-rail-binder]')?.click() })
      const list = document.querySelector<HTMLElement>('[data-binder-switcher]')!
      expect(parseFloat(list.style.left) + 320).toBeLessThanOrEqual(window.innerWidth - 12)
      expect(parseFloat(list.style.left)).toBeGreaterThanOrEqual(12)
      vi.restoreAllMocks()
   })

   it('stays open on a press inside the list, and closes on a press outside', () => {
      renderRail(makeControls())
      act(() => { container.querySelector<HTMLElement>('[data-rail-binder]')?.click() })
      const list = document.querySelector<HTMLElement>('[data-binder-switcher]')!
      act(() => { list.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
      expect(document.querySelector('[data-binder-switcher]')).not.toBeNull()
      act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
      expect(document.querySelector('[data-binder-switcher]')).toBeNull()
   })

   it('draws nothing without a native Binder', () => {
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(BinderSwitcher, { openTabCount: 2, look: 'rail' }) })))
      expect(container.querySelector('[data-rail-binder]')).toBeNull()
   })
})
