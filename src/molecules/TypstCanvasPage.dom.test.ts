// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { FramedCanvasPage } from './FramedCanvasPage'
import type { SelectionChrome } from './TypstCanvasPage'
import type { ComponentProps } from 'react'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { PageGuideLayer } from '../lib/typst/guideView'
import type { PageGuidesProps } from './TypstPageGuides'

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
   vi.restoreAllMocks()
})

function renderPage(selectionChrome: SelectionChrome, overrides: Partial<ComponentProps<typeof FramedCanvasPage>> = {}): void {
   const page = createElement(FramedCanvasPage, {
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
      ...overrides,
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

// The canvas scrolls under the strips above it: its visible top is at 100 px on screen. The page's top sits at
// `pageTop` on screen; a box 10 pt from the page's top has its padded top at 6 px on the page.
describe('the toolbar near the top of the visible canvas', () => {
   const NEAR_TOP: ClickRegion = { ...REGION, y: 10 }
   let pageTop = 0

   beforeEach(() => {
      container.style.overflowY = 'auto'
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
         const top = this === container ? 100 : this.dataset.pageIndex !== undefined ? pageTop : 0
         return new DOMRect(0, top, 600, 0)
      })
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
         return this.dataset.selectionToolbar !== undefined ? 38 : 0
      })
   })

   function toolbar(): HTMLElement | null {
      return container.querySelector<HTMLElement>('[data-selection-toolbar]')
   }

   it('sits above a box with room above it', () => {
      pageTop = 200
      renderPage('shown', { regions: [NEAR_TOP] })
      expect(toolbar()?.dataset.toolbarSide).toBe('above')
      expect(toolbar()?.classList).toContain('-translate-y-full')
      expect(toolbar()?.style.top).toBe('0px')
   })

   it('sits below a box whose room above is under the strips over the canvas, clear of its handles', () => {
      pageTop = 120
      renderPage('shown', { regions: [NEAR_TOP], toolbarClearance: 26, toolbarClearanceBelow: 6 })
      expect(toolbar()?.dataset.toolbarSide).toBe('below')
      expect(toolbar()?.classList).not.toContain('-translate-y-full')
      // The padded box runs from 6 px to 54 px on the page; the toolbar hangs 6 px under it, and 6 more.
      expect(toolbar()?.style.top).toBe('66px')
   })

   it('goes back above once the canvas scrolls the box down into room', () => {
      pageTop = 120
      renderPage('shown', { regions: [NEAR_TOP] })
      expect(toolbar()?.dataset.toolbarSide).toBe('below')
      pageTop = 200
      act(() => { container.dispatchEvent(new Event('scroll')) })
      expect(toolbar()?.dataset.toolbarSide).toBe('above')
   })

   it('stands over every piece of page chrome', () => {
      pageTop = 200
      renderPage('shown', { regions: [NEAR_TOP] })
      expect(toolbar()?.classList).toContain('z-[45]')
   })
})

describe('the ring of a box at the paper edge', () => {
   it('is cut to the page, never drawn past its top or its bottom', () => {
      const header: ClickRegion = { ...REGION, id: 'header', y: 0.005 }
      const footer: ClickRegion = { ...REGION, id: 'footer', y: PAGE.heightPt - 0.005 - REGION.height }
      renderPage('shown', { regions: [header, footer], selectedId: 'header' })
      const ring = (id: string): CSSStyleDeclaration | undefined => container.querySelector<HTMLElement>(`[data-region-id="${id}"]`)?.style
      expect(Number.parseFloat(ring('header')?.top ?? 'NaN')).toBeGreaterThanOrEqual(0)
      const footerRing = ring('footer')
      expect(Number.parseFloat(footerRing?.top ?? 'NaN') + Number.parseFloat(footerRing?.height ?? 'NaN')).toBeLessThanOrEqual(PAGE.heightPt)
   })
})

describe('the box of a line', () => {
   it('is a band 9 px tall centered on the line, upright or turned with it', () => {
      const level: ClickRegion = { id: 'rule', page: 0, x: 60, y: 200, width: 300, height: 0.5 }
      const turned: ClickRegion = { id: 'slant', page: 0, x: 100, y: 300, width: 100, height: 100, frame: { centerX: 150, centerY: 350, width: 141, height: 0, rotation: 45 } }
      renderPage('shown', { regions: [level, turned, REGION], selectedId: null })
      const box = (id: string): CSSStyleDeclaration | undefined => container.querySelector<HTMLElement>(`[data-region-id="${id}"]`)?.style
      expect(box('rule')?.height).toBe('9px')
      expect(Number.parseFloat(box('rule')?.top ?? 'NaN') + 4.5).toBeCloseTo(200.25)
      expect([box('slant')?.height, box('slant')?.top, box('slant')?.transform]).toEqual(['9px', '345.5px', 'rotate(45deg)'])
      expect(box('reserves')?.height).toBe('48px')
   })
})

describe('a zoomed page', () => {
   it('draws its regions, toolbar and chrome at the zoom in the same render, whatever the last measured width', () => {
      const scales: number[] = []
      const record = (scale: number) => { scales.push(scale); return null }
      renderPage('shown', {
         displayWidthPx: 1200, overlay: record, underlay: record, placedChrome: record, columnChrome: record, linesChrome: record,
      })
      const ring = container.querySelector<HTMLElement>('[data-region-id="reserves"]')?.style
      expect([ring?.left, ring?.top, ring?.width, ring?.height]).toEqual(['116px', '196px', '968px', '88px'])
      expect(container.querySelector<HTMLElement>('[data-selection-toolbar]')?.style.left).toBe('116px')
      expect(new Set(scales)).toEqual(new Set([2]))
   })

   it('scales them down at 50%', () => {
      renderPage('shown', { displayWidthPx: 300 })
      const ring = container.querySelector<HTMLElement>('[data-region-id="reserves"]')?.style
      expect([ring?.left, ring?.top, ring?.width, ring?.height]).toEqual(['26px', '46px', '248px', '28px'])
   })

   it('takes its width as a style instead of filling its column up to 760 px', () => {
      renderPage('shown', { displayWidthPx: 1200 })
      const page = container.querySelector<HTMLElement>('[data-page-index="0"]')
      expect(page?.style.width).toBe('1200px')
      expect(page?.classList.contains('max-w-[760px]')).toBe(false)
      const image = page?.firstElementChild as HTMLElement | null
      expect(image?.style.width).toBe('1200px')
      expect(image?.classList.contains('max-w-[760px]')).toBe(false)
   })

   it('fills its column at fit width, as before', () => {
      renderPage('shown')
      const page = container.querySelector<HTMLElement>('[data-page-index="0"]')
      expect(page?.style.width).toBe('')
      expect(page?.classList.contains('max-w-[760px]')).toBe(true)
   })
})

// A vertical guide at 300 pt runs through the selected paragraph (60 to 540 pt), with a horizontal one under it.
describe('the page template guides on the page', () => {
   const LAYER: PageGuideLayer = {
      masterId: 'master',
      lines:    [
         { id: 'column', axis: 'vertical', atPt: 300, isSelected: false, isLit: false, isFlashing: false, color: '#be185d', isLocked: false, isDragged: false, isGhost: false },
         { id: 'terms', axis: 'horizontal', atPt: 500, isSelected: true, isLit: false, isFlashing: false, color: '#1d4ed8', isLocked: false, isDragged: false, isGhost: false },
      ],
   }

   function guideProps(overrides: Partial<PageGuidesProps> = {}): PageGuidesProps {
      return { layer: LAYER, isFull: false, onPress: () => {}, onDoubleClick: () => {}, onContextMenu: () => {}, ...overrides }
   }

   /** The page's children in their paint order, named by what they are. */
   function stacking(): string[] {
      const page = container.querySelector('[data-page-index]')
      return Array.from(page?.children ?? [], child => {
         const element = child as HTMLElement
         if (element.dataset.guideStrip !== undefined) return 'strip'
         if (element.dataset.guideLine !== undefined) return 'line'
         if (element.dataset.regionId !== undefined) return 'region'
         if (element.dataset.underlay !== undefined) return 'veil'
         return 'other'
      }).filter(name => name !== 'other')
   }

   it('stacks the strips over the veil and under the regions, and the lines over the regions', () => {
      renderPage('shown', { guides: guideProps(), underlay: () => createElement('div', { 'data-underlay': '' }) })
      expect(stacking()).toEqual(['veil', 'strip', 'strip', 'region', 'line', 'line'])
   })

   it('lets a click on text over a guide pick the text: the region takes it, the lines never take the pointer', () => {
      const onSelect = vi.fn<(regionId: string) => void>()
      const onPress = vi.fn<PageGuidesProps['onPress']>()
      renderPage('shown', { guides: guideProps({ onPress }), onSelect })
      for (const line of container.querySelectorAll('[data-guide-line]')) expect(Array.from(line.classList)).toContain('typst-guide-line')
      act(() => { container.querySelector<HTMLElement>('[data-region-id="reserves"]')?.click() })
      expect(onSelect).toHaveBeenCalledWith('reserves', null, expect.any(Object))
      expect(onPress).not.toHaveBeenCalled()
   })

   it('hands a press, a double-click and a right-click on a strip to its guide, and keeps the click off the canvas', () => {
      const onPress = vi.fn<PageGuidesProps['onPress']>()
      const onDoubleClick = vi.fn<PageGuidesProps['onDoubleClick']>()
      const onContextMenu = vi.fn<PageGuidesProps['onContextMenu']>()
      const onCanvasClick = vi.fn()
      // The canvas around the page, which lets the selection go on a click.
      document.body.addEventListener('click', onCanvasClick)
      renderPage('shown', { guides: guideProps({ onPress, onDoubleClick, onContextMenu }) })
      const strip = container.querySelector<HTMLElement>('[data-guide-strip="column"]')
      expect(strip?.style.left).toBe('295.5px')
      act(() => { strip?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      act(() => { strip?.click() })
      act(() => { strip?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      act(() => { strip?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })) })
      expect(onPress.mock.calls[0][0].id).toBe('column')
      expect(onDoubleClick.mock.calls[0][0].id).toBe('column')
      expect(onContextMenu.mock.calls[0][0].id).toBe('column')
      expect(onCanvasClick).not.toHaveBeenCalled()
      document.body.removeEventListener('click', onCanvasClick)
   })

   it('draws a guide lighter on a page and at full strength hovered, selected or in template mode', () => {
      renderPage('shown', { guides: guideProps() })
      const line = (id: string) => container.querySelector<HTMLElement>(`[data-guide-line="${id}"]`)
      expect(line('column')?.dataset.strong).toBeUndefined()
      expect(line('terms')?.dataset.strong).toBe('')
      expect(line('terms')?.dataset.selected).toBe('')
      act(() => { container.querySelector('[data-guide-strip="column"]')?.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
      expect(line('column')?.dataset.strong).toBe('')
      renderPage('shown', { guides: guideProps({ isFull: true }) })
      expect(line('column')?.dataset.strong).toBe('')
   })

   it('gives each line its color and its lock, the strip of a locked guide too', () => {
      const layer = { ...LAYER, lines: [{ ...LAYER.lines[0], isLocked: true }, LAYER.lines[1]] }
      renderPage('shown', { guides: guideProps({ layer }) })
      const line = (id: string) => container.querySelector<HTMLElement>(`[data-guide-line="${id}"]`)
      expect(line('column')?.style.getPropertyValue('--typst-guide-color')).toBe('#be185d')
      expect(line('terms')?.style.getPropertyValue('--typst-guide-color')).toBe('#1d4ed8')
      expect(line('column')?.hasAttribute('data-locked')).toBe(true)
      expect(line('terms')?.hasAttribute('data-locked')).toBe(false)
      expect(container.querySelector('[data-guide-strip="column"]')?.hasAttribute('data-locked')).toBe(true)
      expect(container.querySelector('[data-guide-strip="terms"]')?.hasAttribute('data-locked')).toBe(false)
   })

   it('keeps a locked guide lighter when hovered on a page, and at full strength in template mode or selected', () => {
      const locked = { ...LAYER, lines: LAYER.lines.map(line => ({ ...line, isLocked: true })) }
      renderPage('shown', { guides: guideProps({ layer: locked }) })
      const line = (id: string) => container.querySelector<HTMLElement>(`[data-guide-line="${id}"]`)
      act(() => { container.querySelector('[data-guide-strip="column"]')?.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
      expect(line('column')?.dataset.strong).toBeUndefined()
      expect(line('terms')?.dataset.strong).toBe('')
      renderPage('shown', { guides: guideProps({ layer: locked, isFull: true }) })
      expect(line('column')?.dataset.strong).toBe('')
   })

   it('draws no strip for a ghost or a new guide', () => {
      renderPage('shown', {
         guides: guideProps({
            layer: {
               masterId: 'master',
               lines:    [
                  { ...LAYER.lines[0], isGhost: true },
                  { ...LAYER.lines[1], id: 'new-guide', isDragged: true },
               ],
            },
         }),
      })
      expect(container.querySelectorAll('[data-guide-strip]')).toHaveLength(0)
      expect(container.querySelector<HTMLElement>('[data-guide-line="column"]')?.dataset.ghost).toBe('')
   })
})
