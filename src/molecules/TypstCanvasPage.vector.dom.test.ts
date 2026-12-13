// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { FramedCanvasPage } from './FramedCanvasPage'
import type { ComponentProps } from 'react'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'

// A page with a vector drawing and a raster picture, 600 pt wide drawn 600 px wide: the Vector badge shows over the
// drawing while it is hovered, where its hover ring draws, and never over the picture.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }

const REGIONS: ClickRegion[] = [
   { id: 'drawing', page: 0, x: 100, y: 120, width: 80, height: 60 },
   { id: 'photo', page: 0, x: 300, y: 120, width: 80, height: 60 },
]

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

function renderPage(overrides: Partial<ComponentProps<typeof FramedCanvasPage>> = {}): void {
   const page = createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         'master',
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          REGIONS,
      breakMarkers:     [],
      selectedId:       null,
      onSelect:         () => {},
      onEdit:           () => {},
      toolbar:          null,
      selectedWidth:    null,
      onResizeWidth:    () => {},
      snapping:         true,
      toolbarClearance: 0,
      heldMarks:        [],
      onShown:          () => {},
      quarantine:       new Map(),
      onGoToError:      () => {},
      isVectorRegion:   regionId => regionId === 'drawing',
      ...overrides,
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: page })))
}

function hover(regionId: string, isEntering: boolean): void {
   const button = container.querySelector<HTMLElement>(`[data-region-id="${regionId}"]`)
   act(() => { button?.dispatchEvent(new MouseEvent(isEntering ? 'mouseover' : 'mouseout', { bubbles: true, relatedTarget: null })) })
}

function badge(): HTMLElement | null {
   return container.querySelector<HTMLElement>('[data-vector-badge]')
}

describe('the Vector badge on hover', () => {
   it('shows over a hovered vector drawing, above its box, and goes when the pointer leaves', () => {
      renderPage()
      expect(badge()).toBeNull()
      hover('drawing', true)
      expect(badge()?.textContent).toBe('Vector')
      expect(badge()?.style.left).toBe('96px')
      expect(badge()?.style.top).toBe('97px')
      hover('drawing', false)
      expect(badge()).toBeNull()
   })

   it('never shows over a raster picture, nor over the selected drawing, whose frame chrome carries it', () => {
      renderPage()
      hover('photo', true)
      expect(badge()).toBeNull()
      renderPage({ selectedId: 'drawing' })
      hover('drawing', true)
      expect(badge()).toBeNull()
   })
})
