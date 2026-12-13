// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { FramedCanvasPage } from './FramedCanvasPage'
import { buildRepeatFixture } from '../lib/typst/model/fixtures'
import { findNode } from '../lib/typst/model/nodeIndex'
import { regionElementOf, regionElementsOf } from '../lib/typst/copyRegions'
import { nodeElementOf } from '../lib/typst/keyboardMenuAnchor'
import { readBodiesOf, readFlowBoxes } from '../organisms/TypstBlocksPanel/canvasGeometry'
import { REGION_PADDING_PX as PADDING } from '../lib/typst/svgMetrics'
import type { ComponentProps } from 'react'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { TypstDocument } from '../lib/typst/model/types'

// Three copies of a Repeat side by side on a page 600 pt wide drawn 600 px wide: the Repeat's box as a whole and
// one per copy, and in each copy the template's paragraph, its columns and the paragraph inside them.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }
const COPY_LEFTS = [60, 225, 390]

function copyRegion(id: string, index: number, y: number, height: number): ClickRegion {
   return { id, page: 0, x: COPY_LEFTS[index] + 10, y, width: 130, height, copy: [index] }
}

const REGIONS: ClickRegion[] = [
   { id: 'cards', page: 0, x: 60, y: 100, width: 480, height: 300 },
   ...COPY_LEFTS.map((x, index): ClickRegion => ({ id: 'cards', page: 0, x, y: 100, width: 150, height: 300, copy: [index] })),
   ...COPY_LEFTS.map((_x, index) => copyRegion('card-name', index, 110, 20)),
   ...COPY_LEFTS.map((_x, index) => copyRegion('card-columns', index, 140, 60)),
   ...COPY_LEFTS.map((_x, index) => copyRegion('card-deep', index, 150, 20)),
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
   // jsdom has no CSS.escape; the fixture's ids need no escaping.
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   // The page sits at the viewport's origin, so an element's inline box is its screen box.
   vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-page-index')) return new DOMRect(0, 0, PAGE.widthPt, PAGE.heightPt)
      const { left, top, width, height } = this.style
      return new DOMRect(parseFloat(left) || 0, parseFloat(top) || 0, parseFloat(width) || 0, parseFloat(height) || 0)
   })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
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
      selectedId:       'card-name',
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
      ...overrides,
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: page })))
}

const SELECTED_RING = 'shadow-[inset_0_0_0_2px_var(--color-accent-fill)]'

function buttonsOf(id: string): HTMLElement[] {
   return Array.from(container.querySelectorAll<HTMLElement>(`[data-region-id="${id}"]`))
}

function ringedCopies(id: string): (string | null)[] {
   return buttonsOf(id).filter(button => button.classList.contains(SELECTED_RING)).map(button => button.getAttribute('data-region-copy'))
}

function repeatDocument(): TypstDocument {
   return buildRepeatFixture()
}

describe('three copies of a template node on one page', () => {
   it('draws a button per copy carrying its trail, each keyed apart', () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      renderPage()
      expect(buttonsOf('card-name').map(button => button.getAttribute('data-region-copy'))).toEqual(['0', '1', '2'])
      expect(buttonsOf('cards').map(button => button.getAttribute('data-region-copy'))).toEqual([null, '0', '1', '2'])
      expect(errors).not.toHaveBeenCalled()
   })

   it('rings the picked copy alone and floats the toolbar over it', () => {
      renderPage({ selectedCopy: [1] })
      expect(ringedCopies('card-name')).toEqual(['1'])
      const toolbar = container.querySelector<HTMLElement>('[data-selection-toolbar]')
      expect(toolbar?.style.left).toBe(buttonsOf('card-name')[1].style.left)
   })

   it('lets the first copy drawn stand for the node until a copy is picked', () => {
      renderPage({ selectedCopy: null })
      expect(ringedCopies('card-name')).toEqual(['0'])
      expect(container.querySelector<HTMLElement>('[data-selection-toolbar]')?.style.left).toBe(buttonsOf('card-name')[0].style.left)
   })

   it('rings the Repeat as a whole, or the copy picked in it', () => {
      renderPage({ selectedId: 'cards', selectedCopy: null })
      expect(ringedCopies('cards')).toEqual([null])
      renderPage({ selectedId: 'cards', selectedCopy: [2] })
      expect(ringedCopies('cards')).toEqual(['2'])
   })

   it('tells a click and a press which copy they were in', () => {
      const onSelect = vi.fn()
      const onRegionPointerDown = vi.fn()
      renderPage({ onSelect, onRegionPointerDown })
      const third = buttonsOf('card-name')[2]
      act(() => third.click())
      expect(onSelect).toHaveBeenCalledWith('card-name', [2], expect.any(Object))
      act(() => { third.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(onRegionPointerDown).toHaveBeenCalledWith('card-name', expect.anything(), [2])
   })
})

describe('the page read back with copies on it', () => {
   it('finds the element of the copy asked for, the node as a whole, or the first copy', () => {
      renderPage()
      expect(regionElementOf(container, 'card-name', [2])).toBe(buttonsOf('card-name')[2])
      expect(regionElementOf(container, 'card-name', null)).toBe(buttonsOf('card-name')[0])
      expect(regionElementOf(container, 'card-name', [7])).toBe(buttonsOf('card-name')[0])
      expect(regionElementOf(container, 'cards', null)).toBe(buttonsOf('cards')[0])
      expect(regionElementOf(container, 'cards', [1])).toBe(buttonsOf('cards')[2])
      expect(regionElementsOf(container, 'card-deep', [1])).toEqual([buttonsOf('card-deep')[1]])
      expect(nodeElementOf(container, 'card-name', [1])).toBe(buttonsOf('card-name')[1])
   })

   it('reads the Repeat in the flow by its box as a whole', () => {
      renderPage()
      const document = repeatDocument()
      const cardsIndex = document.flow.findIndex(node => node.id === 'cards')
      const boxes = readFlowBoxes(document, container).find(entry => entry.index === cardsIndex)?.boxes
      // A node's boxes are read as its ring is drawn, padded.
      expect(boxes).toEqual([{ page: 0, left: 60 - PADDING, right: 540 + PADDING, top: 100 - PADDING, bottom: 400 + PADDING }])
   })

   it('reads the Repeat body in each copy, each holding its own copy of the template', () => {
      renderPage()
      const repeat = findNode(repeatDocument(), 'cards')?.node
      if (repeat === undefined) throw new Error('the fixture holds the Repeat')
      const read = readBodiesOf(container, repeat)
      // The room around the copies, where a drop lands at the template's end, beside the copies themselves.
      const rooms = read.filter(body => body.copies !== undefined)
      expect(rooms.map(room => room.copies?.map(copy => copy.left))).toEqual([COPY_LEFTS])
      expect(rooms[0].box.left).toBe(60)
      const bodies = read.filter(body => body.copies === undefined)
      expect(bodies.map(body => body.box.left)).toEqual(COPY_LEFTS)
      for (const [index, body] of bodies.entries()) {
         expect(body.parent).toEqual({ kind: 'body', nodeId: 'cards' })
         expect(body.insideOnly).toBe(true)
         expect(body.inTemplate).toBe(true)
         expect(body.children.map(child => child.boxes.map(box => box.left))).toEqual([[COPY_LEFTS[index] + 10 - PADDING], [COPY_LEFTS[index] + 10 - PADDING]])
      }
      const columns = findNode(repeatDocument(), 'card-columns')?.node
      if (columns === undefined) throw new Error('the fixture holds the columns')
      const columnBodies = readBodiesOf(container, columns)
      expect(columnBodies.map(body => body.children[0].boxes.map(box => box.left))).toEqual(COPY_LEFTS.map(x => [x + 10 - PADDING]))
   })
})
