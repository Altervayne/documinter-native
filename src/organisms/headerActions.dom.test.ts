// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { DockHost, type DockDragApi } from './DockHost'
import { DockedWorkspace } from './DockedWorkspace'
import { WorkspaceLayout } from './WorkspaceLayout'
import { dockView } from '../lib/dockView'
import { ALL_PANEL_IDS } from '../lib/panelRegistry'
import type { DockLayout, PanelId } from '../lib/dockLayout'
import type { DockStateResult } from '../hooks/useDockState'
import type { PaneId, PaneNode } from '../types'

// Every panel, pane and window header: the frequent actions sit in the header at rest, More and a right-click
// on the header open the same menu, and a floating panel's grip and Dock button each do one thing.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let calls: Array<[string, unknown[]]>

const LAYOUT: DockLayout = {
   left: {
      width: 300,
      groups: [
         { id: 'group-structure', panels: ['structure', 'outline'], activePanel: 'structure', flex: 0.6 },
         { id: 'group-blocks', panels: ['blocks'], activePanel: 'blocks', flex: 0.4 },
      ],
   },
   right: null,
}
const TYPST_PANELS: PanelId[] = ['structure', 'outline', 'blocks', 'block', 'data']

const bodies = Object.fromEntries(ALL_PANEL_IDS.map(panelId => [panelId, createElement('div', { 'data-body': panelId })])) as Record<PanelId, ReactNode>

/** A dock whose every action records its name and arguments; `extra` overrides the values a test reads. */
function recordingDock(extra: Partial<DockStateResult>): DockStateResult {
   return new Proxy(extra, {
      get: (target, name) => name in target
         ? target[name as keyof DockStateResult]
         : (...args: unknown[]) => { calls.push([String(name), args]) },
   }) as unknown as DockStateResult
}

const drag: DockDragApi = {
   draggingPanelId: null,
   dropTarget:      null,
   onTabPointerDown: () => {},
   registerGroup:    () => {},
   registerDock:     () => {},
}

/** The recorded actions. */
function actions(): Array<[string, unknown[]]> {
   return calls
}

function render(element: ReactNode): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: element })))
}

/** The open menu, row by row: its title, items (with a disabled or checked mark), headers and separators. */
function openMenuRows(): string[] {
   const menu = document.body.querySelector('[data-menu-title]')?.parentElement
   if (!menu) return []
   return Array.from(menu.children).map(row => {
      if (row.hasAttribute('data-menu-title')) return `title:${row.textContent}`
      if (row.tagName !== 'BUTTON') return row.textContent === '' ? '---' : `header:${row.textContent}`
      const button = row as HTMLButtonElement
      return `${button.textContent}${button.getAttribute('aria-disabled') === 'true' ? ' (off)' : ''}${button.getAttribute('aria-checked') === 'true' ? ' (on)' : ''}`
   })
}

function closeMenu(): void {
   act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
   expect(openMenuRows()).toEqual([])
}

function rightClick(element: Element): void {
   act(() => { element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })) })
}

function buttonIn(scope: Element, label: string): HTMLButtonElement {
   const found = scope.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
   if (!found) throw new Error(`No button "${label}"`)
   return found
}

function menuItem(label: string): HTMLButtonElement {
   const found = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === label && button.closest('[data-menu-title]') === null && button.parentElement?.querySelector('[data-menu-title]'))
   if (!found) throw new Error(`No menu item "${label}"`)
   return found as HTMLButtonElement
}

function pointer(type: string, target: EventTarget, clientX: number, clientY: number): void {
   act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY })) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   calls = []
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('a docked group header', () => {
   function renderDock(): Element {
      const view = dockView(LAYOUT, panelId => TYPST_PANELS.includes(panelId))
      render(createElement(DockHost, { side: 'left', view, panelBodies: bodies, actions: recordingDock({}), drag }))
      return container.querySelector('[data-dock-group-header="group-structure"]')!
   }

   it('shows a grip, its panel tabs and the frequent actions at rest', () => {
      const header = renderDock()
      expect(header.querySelector('[data-header-grip]')).not.toBeNull()
      expect(Array.from(header.querySelectorAll('[data-group-tab]')).map(tab => tab.textContent)).toEqual(['Structure', 'Outline'])
      for (const label of ['Pop out to window', 'Collapse group', 'Close panel', 'More actions']) buttonIn(header, label)
   })

   it('opens the same menu from More and from a right-click', () => {
      const header = renderDock()
      act(() => { buttonIn(header, 'More actions').click() })
      const fromMore = openMenuRows()
      expect(fromMore[0]).toBe('title:Structure')
      expect(fromMore).toContain('Move to right dock')
      expect(fromMore).toContain('Merge into Blocks')
      expect(fromMore).toContain('Split into its own group')
      closeMenu()

      rightClick(header.querySelector('[data-group-tab="outline"]')!)
      expect(openMenuRows()).toEqual(fromMore)
   })

   it('runs a menu item on the front panel', () => {
      const header = renderDock()
      rightClick(header)
      act(() => { menuItem('Close panel').click() })
      expect(calls).toEqual([['togglePanelVisibility', ['structure']]])
   })

   it('runs the frequent actions from the header', () => {
      const header = renderDock()
      act(() => { buttonIn(header, 'Pop out to window').click() })
      act(() => { buttonIn(header, 'Collapse group').click() })
      act(() => { buttonIn(header, 'Close panel').click() })
      expect(calls).toEqual([['floatPanel', ['structure']], ['toggleGroupCollapsed', ['group-structure']], ['togglePanelVisibility', ['structure']]])
   })
})

describe('a workspace pane header', () => {
   const PANES: PaneNode = {
      kind: 'split', orientation: 'h', ratio: 0.5,
      children: [{ kind: 'leaf', paneId: 'typst-canvas' }, { kind: 'leaf', paneId: 'typst-source' }],
   }

   function renderPanes(onTogglePane: (paneId: PaneId) => void, onPaneLayoutChange: (layout: PaneNode) => void = () => {}): Element {
      render(createElement(WorkspaceLayout, {
         paneLayout: PANES, onPaneLayoutChange, kind: 'typst', onTogglePane,
         panels: { 'wysiwyg': null, 'markdown': null, 'typst': null, 'typst-canvas': 'canvas', 'typst-source': 'source' },
      }))
      return container.querySelector('[data-pane-header="typst-source"]')!
   }

   it('shows a grip, Close with its shortcut, and More', () => {
      const header = renderPanes(() => {})
      expect(header.querySelector('[data-header-grip]')).not.toBeNull()
      expect(buttonIn(header, 'Close pane').title).toBe('Close pane (Ctrl+Shift+T)')
      buttonIn(header, 'More actions')
   })

   it('opens the same menu from More and from a right-click', () => {
      const header = renderPanes(() => {})
      act(() => { buttonIn(header, 'More actions').click() })
      const fromMore = openMenuRows()
      expect(fromMore).toEqual([
         'title:Typst source',
         'Close paneCtrl+Shift+T',
         '---',
         'Split right',
         'Split down',
         '---',
         'header:Panes',
         'Typst editorCtrl+Shift+E (on)',
         'Typst sourceCtrl+Shift+T (on)',
      ])
      closeMenu()
      rightClick(header)
      expect(openMenuRows()).toEqual(fromMore)
   })

   it('closes the pane and places it under its neighbour', () => {
      const toggled: PaneId[] = []
      const layouts: PaneNode[] = []
      const header = renderPanes(paneId => toggled.push(paneId), layout => layouts.push(layout))
      act(() => { buttonIn(header, 'Close pane').click() })
      expect(toggled).toEqual(['typst-source'])
      rightClick(header)
      act(() => { menuItem('Split down').click() })
      expect(layouts).toEqual([{
         kind: 'split', orientation: 'v', ratio: 0.5,
         children: [{ kind: 'leaf', paneId: 'typst-canvas' }, { kind: 'leaf', paneId: 'typst-source' }],
      }])
   })
})

describe('a floating panel window', () => {
   const PLACEMENT = { top: 120, left: 200, width: 280, height: 320 }

   function renderWindow(placement = PLACEMENT): HTMLElement {
      const dock = recordingDock({
         layout:              { left: null, right: null },
         view:                { left: null, right: null },
         shownFloatingPanels: { data: placement },
         dockSideOf:          () => 'right',
      })
      render(createElement(DockedWorkspace, { dock, panelBodies: bodies, children: null }))
      return document.body.querySelector<HTMLElement>('.paw-window')!
   }

   it('keeps the chosen size when it opens in an app window too small for it, and saves a resize', () => {
      const window = renderWindow({ ...PLACEMENT, height: 880 })
      expect(parseInt(window.style.height, 10)).toBeLessThan(880)
      expect(actions()).toEqual([])
      const grip = window.querySelector<HTMLElement>('.paw-window-resize')!
      act(() => { grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
      act(() => { grip.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })) })
      expect(actions()).toEqual([['setFloatingPlacement', ['data', expect.objectContaining({ width: PLACEMENT.width + 10 })]]])
   })

   it('docks with its Dock button, titled with the side', () => {
      const window = renderWindow()
      act(() => { buttonIn(window, 'Dock to the right').click() })
      expect(actions()).toEqual([['dockPanel', ['data']]])
   })

   it('does nothing on a click of its grip', () => {
      const window = renderWindow()
      const grip = window.querySelector('[data-header-grip]')!
      pointer('pointerdown', grip, 300, 140)
      pointer('pointerup', globalThis.window, 300, 140)
      expect(actions()).toEqual([])
      expect(window.classList.contains('paw-window-dimmed')).toBe(false)
   })

   it('carries the panel on a drag of its grip, without moving the window', () => {
      const window = renderWindow()
      const grip = window.querySelector('[data-header-grip]')!
      const before = { top: window.style.top, left: window.style.left }
      pointer('pointerdown', grip, 300, 140)
      pointer('pointermove', globalThis.window, 340, 180)
      expect(window.classList.contains('paw-window-dimmed')).toBe(true)
      pointer('pointerup', globalThis.window, 340, 180)
      expect(window.classList.contains('paw-window-dimmed')).toBe(false)
      expect({ top: window.style.top, left: window.style.left }).toEqual(before)
      expect(actions().some(([name]) => name === 'dockPanel')).toBe(false)
   })

   it('opens the same menu from More and from a right-click on its title bar', () => {
      const window = renderWindow()
      act(() => { buttonIn(window, 'More actions').click() })
      const fromMore = openMenuRows()
      expect(fromMore).toEqual(['title:Data', 'Dock to the left', 'Dock to the right', '---', 'Close panel'])
      closeMenu()
      rightClick(window.querySelector('.paw-window-title')!)
      expect(openMenuRows()).toEqual(fromMore)
      act(() => { menuItem('Dock to the left').click() })
      expect(actions()).toEqual([['movePanelToSide', ['data', 'left']]])
   })
})
