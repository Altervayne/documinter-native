// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { DockHost, type DockDragApi } from './DockHost'
import { dockView } from '../lib/dockView'
import { ALL_PANEL_IDS, PANEL_REGISTRY } from '../lib/panelRegistry'
import { translations } from '../lib/i18n'
import type { DockLayout, DockSide, PanelId } from '../lib/dockLayout'
import type { DockStateResult } from '../hooks/useDockState'

// One dock drawn from the view of a saved layout: a tab that does not apply is left out of the rail, a group
// with no shown tab is not drawn, a resize divider sits only between two shown expanded groups, and a column
// with nothing shown draws nothing. What is drawn is the only change: the layout is never written.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let writes: string[]

const LAYOUT: DockLayout = {
   left: {
      width: 300,
      groups: [
         { id: 'group-catalog', panels: ['blocks', 'data'], activePanel: 'blocks', flex: 0.3 },
         { id: 'group-structure', panels: ['structure', 'outline', 'conditionals'], activePanel: 'outline', flex: 0.4 },
         { id: 'group-anchors', panels: ['anchors'], activePanel: 'anchors', flex: 0.3 },
      ],
   },
   right: { width: 280, groups: [{ id: 'group-block', panels: ['block'], activePanel: 'block', flex: 1 }] },
}

const DOCUMINT_PANELS: PanelId[] = ['structure', 'pages', 'anchors']
const TYPST_PANELS: PanelId[] = ['structure', 'templates', 'blocks', 'block', 'outline', 'data', 'conditionals']

const bodies = Object.fromEntries(ALL_PANEL_IDS.map(panelId => [panelId, createElement('div', { 'data-body': panelId })])) as Record<PanelId, ReactNode>

// Every action records its name, so a test can assert that drawing wrote nothing.
const actions = new Proxy({}, {
   get: (_target, name) => () => { writes.push(String(name)) },
}) as unknown as DockStateResult

const drag: DockDragApi = {
   draggingPanelId: null,
   dropTarget:      null,
   onTabPointerDown: () => {},
   registerGroup:    () => {},
   registerDock:     () => {},
}

function render(layout: DockLayout, applicable: PanelId[], side: DockSide = 'left'): void {
   const view = dockView(layout, panelId => applicable.includes(panelId))
   act(() => root.render(createElement(LangProvider, {
      lang: 'en', setLang: () => {}, children: createElement(DockHost, { side, view, panelBodies: bodies, actions, drag }),
   })))
}

function railTabs(): string[] {
   return Array.from(container.querySelectorAll('[role="tab"]')).map(element => element.getAttribute('aria-label') ?? '')
}

function titles(panelIds: PanelId[]): string[] {
   return panelIds.map(panelId => PANEL_REGISTRY[panelId].title(translations.en))
}

function drawnGroups(): string[] {
   return Array.from(container.querySelectorAll('[data-dock-group]')).map(element => element.getAttribute('data-dock-group') ?? '')
}

function dividerCount(): number {
   return container.querySelectorAll('.cursor-row-resize').length
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   writes = []
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('a dock drawn for the current document', () => {
   it('shows every tab and group of a Typst document', () => {
      render(LAYOUT, TYPST_PANELS)
      expect(railTabs()).toEqual(titles(['blocks', 'data', 'structure', 'outline', 'conditionals']))
      expect(drawnGroups()).toEqual(['group-catalog', 'group-structure'])
      expect(container.querySelector('[data-body="outline"]')).not.toBeNull()
   })

   it('leaves out the tabs and the groups that do not apply to a Documint document', () => {
      render(LAYOUT, DOCUMINT_PANELS)
      expect(railTabs()).toEqual(titles(['structure', 'anchors']))
      expect(drawnGroups()).toEqual(['group-structure', 'group-anchors'])
      // The saved front tab (the Outline) is hidden, so the group shows its first shown tab.
      expect(container.querySelector('[data-body="structure"]')).not.toBeNull()
      expect(writes).toEqual([])
   })

   it('draws a divider only between two shown expanded groups', () => {
      render(LAYOUT, DOCUMINT_PANELS)
      expect(dividerCount()).toBe(1)
      const collapsedAnchors: DockLayout = {
         ...LAYOUT,
         left: { ...LAYOUT.left!, groups: LAYOUT.left!.groups.map(group => group.id === 'group-anchors' ? { ...group, collapsed: true } : group) },
      }
      render(collapsedAnchors, DOCUMINT_PANELS)
      expect(dividerCount()).toBe(0)
      render(LAYOUT, ['structure'])
      expect(drawnGroups()).toEqual(['group-structure'])
      expect(dividerCount()).toBe(0)
   })

   it('draws nothing for a column with no shown group, and nothing on its collapsed rail either', () => {
      render(LAYOUT, DOCUMINT_PANELS, 'right')
      expect(container.querySelector('aside')).toBeNull()
      const collapsedRight: DockLayout = { ...LAYOUT, right: { ...LAYOUT.right!, collapsed: true } }
      render(collapsedRight, DOCUMINT_PANELS, 'right')
      expect(container.querySelector('aside')).toBeNull()
      render(collapsedRight, TYPST_PANELS, 'right')
      expect(container.querySelector('aside')).not.toBeNull()
   })
})
