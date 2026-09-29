// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstCanvasPage, type SelectionChrome } from './TypstCanvasPage'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'

// A selected paragraph on a page 600 pt wide drawn 600 px wide, with its toolbar and width handles, while its block
// is moved by the toolbar's grip.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }
const REGION: ClickRegion = { id: 'reserves', page: 0, x: 60, y: 100, width: 480, height: 40, containerWidth: 480 }

const idleLoads: PageLoadScheduler = {
   attach:     () => {},
   detach:     () => {},
   watch:      () => () => {},
   loadNow:    () => {},
   loadAtIdle: () => () => {},
}

class WidthObserver {
   private readonly callback: ResizeObserverCallback
   constructor(callback: ResizeObserverCallback) {
      this.callback = callback
   }
   observe(): void {
      this.callback([{ contentRect: { width: PAGE.widthPt } } as ResizeObserverEntry], this as unknown as ResizeObserver)
   }
   unobserve(): void {}
   disconnect(): void {}
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function renderPage(selectionChrome: SelectionChrome): void {
   const page = createElement(TypstCanvasPage, {
      pageIndex:        0,
      masterId:         'master',
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          [REGION],
      breakMarkers:     [],
      selectedId:       'reserves',
      onSelect:         () => {},
      onEdit:           () => {},
      toolbar:          createElement('div', { 'data-grip': '' }),
      selectedWidth:    { percent: 100, side: 'left', scalesHeight: false },
      onResizeWidth:    () => {},
      snapping:         true,
      toolbarClearance: 0,
      heldMarks:        [],
      onShown:          () => {},
      quarantine:       new Map(),
      onGoToError:      () => {},
      selectionChrome,
      pageFill:         '#ffffff',
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: page })))
}

function classesOf(selector: string): string[] {
   return Array.from(container.querySelector(selector)?.classList ?? [])
}

describe('the selection while its block is moved by its grip', () => {
   it('shows the ring, the handles and the toolbar when nothing moves', () => {
      renderPage('shown')
      expect(classesOf('[data-region-id="reserves"]')).not.toContain('opacity-0')
      expect(classesOf('[data-selection-toolbar]')).not.toContain('opacity-0')
      expect(container.querySelector('[data-move-veil]')).toBeNull()
   })

   it('fades them out while the block is carried, the toolbar kept mounted and its grip still under the pointer', () => {
      renderPage('shown')
      const grip = container.querySelector('[data-grip]')
      renderPage('moving')
      expect(container.querySelector('[data-grip]')).toBe(grip)
      expect(classesOf('[data-selection-toolbar]')).toContain('opacity-0')
      expect(classesOf('[data-selection-toolbar]')).not.toContain('pointer-events-none')
      expect(classesOf('[data-region-id="reserves"]')).toEqual(expect.arrayContaining(['opacity-0', 'pointer-events-none']))
      for (const handle of container.querySelectorAll('[data-width-handle]')) expect(Array.from(handle.classList)).toContain('opacity-0')
   })

   it('veils the carried block in place with the page fill, over its ring box', () => {
      renderPage('moving')
      const veil = container.querySelector<HTMLElement>('[data-move-veil]')
      const ring = container.querySelector<HTMLElement>('[data-region-id="reserves"]')
      expect(veil?.style.background).toBe('color-mix(in srgb, rgb(255, 255, 255) 55%, transparent)')
      expect([veil?.style.left, veil?.style.top, veil?.style.width, veil?.style.height]).toEqual([ring?.style.left, ring?.style.top, ring?.style.width, ring?.style.height])
   })

   it('keeps them out and off the pointer after the drop until the move lands, with no veil', () => {
      renderPage('landing')
      expect(classesOf('[data-selection-toolbar]')).toEqual(expect.arrayContaining(['opacity-0', 'pointer-events-none']))
      expect(classesOf('[data-region-id="reserves"]')).toContain('opacity-0')
      expect(container.querySelector('[data-move-veil]')).toBeNull()
      renderPage('shown')
      expect(classesOf('[data-selection-toolbar]')).not.toContain('opacity-0')
   })
})
