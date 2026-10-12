// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ViewMenu, type ViewMenuGroup } from './ViewMenu'
import { translations, type T } from '../lib/i18n'
import type { PaneNode } from '../types'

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
