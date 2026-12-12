// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ViewMenu, type ViewMenuGroup } from './ViewMenu'
import { SUBMENU_HOVER_DELAY_MS } from '../hooks/useContextMenuNavigation'
import { translations, type T } from '../lib/i18n'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { pageViewGroup, type PageViewInput } from '../lib/typst/pageViewMenu'
import type { PaneId, PaneNode } from '../types'

// View > Page view of a Typst document: a titled group after the workspace panes, each zoom with its keys and the
// current one checked; running one closes the menu.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const t = translations.en as T
const LAYOUT: PaneNode = { kind: 'leaf', paneId: 'typst-canvas' }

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

function openMenu(pageView: ViewMenuGroup | null): void {
   const menu = createElement(ViewMenu, { kind: 'typst', paneLayout: LAYOUT, onTogglePanel: () => {}, dockPanels: [], pageView, t })
   act(() => root.render(menu))
   act(() => { container.querySelector('button')?.click() })
}

function row(label: string): HTMLButtonElement | undefined {
   return Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.startsWith(label))
}

describe('the workspace panes of a Typst document', () => {
   function openWith(hiddenPanes?: readonly PaneId[]): void {
      const menu = createElement(ViewMenu, { kind: 'typst', paneLayout: LAYOUT, onTogglePanel: () => {}, dockPanels: [], hiddenPanes, t })
      act(() => root.render(menu))
      act(() => { container.querySelector('button')?.click() })
   }

   it('lists the Typst source pane unless the level leaves it out', () => {
      openWith()
      expect(row(t.viewTypstSource)).toBeDefined()
      expect(row(t.viewTypstCanvas)).toBeDefined()
      act(() => root.unmount())
      root = createRoot(container)
      openWith(['typst-source'])
      expect(row(t.viewTypstSource)).toBeUndefined()
      expect(row(t.viewTypstCanvas)).toBeDefined()
   })
})

describe('the page view group', () => {
   it('lists its actions under its title, with their keys and the current one checked, and closes once one runs', () => {
      const fitPage = vi.fn()
      openMenu({
         header: 'Page view',
         items:  [
            { id: 'zoom-in', label: 'Zoom in', shortcut: 'Ctrl+=', checked: false, onSelect: () => {} },
            { id: 'zoom-fit-width', label: 'Fit width', shortcut: 'Ctrl+0', checked: true, separatorBefore: true, onSelect: () => {} },
            { id: 'zoom-fit-page', label: 'Fit page', checked: false, onSelect: fitPage },
         ],
      })
      expect(container.textContent).toContain('Page view')
      expect(row('Zoom in')?.textContent).toBe('Zoom inCtrl+=')
      expect(row('Fit width')?.querySelector('svg')).not.toBeNull()
      expect(row('Fit page')?.querySelector('svg')).toBeNull()
      act(() => { row('Fit page')?.click() })
      expect(fitPage).toHaveBeenCalledOnce()
      expect(row('Fit page')).toBeUndefined()
   })

   it('is absent without a page view', () => {
      openMenu(null)
      expect(container.textContent).not.toContain('Page view')
   })
})

// View > Page view > Guides: the submenu opens beside its row by pointer and keys, its category entries toggle the
// view choice, and Show guides off greys them.

const CATEGORIES = [
   { id: 'columns', name: 'Columns', color: '#be185d', isShown: true, isLocked: true },
   { id: 'letter', name: 'Letter', color: '#0e7490', isShown: false, isLocked: false },
   { id: null, name: null, color: '#1d4ed8', isShown: true, isLocked: false },
]

function guidesInput(overrides: Partial<PageViewInput> = {}): PageViewInput {
   return {
      zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: true, onToggleRulers: () => {}, showGuides: true, onToggleGuides: () => {},
      guideCategories: CATEGORIES, onToggleGuideCategory: () => {}, onNewGuide: () => {},
      ...overrides,
   }
}

function openGuidesMenu(overrides: Partial<PageViewInput> = {}): void {
   openMenu(pageViewGroup(guidesInput(overrides), t))
}

function guidesRow(): HTMLButtonElement {
   return container.querySelector<HTMLButtonElement>('[data-submenu-row="guides"]')!
}

function flyout(): HTMLElement | null {
   return container.querySelector<HTMLElement>('[data-view-flyout="guides"]')
}

function flyoutRow(label: string): HTMLButtonElement | undefined {
   return Array.from(flyout()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(button => button.textContent?.startsWith(label))
}

function press(target: Element, key: string): void {
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}

function hover(target: Element): void {
   act(() => { target.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
}

describe('the Guides flyout', () => {
   it('shows a chevron on the Guides row and no flyout until it is opened', () => {
      openGuidesMenu()
      expect(guidesRow().getAttribute('aria-haspopup')).toBe('menu')
      expect(guidesRow().getAttribute('aria-expanded')).toBe('false')
      expect(flyout()).toBeNull()
   })

   it('opens at once on a click, listing Show guides, the categories and New guide', () => {
      openGuidesMenu()
      act(() => { guidesRow().click() })
      expect(guidesRow().getAttribute('aria-expanded')).toBe('true')
      const labels = Array.from(flyout()!.querySelectorAll('button')).map(button => button.textContent)
      expect(labels).toEqual(['Show guidesCtrl+;', 'Columns', 'Letter', 'Uncategorized', 'New guide...'])
      expect(flyoutRow('Show guides')?.querySelector('svg')).not.toBeNull()
      expect(flyoutRow('Columns')?.querySelector('[data-guide-chip]')).not.toBeNull()
      expect(flyoutRow('Columns')?.querySelectorAll('svg').length).toBe(2)
      expect(flyoutRow('Letter')?.querySelector('svg')).toBeNull()
   })

   it('opens on hover after the delay, and closes when the pointer reaches another row', () => {
      vi.useFakeTimers()
      try {
         openGuidesMenu()
         hover(guidesRow())
         act(() => { vi.advanceTimersByTime(SUBMENU_HOVER_DELAY_MS - 1) })
         expect(flyout()).toBeNull()
         act(() => { vi.advanceTimersByTime(1) })
         expect(flyout()).not.toBeNull()
         hover(row('Rulers')!)
         act(() => { vi.advanceTimersByTime(SUBMENU_HOVER_DELAY_MS) })
         expect(flyout()).toBeNull()
      } finally {
         vi.useRealTimers()
      }
   })

   it('stays open while the pointer is over the flyout', () => {
      vi.useFakeTimers()
      try {
         openGuidesMenu()
         act(() => { guidesRow().click() })
         hover(row('Rulers')!)
         // React derives a pointer enter from the pointer leaving the row for the flyout.
         act(() => { row('Rulers')!.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: flyout() })) })
         act(() => { vi.advanceTimersByTime(SUBMENU_HOVER_DELAY_MS * 2) })
         expect(flyout()).not.toBeNull()
      } finally {
         vi.useRealTimers()
      }
   })

   it('opens on Right arrow and Enter from the row, focusing the first entry, and closes on Left arrow and Escape', () => {
      openGuidesMenu()
      guidesRow().focus()
      press(guidesRow(), 'ArrowRight')
      expect(flyout()).not.toBeNull()
      expect(document.activeElement).toBe(flyoutRow('Show guides'))

      press(document.activeElement!, 'ArrowDown')
      expect(document.activeElement).toBe(flyoutRow('Columns'))
      press(document.activeElement!, 'ArrowUp')
      press(document.activeElement!, 'ArrowUp')
      expect(document.activeElement).toBe(flyoutRow('New guide...'))

      press(document.activeElement!, 'ArrowLeft')
      expect(flyout()).toBeNull()
      expect(document.activeElement).toBe(guidesRow())

      press(guidesRow(), 'Enter')
      expect(flyout()).not.toBeNull()
      press(document.activeElement!, 'Escape')
      expect(flyout()).toBeNull()
      expect(document.activeElement).toBe(guidesRow())
      expect(row('Rulers')).toBeDefined()
   })

   it('skips the greyed entries when moving by key', () => {
      openGuidesMenu({ showGuides: false })
      guidesRow().focus()
      press(guidesRow(), 'ArrowRight')
      expect(document.activeElement).toBe(flyoutRow('Show guides'))
      press(document.activeElement!, 'ArrowDown')
      expect(document.activeElement).toBe(flyoutRow('New guide...'))
   })

   it('toggles a category by its id, Uncategorized by null, and closes the menu', () => {
      const toggle = vi.fn()
      openGuidesMenu({ onToggleGuideCategory: toggle })
      act(() => { guidesRow().click() })
      act(() => { flyoutRow('Columns')!.click() })
      expect(toggle.mock.calls).toEqual([['columns']])
      expect(flyout()).toBeNull()
      expect(row('Rulers')).toBeUndefined()

      act(() => { container.querySelector('button')?.click() })
      act(() => { guidesRow().click() })
      act(() => { flyoutRow('Uncategorized')!.click() })
      expect(toggle.mock.calls).toEqual([['columns'], [null]])
   })

   it('toggles Show guides from its entry', () => {
      const toggle = vi.fn()
      openGuidesMenu({ onToggleGuides: toggle })
      act(() => { guidesRow().click() })
      act(() => { flyoutRow('Show guides')!.click() })
      expect(toggle).toHaveBeenCalledOnce()
   })

   it('greys the category entries and ignores them while Show guides is off, keeping their checks', () => {
      const toggle = vi.fn()
      openGuidesMenu({ showGuides: false, onToggleGuideCategory: toggle })
      act(() => { guidesRow().click() })
      for (const label of ['Columns', 'Letter', 'Uncategorized']) expect(flyoutRow(label)?.disabled, label).toBe(true)
      expect(flyoutRow('New guide...')?.disabled).toBe(false)
      expect(flyoutRow('Show guides')?.disabled).toBe(false)
      // Columns and Uncategorized keep their check while greyed.
      expect(flyoutRow('Columns')?.querySelectorAll('svg').length).toBe(2)
      expect(flyoutRow('Uncategorized')?.querySelector('svg')).not.toBeNull()
      act(() => { flyoutRow('Columns')!.click() })
      expect(toggle).not.toHaveBeenCalled()
   })

   it('opens the New guide window from its entry, leaving the Show guides choice alone', () => {
      const open = vi.fn()
      const toggleGuides = vi.fn()
      openGuidesMenu({ onNewGuide: open, onToggleGuides: toggleGuides, showGuides: false })
      act(() => { guidesRow().click() })
      act(() => { flyoutRow('New guide...')!.click() })
      expect(open).toHaveBeenCalledOnce()
      expect(toggleGuides).not.toHaveBeenCalled()
      expect(flyout()).toBeNull()
   })

   it("is a sibling of the dropdown box, so the box's clipping and transform never touch it", () => {
      openGuidesMenu()
      act(() => { guidesRow().click() })
      const box = guidesRow().closest('.overflow-hidden')
      expect(box).not.toBeNull()
      expect(box!.contains(flyout())).toBe(false)
      expect(flyout()!.parentElement).toBe(box!.parentElement)
      for (let ancestor = flyout()!.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
         expect(ancestor.className).not.toContain('overflow-hidden')
      }
   })

   it('closes with the menu when the pointer goes down outside it', () => {
      openGuidesMenu()
      act(() => { guidesRow().click() })
      act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
      expect(flyout()).toBeNull()
      expect(container.querySelector('[data-submenu-row]')).toBeNull()
   })

   it('does not come back when the menu is opened again', () => {
      openGuidesMenu()
      act(() => { guidesRow().click() })
      act(() => { container.querySelector('button')?.click() })
      act(() => { container.querySelector('button')?.click() })
      expect(flyout()).toBeNull()
   })
})
