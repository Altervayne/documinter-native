// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { FramedCanvasPage } from './FramedCanvasPage'
import { flowDocument, leaf, testMaster } from '../lib/typst/emitTestDocuments'
import { pageGuideLayer } from '../lib/typst/guideView'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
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

/** Presses or double-clicks the star's button at a page point. */
function dispatchOnStar(type: 'pointerdown' | 'dblclick', x: number, y: number): void {
   const button = container.querySelector<HTMLElement>('[data-region-id="star"]')
   act(() => { button?.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })) })
}

describe('a press on a shape', () => {
   it('presses the shape where it is drawn', () => {
      const onRegionPointerDown = vi.fn()
      renderPage({ onRegionPointerDown })
      dispatchOnStar('pointerdown', 150, 160)
      expect(onRegionPointerDown).toHaveBeenCalledOnce()
      expect(onRegionPointerDown.mock.calls[0][0]).toBe('star')
   })

   it('presses what lies under a corner the star leaves bare, so a drag from there moves that', () => {
      const onRegionPointerDown = vi.fn()
      renderPage({ onRegionPointerDown })
      dispatchOnStar('pointerdown', 196, 196)
      expect(onRegionPointerDown).toHaveBeenCalledOnce()
      expect(onRegionPointerDown.mock.calls[0][0]).toBe('para')
      expect(onRegionPointerDown.mock.calls[0][2]).toBeNull()
   })

   it('presses nothing with nothing selectable under the corner', () => {
      const onRegionPointerDown = vi.fn()
      renderPage({ onRegionPointerDown })
      dispatchOnStar('pointerdown', 104, 104)
      expect(onRegionPointerDown).not.toHaveBeenCalled()
   })

   it('takes its whole box without the canvas context, as before', () => {
      const onRegionPointerDown = vi.fn()
      renderPage({ onRegionPointerDown, candidates: undefined })
      dispatchOnStar('pointerdown', 104, 104)
      expect(onRegionPointerDown.mock.calls[0][0]).toBe('star')
   })
})

describe('a double-click on a shape', () => {
   it('edits the shape where it is drawn', () => {
      const onEdit = vi.fn()
      renderPage({ onEdit })
      dispatchOnStar('dblclick', 150, 160)
      expect(onEdit.mock.calls.map(call => call[0])).toEqual(['star'])
   })

   it('edits what lies under a corner the star leaves bare, beside that item', () => {
      const onEdit = vi.fn()
      renderPage({ onEdit })
      dispatchOnStar('dblclick', 196, 196)
      expect(onEdit.mock.calls.map(call => call[0])).toEqual(['para'])
   })

   it('edits nothing with nothing selectable under the corner, and does not reach the canvas', () => {
      const onEdit = vi.fn()
      const canvasDoubleClick = vi.fn()
      document.body.addEventListener('dblclick', canvasDoubleClick)
      renderPage({ onEdit })
      dispatchOnStar('dblclick', 104, 104)
      document.body.removeEventListener('dblclick', canvasDoubleClick)
      expect(onEdit).not.toHaveBeenCalled()
      expect(canvasDoubleClick).not.toHaveBeenCalled()
   })
})

describe('a guide under a corner the star leaves bare', () => {
   const guideDocument: TypstDocument = {
      ...DOCUMENT,
      masters: [{
         ...DOCUMENT.masters[0],
         guides: [
            { id: 'g1', axis: 'vertical', at: { unit: 'mm', value: 104 / PT_PER_MM } },
            { id: 'g2', axis: 'vertical', at: { unit: 'mm', value: 150 / PT_PER_MM } },
         ],
      }],
   }
   const guideContext: CandidateContext = { ...CONTEXT, document: guideDocument, drawnDocument: guideDocument, showGuides: true }

   function guideProps(): Partial<ComponentProps<typeof FramedCanvasPage>> {
      const layer = pageGuideLayer({
         document: guideDocument, master: guideDocument.masters[0], page: PAGE, isShown: true, drag: null, selectedGuide: null, flashGuide: null, litIds: new Set(), preview: null,
      })
      return { candidates: guideContext, guides: { layer, isFull: false, onPress: vi.fn(), onDoubleClick: vi.fn(), onContextMenu: vi.fn() } }
   }

   it('is pressed by a press on the bare corner, as its own strip would be', () => {
      const props = guideProps()
      renderPage(props)
      dispatchOnStar('pointerdown', 104, 104)
      expect(props.guides?.onPress).toHaveBeenCalledOnce()
      expect(vi.mocked(props.guides!.onPress).mock.calls[0][0]).toMatchObject({ id: 'g1', axis: 'vertical' })
   })

   it('is kept by the click that follows: it selects nothing and does not clear the selection on the canvas', () => {
      const onSelect = vi.fn()
      renderPage({ ...guideProps(), onSelect })
      expect(clickStarAt(104, 104)).toBe(false)
      expect(onSelect).not.toHaveBeenCalled()
   })

   it('opens its position field on a double-click, the shape left alone', () => {
      const props = guideProps()
      const onEdit = vi.fn()
      renderPage({ ...props, onEdit })
      dispatchOnStar('dblclick', 104, 104)
      expect(props.guides?.onDoubleClick).toHaveBeenCalledOnce()
      expect(onEdit).not.toHaveBeenCalled()
   })

   it('is left alone where the shape is drawn over it', () => {
      const props = guideProps()
      const onRegionPointerDown = vi.fn()
      renderPage({ ...props, onRegionPointerDown })
      dispatchOnStar('pointerdown', 150, 160)
      expect(props.guides?.onPress).not.toHaveBeenCalled()
      expect(onRegionPointerDown.mock.calls[0][0]).toBe('star')
   })
})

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

describe('a right-click on a shape', () => {
   /** Right-clicks the star's button at a page point; true when the event went on past the page. */
   function rightClickStarAt(x: number, y: number): boolean {
      const canvasMenu = vi.fn()
      document.body.addEventListener('contextmenu', canvasMenu)
      const button = container.querySelector<HTMLElement>('[data-region-id="star"]')
      act(() => { button?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })) })
      document.body.removeEventListener('contextmenu', canvasMenu)
      return canvasMenu.mock.calls.length > 0
   }

   it('goes on to the canvas menu as it comes where the shape is drawn', () => {
      const onRetargetedContextMenu = vi.fn()
      renderPage({ onRetargetedContextMenu })
      expect(rightClickStarAt(150, 160)).toBe(true)
      expect(onRetargetedContextMenu).not.toHaveBeenCalled()
   })

   it('opens the menu of what lies under a corner the star leaves bare, not the star\'s', () => {
      const onRetargetedContextMenu = vi.fn()
      renderPage({ onRetargetedContextMenu })
      rightClickStarAt(196, 196)
      expect(onRetargetedContextMenu).toHaveBeenCalledOnce()
      expect((onRetargetedContextMenu.mock.calls[0][0] as HTMLElement).dataset.regionId).toBe('para')
   })

   it('opens the page\'s menu with nothing selectable under the corner', () => {
      const onRetargetedContextMenu = vi.fn()
      renderPage({ onRetargetedContextMenu })
      rightClickStarAt(104, 104)
      expect((onRetargetedContextMenu.mock.calls[0][0] as HTMLElement).dataset.pageIndex).toBe('0')
   })

   it('opens the menu of a guide under the corner', () => {
      const guideDocument: TypstDocument = {
         ...DOCUMENT,
         masters: [{ ...DOCUMENT.masters[0], guides: [{ id: 'g1', axis: 'vertical', at: { unit: 'mm', value: 104 / PT_PER_MM } }] }],
      }
      const layer = pageGuideLayer({
         document: guideDocument, master: guideDocument.masters[0], page: PAGE, isShown: true, drag: null, selectedGuide: null, flashGuide: null, litIds: new Set(), preview: null,
      })
      const onContextMenu = vi.fn()
      const onRetargetedContextMenu = vi.fn()
      renderPage({
         candidates: { ...CONTEXT, document: guideDocument, drawnDocument: guideDocument, showGuides: true },
         guides: { layer, isFull: false, onPress: vi.fn(), onDoubleClick: vi.fn(), onContextMenu },
         onRetargetedContextMenu,
      })
      rightClickStarAt(104, 104)
      expect(onContextMenu.mock.calls[0][0]).toMatchObject({ id: 'g1' })
      expect(onRetargetedContextMenu).not.toHaveBeenCalled()
   })
})

describe('a press on something in front of the selected item', () => {
   // The paragraph is drawn over the star here; the point is on both.
   const behind: Partial<ComponentProps<typeof FramedCanvasPage>> = {
      regions:      [REGIONS[1], REGIONS[0]],
      selectedId:   'star',
      candidates:   { ...CONTEXT, selectedId: 'star' },
      isTextRegion: id => id === 'para',
   }

   function dispatchOnParagraph(type: 'pointerdown' | 'mousedown' | 'click', x: number, y: number): void {
      const button = container.querySelector<HTMLElement>('[data-region-id="para"]')
      act(() => { button?.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })) })
   }

   it('presses the selected item, and the text in front waits for the click to take its caret', () => {
      const onRegionPointerDown = vi.fn()
      const onTextPress = vi.fn(() => true)
      const onSelect = vi.fn()
      renderPage({ ...behind, onRegionPointerDown, onTextPress, onSelect })
      dispatchOnParagraph('pointerdown', 150, 175)
      dispatchOnParagraph('mousedown', 150, 175)
      expect(onRegionPointerDown.mock.calls.map(call => call[0])).toEqual(['star'])
      expect(onTextPress).not.toHaveBeenCalled()
      dispatchOnParagraph('click', 150, 175)
      expect(onTextPress).toHaveBeenCalledOnce()
      expect(onSelect).not.toHaveBeenCalled()
   })

   it('places no caret on the click that ends a drag', () => {
      const onTextPress = vi.fn(() => true)
      renderPage({ ...behind, onTextPress })
      dispatchOnParagraph('pointerdown', 150, 175)
      dispatchOnParagraph('mousedown', 150, 175)
      dispatchOnParagraph('click', 190, 175)
      expect(onTextPress).not.toHaveBeenCalled()
   })

   it('goes to what is in front where the selected item is not under the pointer, or is not selected', () => {
      const onRegionPointerDown = vi.fn()
      const onTextPress = vi.fn(() => true)
      renderPage({ ...behind, onRegionPointerDown, onTextPress })
      dispatchOnParagraph('pointerdown', 500, 190)
      dispatchOnParagraph('mousedown', 500, 190)
      renderPage({ ...behind, selectedId: null, candidates: CONTEXT, onRegionPointerDown, onTextPress })
      dispatchOnParagraph('pointerdown', 150, 175)
      dispatchOnParagraph('mousedown', 150, 175)
      expect(onRegionPointerDown).not.toHaveBeenCalled()
      expect(onTextPress).toHaveBeenCalledTimes(2)
   })

   it('leaves the press to the text while the selected item is typed in', () => {
      const onTextPress = vi.fn(() => true)
      renderPage({ ...behind, isTyping: true, onTextPress })
      dispatchOnParagraph('pointerdown', 150, 175)
      dispatchOnParagraph('mousedown', 150, 175)
      expect(onTextPress).toHaveBeenCalledOnce()
   })
})
