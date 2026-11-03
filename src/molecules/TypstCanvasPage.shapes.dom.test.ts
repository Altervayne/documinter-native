// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstCanvasPage } from './TypstCanvasPage'
import { flowDocument, leaf, testMaster } from '../lib/typst/emitTestDocuments'
import type { ComponentProps } from 'react'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { TypstDocument } from '../lib/typst/model/types'
import type { CandidateContext } from '../lib/typst/selectionCandidates'

// A star page item in front of a paragraph, on a page 600 pt wide drawn 600 px wide at the viewport's origin: a click
// on the star's frame lands where the star is drawn, or on what lies under it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }

const DOCUMENT: TypstDocument = flowDocument([leaf('para', 'p', { richText: [{ text: 'Under the star' }] })], {
   masters: [testMaster({
      items: [{
         kind: 'placed', id: 'star', align: 'top-left', dx: { unit: 'pt', value: 100 }, dy: { unit: 'pt', value: 100 },
         width: { unit: 'pt', value: 100 }, height: { unit: 'pt', value: 100 }, shape: { kind: 'star', points: 5, innerRatio: 0.45 },
         frame: { fill: '#c9a227' }, body: [],
      }],
   })],
})

// The paragraph runs under the star's lower half; the star is drawn over it.
const REGIONS: ClickRegion[] = [
   { id: 'para', page: 0, x: 60, y: 170, width: 480, height: 40 },
   { id: 'star', page: 0, x: 100, y: 100, width: 100, height: 100 },
]

const CONTEXT: CandidateContext = { document: DOCUMENT, drawnDocument: DOCUMENT, mode: 'content', selectedId: null, showGuides: false }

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
   vi.restoreAllMocks()
})

function renderPage(overrides: Partial<ComponentProps<typeof TypstCanvasPage>> = {}): void {
   const page = createElement(TypstCanvasPage, {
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
      candidates:       CONTEXT,
      ...overrides,
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: page })))
}

/** Clicks the star's button at a page point; true when the click went on past the page, as it does to the canvas. */
function clickStarAt(x: number, y: number): boolean {
   const canvasClick = vi.fn()
   document.body.addEventListener('click', canvasClick)
   const button = container.querySelector<HTMLElement>('[data-region-id="star"]')
   act(() => { button?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y })) })
   document.body.removeEventListener('click', canvasClick)
   return canvasClick.mock.calls.length > 0
}

describe('a click on a shape', () => {
   it('selects the shape where it is drawn', () => {
      const onSelect = vi.fn()
      renderPage({ onSelect })
      expect(clickStarAt(150, 160)).toBe(false)
      expect(onSelect).toHaveBeenCalledWith('star', null, { x: 150, y: 160 })
   })

   it('selects what lies under a corner the star leaves bare', () => {
      const onSelect = vi.fn()
      renderPage({ onSelect })
      expect(clickStarAt(196, 196)).toBe(false)
      expect(onSelect).toHaveBeenCalledWith('para', null, { x: 196, y: 196 })
   })

   it('goes on to the canvas, as a click on the empty page, with nothing selectable under the corner', () => {
      const onSelect = vi.fn()
      renderPage({ onSelect })
      expect(clickStarAt(104, 104)).toBe(true)
      expect(onSelect).not.toHaveBeenCalled()
   })

   it('takes its whole box without the canvas context, as before', () => {
      const onSelect = vi.fn()
      renderPage({ onSelect, candidates: undefined })
      expect(clickStarAt(104, 104)).toBe(false)
      expect(onSelect).toHaveBeenCalledWith('star', null, { x: 104, y: 104 })
   })

   it('leaves a click on any other region as it was', () => {
      const onSelect = vi.fn()
      renderPage({ onSelect })
      const button = container.querySelector<HTMLElement>('[data-region-id="para"]')
      act(() => { button?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 500, clientY: 190 })) })
      expect(onSelect).toHaveBeenCalledWith('para', null, { x: 500, y: 190 })
   })
})
