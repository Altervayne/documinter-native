// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstShapeLibrary } from '.'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type ShapeLibraryRequest, type TypstEditing } from '../../contexts/TypstEditingContext'
import { TypstBlocksPanel } from '../TypstBlocksPanel'
import { flowDocument, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import { BLOCKS_CATEGORY_CHOICE } from '../../lib/panelSettings'
import { PT_PER_MM } from '../../lib/typst/pageContentArea'
import { TYPST_STRUCTURE_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { SHAPE_PRESETS, presetDropSizePt } from '../../lib/typst/shapePresets'
import type { Lang } from '../../lib/i18n'
import type { OperationResult, PageMaster, TypstDocument } from '../../lib/typst/model/types'

// The Shape library over the Blocks panel's Library card, on a document of two A4 pages drawn 760 px wide one under the
// other. A tile clicked drops its shape at the center of the page in view; a tile dragged onto the page lands as a
// Shapes card does: behind the text, anchored to the block under it, or on a page with none a free item of the
// template's list for that page; with the template open, on its every-page list with Position locked. Either way one
// undo step.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const PAGE_LEFT = 120
const PAGE_TOP = 32
const PAGE_GAP = 24
const PAGE_WIDTH_PX = 760
const SCALE = PAGE_WIDTH_PX / A4.widthPt
const PAGE_HEIGHT_PX = A4.heightPt * SCALE

let container: HTMLDivElement
let root: Root
let canvas: HTMLDivElement
let commits: { kind: string; touched: string[] }[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }
let openTemplate: string | null

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function pageTop(page: number): number {
   return PAGE_TOP + page * (PAGE_HEIGHT_PX + PAGE_GAP)
}

/** The screen point of a point on a page. */
function screen(page: number, x: number, y: number): [number, number] {
   return [PAGE_LEFT + x * SCALE, pageTop(page) + y * SCALE]
}

/** Runs an operation on the latest document, shows the result and records the commit; no change, no commit. */
function applyCommit(kind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): string[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   scene.document = result.document
   show(result.document)
   commits.push({ kind, touched: result.touched })
   return result.touched
}

function Harness({ lang }: { lang: Lang }) {
   const [document, setDocument] = useState(scene.document)
   const [library, setLibraryState] = useState<ShapeLibraryRequest | null>(null)
   const editing = {
      document,
      selectedId: null,
      templateMode: openTemplate,
      pen: 'off',
      armPen: () => {},
      disarmPen: () => {},
      shapeLibrary: library,
      openShapeLibrary: () => setLibraryState(previous => ({ serial: (previous?.serial ?? 0) + 1 })),
      closeShapeLibrary: () => setLibraryState(null),
      commit: (kind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(kind, operation, setDocument),
      reveal: () => {},
      holdInsert: () => {},
      focusName: () => {},
      requestArrayMenu: () => {},
      openEditor: () => {},
   } as unknown as TypstEditing
   return createElement(LangProvider, {
      lang,
      setLang: () => {},
      children: createElement(ToastProvider, {
         children: createElement(TypstEditingProvider, {
            value:    editing,
            children: createElement('div', null, createElement(TypstBlocksPanel), createElement(TypstShapeLibrary)),
         }),
      }),
   })
}

function mount(lang: Lang = 'en'): void {
   root = createRoot(container)
   act(() => root.render(createElement(Harness, { lang })))
}

const LETTERHEAD: PageMaster = testMaster({ id: 'master', name: 'Letterhead' })

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   // jsdom has no CSS.escape; the fixture's ids need no escaping.
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   localStorage.clear()
   localStorage.setItem(BLOCKS_CATEGORY_CHOICE.key, JSON.stringify('shapes'))
   commits = []
   openTemplate = null
   scene.document = flowDocument([leaf('intro', 'p', { richText: [{ text: 'The first paragraph.' }] })], { masters: [LETTERHEAD] })
   container = document.createElement('div')
   document.body.appendChild(container)
   canvas = document.createElement('div')
   canvas.setAttribute('data-typst-canvas', '')
   canvas.getBoundingClientRect = () => rect(0, 0, 2000, 4000)
   for (const index of [0, 1]) {
      const page = document.createElement('div')
      page.setAttribute('data-page-index', String(index))
      page.setAttribute('data-page-width-pt', String(A4.widthPt))
      page.setAttribute('data-page-height-pt', String(A4.heightPt))
      page.setAttribute('data-page-master', 'master')
      page.getBoundingClientRect = () => rect(PAGE_LEFT, pageTop(index), PAGE_WIDTH_PX, PAGE_HEIGHT_PX)
      canvas.append(page)
   }
   document.body.append(canvas)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   canvas.remove()
   document.body.innerHTML = ''
   localStorage.clear()
})

// ###########
// # HELPERS #
// ###########

/** Draws the paragraph of the flow at the top of the first page. */
function drawIntro(): void {
   const region = document.createElement('button')
   region.setAttribute('data-region-id', 'intro')
   region.getBoundingClientRect = () => rect(PAGE_LEFT + 57 * SCALE, pageTop(0) + 57 * SCALE, 481 * SCALE, 20 * SCALE)
   canvas.querySelector('[data-page-index="0"]')?.append(region)
}

function libraryCard(): HTMLButtonElement {
   const card = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))
      .find(element => element.querySelector('span.font-semibold')?.textContent?.match(/^(Shape library|Bibliothèque de formes)$/) != null)
   if (card === undefined) throw new Error('no Library card')
   return card
}

function windowElement(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('[role="dialog"]')
}

function tile(id: string): HTMLButtonElement {
   const element = document.body.querySelector<HTMLButtonElement>(`[data-preset="${id}"]`)
   if (element === null) throw new Error(`no tile ${id}`)
   return element
}

function footer(): HTMLElement {
   return document.body.querySelector<HTMLElement>('[data-shape-library-footer]')!
}

function openLibrary(): void {
   act(() => libraryCard().click())
}

function press(target: HTMLElement, x: number, y: number): void {
   act(() => { target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y })) })
}

function moveTo(x: number, y: number): void {
   act(() => { window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: y, altKey: true })) })
}

function release(x: number, y: number): void {
   act(() => { window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y, altKey: true })) })
}

function hover(target: HTMLElement): void {
   act(() => { target.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
}

function unhover(target: HTMLElement): void {
   act(() => { target.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })) })
}

// #########
// # TESTS #
// #########

describe('the Library card', () => {
   it('sits last among the Shapes cards, wide, with four presets drawn on it, and opens the window on a click', () => {
      mount()
      const card = libraryCard()
      expect(card.textContent).toContain('16 presets: polygons, stars and paths')
      expect(card.className).toContain('col-span-full')
      expect(card.querySelectorAll('svg svg path')).toHaveLength(4)
      expect(card.getAttribute('aria-pressed')).toBe('false')
      expect(windowElement()).toBeNull()
      openLibrary()
      expect(windowElement()?.getAttribute('aria-label')).toBe('Shape library')
      expect(card.getAttribute('aria-pressed')).toBe('true')
      expect(card.className).toContain('border-accent-fill')
   })

   it('brings the open window forward on a second click instead of opening another', () => {
      mount()
      openLibrary()
      const first = windowElement()
      act(() => (document.activeElement as HTMLElement | null)?.blur())
      openLibrary()
      expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(1)
      expect(windowElement()).toBe(first)
      expect(document.activeElement).toBe(first)
   })

   it('closes with the close button and with Escape, and the card rests again', () => {
      mount()
      openLibrary()
      act(() => document.body.querySelector<HTMLButtonElement>('.paw-window-close')!.click())
      expect(windowElement()).toBeNull()
      expect(libraryCard().getAttribute('aria-pressed')).toBe('false')
      openLibrary()
      act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(windowElement()).toBeNull()
   })
})

describe('the window', () => {
   it('shows sixteen tiles in one grid, each with its name and what it lands as', () => {
      mount()
      openLibrary()
      const tiles = Array.from(document.body.querySelectorAll<HTMLElement>('[data-preset]'))
      expect(tiles).toHaveLength(16)
      expect(document.body.querySelector('.shape-library-count')?.textContent).toBe('16')
      const lines = tiles.map(element => [element.querySelector('.shape-library-name')?.textContent, element.querySelector('.shape-library-landing')?.textContent])
      expect(lines[0]).toEqual(['Triangle', 'Polygon, 3 sides'])
      expect(lines[4]).toEqual(['Octagon', 'Polygon, 8 sides'])
      expect(lines[5]).toEqual(['Star', 'Star, 5 points'])
      expect(lines[7]).toEqual(['Burst', 'Star, 12 points'])
      expect(lines[8]).toEqual(['Heart', 'Path'])
      expect(lines[15]).toEqual(['Wave', 'Path'])
      expect(tiles.every(element => element.querySelector('svg path') !== null)).toBe(true)
      expect(footer().textContent).toContain('Drag a preset onto the page, or click to drop it at the center.')
   })

   it('spells out what a hovered tile lands as in the footer, and goes back to the help on leaving', () => {
      mount()
      openLibrary()
      hover(tile('heart'))
      expect(footer().textContent).toBe('Heart lands as a Path: edit its points with the pen. It has no sides or points field.')
      expect(footer().querySelector('b')?.textContent).toBe('Heart')
      hover(tile('pentagon'))
      expect(footer().textContent).toBe('Pentagon lands as a Polygon with 5 sides, editable by number.')
      hover(tile('star-six'))
      expect(footer().textContent).toBe('Six-point star lands as a Star with 6 points, editable by number.')
      unhover(tile('star-six'))
      expect(footer().textContent).toContain('Polygons and stars stay editable by number')
   })

   it('reads in French, accents kept', () => {
      mount('fr')
      act(() => libraryCard().click())
      expect(windowElement()?.getAttribute('aria-label')).toBe('Bibliothèque de formes')
      const six = tile('star-six')
      expect(six.querySelector('.shape-library-name')?.textContent).toBe('Étoile à six branches')
      expect(six.querySelector('.shape-library-landing')?.textContent).toBe('Étoile, 6 branches')
      expect(tile('hexagon').querySelector('.shape-library-landing')?.textContent).toBe('Polygone, 6 côtés')
      expect(tile('heart').querySelector('.shape-library-name')?.textContent).toBe('Cœur')
      hover(tile('heart'))
      expect(footer().textContent).toBe('Cœur arrive comme un tracé : modifiez ses points à la plume. Il n\'a pas de champ de côtés ou de branches.')
      hover(tile('octagon'))
      expect(footer().textContent).toBe('Octogone arrive comme un polygone de 8 côtés, modifiable par un nombre.')
      unhover(tile('octagon'))
      expect(footer().textContent).toContain('Faites glisser une forme sur la page')
   })
})

describe('a tile clicked', () => {
   // The canvas column is 600 px tall from the top: page 0 fills it, page 1 starts below.
   beforeEach(() => {
      canvas.getBoundingClientRect = () => rect(0, 0, 2000, 600)
   })

   it('drops its shape at the center of the page in view, behind the text, in one undo step', () => {
      mount()
      openLibrary()
      act(() => tile('heart').click())
      expect(commits).toEqual([{ kind: TYPST_STRUCTURE_UNDO_KIND, touched: [expect.any(String)] }])
      const heart = SHAPE_PRESETS.find(preset => preset.id === 'heart')!
      const item = scene.document.masters[0].first?.items?.at(-1)
      expect(item).toMatchObject({ layer: 'background', body: [], frame: { fill: '#e8eef6' } })
      expect(item?.lock).toBeUndefined()
      expect(item?.shape).toEqual(heart.shape)
      const sizePt = presetDropSizePt(heart)
      expect(item?.width?.value).toBeCloseTo(sizePt.widthPt / PT_PER_MM, 2)
      expect(item?.height?.value).toBeCloseTo(sizePt.heightPt / PT_PER_MM, 2)
   })

   it('drops its shape anchored to the block under it, in one undo step', () => {
      drawIntro()
      mount()
      openLibrary()
      act(() => tile('heart').click())
      act(() => tile('octagon').click())
      expect(commits).toHaveLength(2)
      expect(scene.document.flow.map(node => (node.kind === 'placed' ? node.shape?.kind : node.id))).toEqual(['path', 'polygon', 'intro'])
      expect(scene.document.flow[0]).toMatchObject({ layer: 'background', body: [], shape: SHAPE_PRESETS.find(preset => preset.id === 'heart')!.shape })
      expect(scene.document.masters[0].first).toBeUndefined()
   })

   it('lands a polygon or a star as the parametric shape, so its sides stay editable', () => {
      mount()
      openLibrary()
      act(() => tile('octagon').click())
      act(() => tile('burst').click())
      expect(commits).toHaveLength(2)
      const items = scene.document.masters[0].first?.items ?? []
      expect(items.map(item => item.shape)).toEqual([{ kind: 'polygon', sides: 8 }, { kind: 'star', points: 12, innerRatio: 0.7 }])
   })

   it('makes a position locked item of the every-page list while the template is open', () => {
      openTemplate = 'master'
      mount()
      openLibrary()
      act(() => tile('leaf').click())
      expect(commits).toHaveLength(1)
      const item = scene.document.masters[0].items.at(-1)
      expect(item).toMatchObject({ layer: 'background', lock: 'position', body: [] })
      expect(item?.shape?.kind).toBe('path')
   })

   it('drops nothing when no page is in view', () => {
      mount()
      openLibrary()
      canvas.getBoundingClientRect = () => rect(0, -5000, 2000, 600)
      act(() => tile('heart').click())
      expect(commits).toEqual([])
   })
})

describe('a tile dragged onto the page', () => {
   it('lands free on the list of the page it is released over, centered on the pointer, behind the text, in one undo step', () => {
      mount()
      openLibrary()
      const spot = screen(1, 300, 500)
      const burst = tile('burst')
      press(burst, 10, 10)
      moveTo(spot[0], spot[1])
      // The held shape shows its frame and the template it becomes an item of, and a ghost of the tile follows the pointer.
      expect(document.body.querySelector('[data-shape-drop-chip]')?.textContent).toBe('Page item on Letterhead')
      expect(document.body.querySelectorAll('[data-preset="burst"]')).toHaveLength(2)
      expect(document.body.querySelector('.drag-funnel [data-preset="burst"]')).not.toBeNull()
      release(spot[0], spot[1])
      expect(commits).toEqual([{ kind: TYPST_STRUCTURE_UNDO_KIND, touched: [expect.any(String)] }])
      expect(scene.document.masters[0].first).toBeUndefined()
      const item = scene.document.masters[0].following?.items?.[0]
      expect(item).toMatchObject({ layer: 'background', body: [], shape: { kind: 'star', points: 12, innerRatio: 0.7 } })
      expect(item?.lock).toBeUndefined()
      const burstSize = presetDropSizePt(SHAPE_PRESETS.find(preset => preset.id === 'burst')!)
      expect((item?.dx.value ?? 0) * PT_PER_MM + burstSize.widthPt / 2).toBeCloseTo(300, 0)
      expect(document.body.querySelector('[data-shape-drop-chip]')).toBeNull()
   })

   it('lands a path preset at its own proportions, and does not also click-drop', () => {
      mount()
      openLibrary()
      const spot = screen(0, 300, 400)
      const arrow = tile('arrow')
      press(arrow, 10, 10)
      moveTo(spot[0], spot[1])
      release(spot[0], spot[1])
      // The click a release fires on the tile belongs to the drag.
      act(() => arrow.click())
      expect(commits).toHaveLength(1)
      const item = scene.document.masters[0].first?.items?.[0]
      expect(item?.shape?.kind).toBe('path')
      expect(item?.width?.value).toBeCloseTo(30, 2)
      expect(item?.height?.value).toBeLessThan(30)
   })

   it('lands anchored to the block it is held over, the pin naming that block, in one undo step', () => {
      drawIntro()
      mount()
      openLibrary()
      const spot = screen(0, 300, 200)
      press(tile('burst'), 10, 10)
      moveTo(spot[0], spot[1])
      expect(document.body.textContent).toContain('Anchor: The first paragraph.')
      expect(document.body.querySelector('[data-shape-drop-chip]')).toBeNull()
      release(spot[0], spot[1])
      expect(commits).toEqual([{ kind: TYPST_STRUCTURE_UNDO_KIND, touched: [expect.any(String)] }])
      expect(scene.document.flow).toMatchObject([{ kind: 'placed', layer: 'background', shape: { kind: 'star', points: 12 } }, { id: 'intro' }])
   })

   it('lands in the open template\'s every-page list, position locked, with the template\'s bands drawn', () => {
      openTemplate = 'master'
      mount()
      openLibrary()
      const spot = screen(0, 300, 30)
      press(tile('drop'), 10, 10)
      moveTo(spot[0], spot[1])
      release(spot[0], spot[1])
      expect(commits).toHaveLength(1)
      const item = scene.document.masters[0].items.at(-1)
      expect(item).toMatchObject({ layer: 'background', lock: 'position', body: [] })
      expect(item?.shape?.kind).toBe('path')
   })

   it('drops nothing when released off the page', () => {
      mount()
      openLibrary()
      press(tile('star'), 10, 10)
      moveTo(5, 700)
      release(5, 700)
      expect(commits).toEqual([])
      expect(document.body.querySelector('[data-shape-drop-chip]')).toBeNull()
      expect(document.body.querySelectorAll('[data-preset="star"]')).toHaveLength(1)
   })

   it('treats a press that never moves as a click', () => {
      mount()
      openLibrary()
      const star = tile('star')
      press(star, 10, 10)
      release(10, 10)
      act(() => star.click())
      expect(commits).toHaveLength(1)
   })
})
