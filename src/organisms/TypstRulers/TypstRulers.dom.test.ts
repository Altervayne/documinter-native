// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, createRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstRuledArea, TypstRulers } from '.'
import { LangProvider } from '../../contexts/LangContext'
import { LengthUnitContext } from '../../contexts/LengthUnitContext'
import { CSS_PX_PER_PT } from '../../lib/typst/canvasZoom'
import { rulerBodiesOf, type RulerSelection } from '../../lib/typst/rulerLayout'
import type { Lang } from '../../lib/i18n'
import type { LengthUnit } from '../../lib/lengthUnits'
import type { PageMaster } from '../../lib/typst/model/types'
import type { PageGuideLayer } from '../../lib/typst/guideView'
import type { NewGuideAsk } from '../../lib/typst/newGuideDefaults'

// The rulers over a canvas of A4 pages laid out like the real one (a column 24 px in, 32 px of padding and of gap),
// their boxes on screen reported from the scroll offsets, since jsdom lays nothing out.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const LETTERHEAD: PageMaster = {
   id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 42, right: 20, bottom: 24, left: 20 }, items: [],
}

// Where the scroll area sits on screen, under a 20 px ruler row and beside a 20 px ruler column.
const SCROLL_BOX = { left: 20, top: 60, width: 800, height: 600 }
const COLUMN_LEFT_PX = 24
const PADDING_PX = 32
const GAP_PX = 32

const NO_SELECTION: RulerSelection = { boxes: [], topPage: null }

let container: HTMLDivElement
let root: Root
let setUnit: ReturnType<typeof vi.fn<(unit: LengthUnit) => void>>
let onHide: ReturnType<typeof vi.fn<() => void>>
let onToggleGuides: ReturnType<typeof vi.fn<() => void>>
let onGuidePress: ReturnType<typeof vi.fn<(side: 'top' | 'left', event: ReactPointerEvent<HTMLDivElement>) => void>>
let onNewGuide: ReturnType<typeof vi.fn<(ask: NewGuideAsk) => void>>
let originalRect: typeof Element.prototype.getBoundingClientRect
// Made once per test, outside the harness's render.
let areaRef: RefObject<HTMLDivElement | null>
let scrollRef: RefObject<HTMLDivElement | null>

interface Scene {
   pageCount:   number
   percent:     number
   showsRulers: boolean
   selection:   RulerSelection
   unit:        LengthUnit
   lang:        Lang
   /** The page template of each page, the last one going on. */
   masters:     PageMaster[]
   /** Every page's guides. */
   guides:      PageGuideLayer
   showGuides:  boolean
}

const NO_GUIDES: PageGuideLayer = { masterId: LETTERHEAD.id, lines: [] }

const DEFAULT_SCENE: Scene = {
   pageCount: 3, percent: 100, showsRulers: true, selection: NO_SELECTION, unit: 'mm', lang: 'en', masters: [LETTERHEAD], guides: NO_GUIDES, showGuides: true,
}

function pageWidthPx(percent: number): number {
   return A4.widthPt * CSS_PX_PER_PT * percent / 100
}

function pageHeightPx(percent: number): number {
   return A4.heightPt * CSS_PX_PER_PT * percent / 100
}

function Canvas({ scene }: { scene: Scene }) {
   const pages = Array.from({ length: scene.pageCount }, () => A4)
   const bodies = rulerBodiesOf(pages, pages.map((_page, index) => scene.masters[Math.min(index, scene.masters.length - 1)]))
   return createElement(TypstRuledArea, {
      areaRef,
      showsRulers: scene.showsRulers,
      rulers:      createElement(TypstRulers, {
         areaRef, scrollRef, bodies, pages, selection: scene.selection, zoomPercent: scene.percent, onHide,
         guides: pages.map(() => scene.guides), showGuides: scene.showGuides, onToggleGuides, onGuidePress, onNewGuide,
      }),
      children:    createElement('div', { ref: scrollRef, 'data-scroll': '' },
         createElement('div', { 'data-column': '' }, pages.map((page, index) => createElement('div', {
            key:                   index,
            'data-page-index':     index,
            'data-page-width-pt':  page.widthPt,
            'data-page-height-pt': page.heightPt,
            'data-page-master':    scene.masters[Math.min(index, scene.masters.length - 1)].id,
            'data-percent':        scene.percent,
         })))),
   })
}

function render(overrides: Partial<Scene> = {}): void {
   const scene = { ...DEFAULT_SCENE, ...overrides }
   const canvas = createElement(LengthUnitContext.Provider, { value: { unit: scene.unit, setUnit } }, createElement(Canvas, { scene }))
   act(() => root.render(createElement(LangProvider, { lang: scene.lang, setLang: () => {}, children: canvas })))
}

function scroller(): HTMLElement {
   return container.querySelector<HTMLElement>('[data-scroll]')!
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

/** Boxes on screen, from the scroll offsets: the scroll area, the two rulers beside it, the pages in its column. */
function layoutRect(element: Element): DOMRect {
   const scroll = element.closest('[data-scroll]') as HTMLElement | null
   if (element instanceof HTMLElement && element.dataset.scroll !== undefined) return rect(SCROLL_BOX.left, SCROLL_BOX.top, SCROLL_BOX.width, SCROLL_BOX.height)
   if (element instanceof HTMLElement && element.dataset.ruler === 'top') return rect(SCROLL_BOX.left, SCROLL_BOX.top - 20, SCROLL_BOX.width, 20)
   if (element instanceof HTMLElement && element.dataset.ruler === 'left') return rect(SCROLL_BOX.left - 20, SCROLL_BOX.top, 20, SCROLL_BOX.height)
   if (element instanceof HTMLElement && element.dataset.pageIndex !== undefined && scroll !== null) {
      const percent = Number(element.dataset.percent)
      const index = Number(element.dataset.pageIndex)
      const top = PADDING_PX + index * (pageHeightPx(percent) + GAP_PX)
      return rect(SCROLL_BOX.left + COLUMN_LEFT_PX - scroll.scrollLeft, SCROLL_BOX.top + top - scroll.scrollTop, pageWidthPx(percent), pageHeightPx(percent))
   }
   return rect(0, 0, 0, 0)
}

function scrollTo(top: number, left = 0): void {
   const element = scroller()
   element.scrollTop = top
   element.scrollLeft = left
   act(() => { element.dispatchEvent(new Event('scroll')) })
}

function pointerAt(type: 'pointermove' | 'pointerleave', clientX = 0, clientY = 0): void {
   const area = container.querySelector('[data-typst-ruled]')!
   act(() => { area.dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: type === 'pointermove' })) })
}

/** The labels of a ruler, or of one page's ticks on it (by its place among the pages drawn). */
function labels(side: 'top' | 'left', page?: number): string[] {
   const groups = Array.from(container.querySelectorAll(`[data-ruler="${side}"] [data-ruler-ticks]`))
   const scoped = page === undefined ? groups : groups.slice(page, page + 1)
   return scoped.flatMap(group => Array.from(group.querySelectorAll('text'), text => text.textContent ?? ''))
}

function button(label: string): HTMLButtonElement | undefined {
   return Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(candidate => candidate.textContent === label)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   setUnit = vi.fn<(unit: LengthUnit) => void>()
   onHide = vi.fn<() => void>()
   onToggleGuides = vi.fn<() => void>()
   onGuidePress = vi.fn<(side: 'top' | 'left', event: ReactPointerEvent<HTMLDivElement>) => void>()
   onNewGuide = vi.fn<(ask: NewGuideAsk) => void>()
   areaRef = createRef<HTMLDivElement>()
   scrollRef = createRef<HTMLDivElement>()
   originalRect = Element.prototype.getBoundingClientRect
   Element.prototype.getBoundingClientRect = function (this: Element) { return layoutRect(this) }
   Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get(this: HTMLElement) { return this.dataset.scroll === undefined ? 0 : SCROLL_BOX.height } })
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   Element.prototype.getBoundingClientRect = originalRect
   delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
})

describe('the rulers', () => {
   it('name the unit in the corner and count from the paper edge in it', () => {
      render()
      expect(container.querySelector('[data-ruler-corner]')?.textContent).toBe('mm')
      expect(labels('top').slice(0, 4)).toEqual(['0', '10', '20', '30'])
      const zero = container.querySelector('[data-ruler="top"] [data-ruler-ticks] line')!
      expect(zero.getAttribute('x1')).toBe(String(COLUMN_LEFT_PX + 0.5))
   })

   it('start the left ruler at zero on every page and leave the gap between pages blank', () => {
      render()
      const pages = container.querySelectorAll('[data-ruler="left"] [data-ruler-ticks]')
      expect(pages.length).toBe(2)
      expect(labels('left', 0)[0]).toBe('0')
      expect(labels('left', 1)[0]).toBe('0')
      const tones = Array.from(container.querySelectorAll('[data-ruler="left"] .typst-ruler-margin'))
      const firstBottom = Number(tones[0].getAttribute('y')) + Number(tones[0].getAttribute('height'))
      expect(Number(tones[1].getAttribute('y')) - firstBottom).toBeCloseTo(GAP_PX, 6)
   })

   it('shade the margins of the page template and leave the text area lightest', () => {
      render({ percent: 200 })
      const pxPerMm = 2 * CSS_PX_PER_PT * 72 / 25.4
      const margin = container.querySelector('[data-ruler="top"] .typst-ruler-margin')!
      const body = container.querySelector('[data-ruler="top"] .typst-ruler-body')!
      expect(Number(margin.getAttribute('x'))).toBeCloseTo(COLUMN_LEFT_PX, 6)
      expect(Number(body.getAttribute('x'))).toBeCloseTo(COLUMN_LEFT_PX + 20 * pxPerMm, 3)
      expect(Number(body.getAttribute('width'))).toBeCloseTo(170 * pxPerMm, 1)
      const leftBody = container.querySelector('[data-ruler="left"] .typst-ruler-body')!
      expect(Number(leftBody.getAttribute('y'))).toBeCloseTo(PADDING_PX + 42 * pxPerMm, 3)
      expect(Number(leftBody.getAttribute('height'))).toBeCloseTo((297 - 42 - 24) * pxPerMm, 1)
   })

   it('follow a scroll by one transform, leaving what they drew as it was', () => {
      render()
      const tick = container.querySelector('[data-ruler="left"] [data-ruler-ticks] line')!
      const position = tick.getAttribute('y1')
      scrollTo(300, 40)
      expect(container.querySelector('[data-ruler="left"] svg > g')?.getAttribute('transform')).toBe('translate(0 -300)')
      expect(container.querySelector('[data-ruler="top"] svg > g')?.getAttribute('transform')).toBe('translate(-40 0)')
      expect(container.querySelector('[data-ruler="left"] [data-ruler-ticks] line')).toBe(tick)
      expect(tick.getAttribute('y1')).toBe(position)
   })

   it('draw the pages that come near the view as the canvas scrolls, and drop those that leave it', () => {
      render({ pageCount: 6 })
      const drawn = (): string[] => Array.from(container.querySelectorAll('[data-ruler="left"] [data-ruler-page]'), group => group.getAttribute('data-ruler-page') ?? '')
      expect(drawn()).toEqual(['0', '1'])
      scrollTo(PADDING_PX + 3 * (pageHeightPx(100) + GAP_PX))
      expect(drawn()).toEqual(['2', '3', '4'])
   })

   it('show two pages on the left ruler at 50%, each counting from its own top', () => {
      render({ percent: 50 })
      expect(container.querySelectorAll('[data-ruler="left"] [data-ruler-ticks]').length).toBe(2)
      expect([labels('left', 0)[0], labels('left', 1)[0]]).toEqual(['0', '0'])
   })

   it('label in French with a decimal comma', () => {
      render({ unit: 'cm', lang: 'fr', percent: 200 })
      expect(labels('top').slice(0, 3)).toEqual(['0', '0,5', '1'])
      render({ unit: 'in', lang: 'fr' })
      expect(container.querySelector('[data-ruler-corner]')?.textContent).toBe('po')
   })

   it('follow on the top ruler the page under the pointer when it is drawn differently across', () => {
      const wide = { ...LETTERHEAD, id: 'wide', margins: { top: 10, right: 10, bottom: 10, left: 40 } }
      render({ masters: [LETTERHEAD, wide] })
      const pxPerMm = CSS_PX_PER_PT * 72 / 25.4
      const bodyLeft = (): number => Number(container.querySelector('[data-ruler="top"] .typst-ruler-body')?.getAttribute('x'))
      expect(bodyLeft()).toBeCloseTo(COLUMN_LEFT_PX + 20 * pxPerMm, 1)
      // Over page two.
      pointerAt('pointermove', SCROLL_BOX.left + 200, SCROLL_BOX.top + PADDING_PX + pageHeightPx(100) + GAP_PX + 40)
      expect(bodyLeft()).toBeCloseTo(COLUMN_LEFT_PX + 40 * pxPerMm, 1)
      // Away from the canvas, back to the page at the middle of the view.
      pointerAt('pointerleave')
      expect(bodyLeft()).toBeCloseTo(COLUMN_LEFT_PX + 20 * pxPerMm, 1)
   })

   it('move the pointer marks with the pointer, hidden once it leaves', () => {
      render()
      const [topMark, leftMark] = Array.from(container.querySelectorAll<HTMLElement>('[data-ruler-pointer]'))
      pointerAt('pointermove', SCROLL_BOX.left + 150, SCROLL_BOX.top + 75)
      expect(topMark.style.transform).toBe('translateX(150px)')
      expect(leftMark.style.transform).toBe('translateY(75px)')
      expect(topMark.style.visibility).toBe('visible')
      pointerAt('pointerleave')
      expect(topMark.style.visibility).toBe('hidden')
      expect(leftMark.style.visibility).toBe('hidden')
   })

   it('band the selection on both rulers, on each page that draws it', () => {
      const selection: RulerSelection = {
         boxes:   [{ page: 0, rect: { x: 100, y: 200, width: 150, height: 30 } }, { page: 1, rect: { x: 100, y: 50, width: 150, height: 30 } }],
         topPage: 0,
      }
      render({ selection })
      const pxPerPt = CSS_PX_PER_PT
      const top = container.querySelector('[data-ruler="top"] [data-ruler-selection] rect')!
      expect(Number(top.getAttribute('x'))).toBeCloseTo(COLUMN_LEFT_PX + 100 * pxPerPt, 6)
      expect(Number(top.getAttribute('width'))).toBeCloseTo(150 * pxPerPt, 6)
      const left = Array.from(container.querySelectorAll('[data-ruler="left"] [data-ruler-selection] rect'))
      expect(left).toHaveLength(2)
      expect(Number(left[1].getAttribute('y'))).toBeCloseTo(PADDING_PX + pageHeightPx(100) + GAP_PX + 50 * pxPerPt, 6)
   })
})

describe('the ruler menu', () => {
   it('opens from the corner: the unit for all documents, and Hide rulers', () => {
      render()
      act(() => { container.querySelector<HTMLButtonElement>('[data-ruler-corner]')?.click() })
      expect(document.body.textContent).toContain('Ruler options')
      expect(document.body.textContent).toContain('Units, for all documents')
      act(() => { button('in')?.click() })
      expect(setUnit).toHaveBeenCalledWith('in')
      act(() => { Array.from(document.body.querySelectorAll('button')).find(candidate => candidate.textContent?.startsWith('Hide rulers'))?.click() })
      expect(onHide).toHaveBeenCalledOnce()
   })

   it('offers New guide... right under Guides, before Hide rulers', () => {
      render()
      act(() => { container.querySelector<HTMLButtonElement>('[data-ruler-corner]')?.click() })
      const menu = document.body.querySelector('[data-context-menu]')!
      const rows = Array.from(menu.children, child => (child.matches('[data-menu-row]') ? child.textContent ?? '' : child.matches('.h-px') ? '---' : null)).filter(row => row !== null)
      expect(rows.slice(-4)).toEqual(['GuidesCtrl+;', 'New guide...', '---', 'Hide rulersCtrl+R'])
   })

   it('opens the New guide window from the top ruler on a vertical guide at the x pressed, in the unit', () => {
      render({ percent: 300 })
      const pxPerMm = 3 * CSS_PX_PER_PT * 72 / 25.4
      const event = new MouseEvent('contextmenu', { clientX: SCROLL_BOX.left + COLUMN_LEFT_PX + 71.5 * pxPerMm, clientY: SCROLL_BOX.top - 10, bubbles: true, cancelable: true })
      act(() => { container.querySelector('[data-ruler="top"]')?.dispatchEvent(event) })
      act(() => { button('New guide...')?.click() })
      expect(onNewGuide).toHaveBeenCalledWith({ masterId: LETTERHEAD.id, axis: 'vertical', at: { unit: 'mm', value: 71.5 } })
   })

   it('opens it from the left ruler on a horizontal guide at the y pressed on the page under it', () => {
      const cover = { ...LETTERHEAD, id: 'cover' }
      render({ percent: 300, masters: [LETTERHEAD, cover] })
      const pxPerMm = 3 * CSS_PX_PER_PT * 72 / 25.4
      scrollTo(PADDING_PX + pageHeightPx(300) + GAP_PX)
      // The top of page two now sits at the top of the scroll area.
      const event = new MouseEvent('contextmenu', { clientX: SCROLL_BOX.left - 10, clientY: SCROLL_BOX.top + 138 * pxPerMm, bubbles: true, cancelable: true })
      act(() => { container.querySelector('[data-ruler="left"]')?.dispatchEvent(event) })
      act(() => { button('New guide...')?.click() })
      expect(onNewGuide).toHaveBeenCalledWith({ masterId: 'cover', axis: 'horizontal', at: { unit: 'mm', value: 138 } })
   })

   it('opens it from the corner on a vertical guide at 50 %', () => {
      render()
      act(() => { container.querySelector<HTMLButtonElement>('[data-ruler-corner]')?.click() })
      act(() => { button('New guide...')?.click() })
      expect(onNewGuide).toHaveBeenCalledWith({ masterId: LETTERHEAD.id, axis: 'vertical', at: { unit: 'percent', value: 50 } })
   })

   it('opens on a right-click on either ruler', () => {
      render()
      const event = new MouseEvent('contextmenu', { clientX: 300, clientY: 50, bubbles: true, cancelable: true })
      act(() => { container.querySelector('[data-ruler="left"]')?.dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(true)
      expect(document.body.textContent).toContain('Ruler options')
   })
})

describe('the canvas without rulers', () => {
   it('is the scroll area alone, kept in place (and its scroll) as the rulers come and go', () => {
      render({ showsRulers: false })
      expect(container.querySelector('[data-ruler]')).toBeNull()
      expect(container.querySelector('[data-ruler-corner]')).toBeNull()
      const area = scroller()
      area.scrollTop = 120
      render({ showsRulers: true })
      expect(container.querySelectorAll('[data-ruler]')).toHaveLength(2)
      expect(scroller()).toBe(area)
      render({ showsRulers: false })
      expect(scroller()).toBe(area)
      expect(area.scrollTop).toBe(120)
   })
})

describe('the guides on the rulers', () => {
   const line = (id: string, axis: 'vertical' | 'horizontal', mm: number, extra: Partial<PageGuideLayer['lines'][number]> = {}) => ({
      id, axis, atPt: mm * 72 / 25.4, isSelected: false, isLit: false, isFlashing: false, color: '#be185d', isLocked: false, isDragged: false, isGhost: false, ...extra,
   })
   const LAYER: PageGuideLayer = {
      masterId: LETTERHEAD.id,
      lines:    [line('totals', 'vertical', 115, { isSelected: true }), line('terms', 'horizontal', 162, { isLit: true }), line('gone', 'horizontal', 130, { isGhost: true })],
   }

   function marks(side: 'top' | 'left'): Element[] {
      return Array.from(container.querySelectorAll(`[data-ruler="${side}"] .typst-ruler-guide`))
   }

   it('mark each guide on the ruler that measures it, at its place on the page, the selected and lit ones told apart', () => {
      render({ guides: LAYER, pageCount: 2 })
      const pxPerPt = pageWidthPx(100) / A4.widthPt
      const top = marks('top')
      expect(top.map(mark => mark.getAttribute('data-guide-mark'))).toEqual(['totals'])
      expect(top[0].hasAttribute('data-selected')).toBe(true)
      const stem = top[0].querySelector('line')
      expect(Number(stem?.getAttribute('x1'))).toBeCloseTo(Math.round(COLUMN_LEFT_PX + 115 * 72 / 25.4 * pxPerPt) + 0.5, 6)
      // The left ruler marks the horizontal guides of each page drawn; a ghost has no mark.
      const left = marks('left')
      expect(left.map(mark => mark.getAttribute('data-guide-mark'))).toEqual(['terms', 'terms'])
      expect(left.every(mark => mark.hasAttribute('data-lit'))).toBe(true)
   })

   it('give no mark to press for a guide being dragged out', () => {
      render({ guides: { ...LAYER, lines: [line('new-guide', 'vertical', 60, { isDragged: true, isSelected: true })] } })
      expect(marks('top')).toHaveLength(1)
      expect(marks('top')[0].hasAttribute('data-guide-mark')).toBe(false)
   })

   it('hand a press on either ruler to the guide drag, with its side', () => {
      render({ guides: LAYER })
      act(() => { container.querySelector('[data-ruler="top"]')?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      act(() => { container.querySelector('[data-ruler="left"] [data-guide-mark]')?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(onGuidePress.mock.calls.map(call => call[0])).toEqual(['top', 'left'])
      expect((onGuidePress.mock.calls[1][1].target as Element).closest('[data-guide-mark]')?.getAttribute('data-guide-mark')).toBe('terms')
   })

   it('draw each mark in the color of its guide, and hollow when its category is locked', () => {
      const guides = { ...LAYER, lines: [line('totals', 'vertical', 115, { color: '#4d7c0f', isLocked: true }), line('other', 'vertical', 60)] }
      render({ guides })
      const [locked, open] = marks('top')
      expect((locked as SVGElement).style.getPropertyValue('--typst-guide-color')).toBe('#4d7c0f')
      expect((open as SVGElement).style.getPropertyValue('--typst-guide-color')).toBe('#be185d')
      expect(locked.hasAttribute('data-locked')).toBe(true)
      expect(open.hasAttribute('data-locked')).toBe(false)
      expect(container.querySelector('[data-ruler="top"]')?.hasAttribute('data-locked')).toBe(false)
   })

   it('mark nothing for a guide the layer leaves out, as a hidden category does', () => {
      render({ guides: { ...LAYER, lines: [line('other', 'vertical', 60)] } })
      expect(marks('top').map(mark => mark.getAttribute('data-guide-mark'))).toEqual(['other'])
   })

   it('offer Guides in the ruler menu, checked while shown', () => {
      render({ guides: LAYER })
      act(() => { container.querySelector<HTMLButtonElement>('[data-ruler-corner]')?.click() })
      const item = Array.from(document.body.querySelectorAll('button')).find(candidate => candidate.textContent?.startsWith('Guides'))
      expect(item?.textContent).toContain('Ctrl+;')
      act(() => { item?.click() })
      expect(onToggleGuides).toHaveBeenCalledOnce()
   })
})
