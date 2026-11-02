// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing, type TypstGuideRef } from '../contexts/TypstEditingContext'
import { useTypstGuideDrag, type TypstGuideDrag } from './useTypstGuideDrag'
import { useTypstGuideKeys, type TypstGuideKeys } from './useTypstGuideKeys'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import type { NodeId, OperationResult, PageGuide, PageMaster, TypstDocument } from '../lib/typst/model/types'

// Two A4 pages of the template "Letterhead" drawn at one pixel per point, 30 px apart, in a scroll area with a ruler
// above it and one to its left; a stamp is selected. Guides: vertical 115 mm, horizontal 130 mm and 162 mm. The
// rulers tick every 2 mm at this scale, and a guide snaps within 6 px (about 2.1 mm).

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

interface Commit {
   undoKind: string
   coalesce: boolean | undefined
}

const A4 = { widthPt: 595.2756, heightPt: 841.8898 }
const SCROLL_BOX = { left: 20, top: 60, width: 800, height: 600 }
const PAGE_LEFT = 100
const PAGE_TOP = [100, 100 + A4.heightPt + 30]

const GUIDES: PageGuide[] = [
   { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } },
   { id: 'totals-top', axis: 'horizontal', at: { unit: 'mm', value: 130 } },
   { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 162 } },
]

function letterhead(extra: Partial<PageMaster> = {}): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 42, right: 20, bottom: 24, left: 20 }, items: [], guides: GUIDES, ...extra }],
      flow:    [{ kind: 'block', id: 'stamp', type: 'p', richText: [{ text: 'PAID' }] }],
      assets:  {},
   }
}

/** The letterhead with its guides, all in Uncategorized, locked. */
function lockedLetterhead(): TypstDocument {
   return { ...letterhead(), uncategorizedGuides: { locked: true } }
}

const scene: {
   document:      TypstDocument
   selectedId:    NodeId | null
   selectedGuide: TypstGuideRef | null
   showGuides:    boolean
   focused:       string | null
   drag:          TypstGuideDrag | null
   keys:          TypstGuideKeys | null
   /** The category the tab's last guide went to. */
   lastCategory:  string | null
} = { document: letterhead(), selectedId: 'stamp', selectedGuide: null, showGuides: true, focused: null, drag: null, keys: null, lastCategory: null }

let container: HTMLDivElement
let root: Root
let commits: Commit[]
let views: number
let refusals: { page: number; point: { x: number; y: number } }[]
let snapping: boolean
let originalRect: typeof Element.prototype.getBoundingClientRect
const scrollRef: RefObject<HTMLDivElement | null> = { current: null }

/** Runs a commit on the latest document and records it; an operation that changes nothing records nothing. */
function applyCommit(
   undoKind:  string,
   operation: (current: TypstDocument) => OperationResult,
   options:   { coalesce?: boolean } | undefined,
   show:      (document: TypstDocument) => void,
): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push({ undoKind, coalesce: options?.coalesce })
   scene.document = result.document
   show(result.document)
   return result.touched
}

function noteFocus(guideId: string | null): void {
   scene.focused = guideId
}

/** A view choice: applied like an edit, but counted apart from the commits. */
function applyViewChoice(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): void {
   const result = operation(scene.document)
   if (result.document === scene.document) return
   views += 1
   scene.document = result.document
   show(result.document)
}

function noteCategory(categoryId: string | null): void {
   scene.lastCategory = categoryId
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const [selectedId, setSelectedId] = useState<NodeId | null>(scene.selectedId)
   const [selectedGuide, setSelectedGuide] = useState<TypstGuideRef | null>(null)
   const [showGuides, setShowGuides] = useState(scene.showGuides)
   useEffect(() => {
      scene.selectedId = selectedId
      scene.selectedGuide = selectedGuide
      scene.showGuides = showGuides
   })
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) =>
         applyCommit(undoKind, operation, options, setDocument),
      selectedId,
      selectedGuide,
      selectGuide: (guide: TypstGuideRef | null) => {
         setSelectedGuide(guide)
         if (guide !== null) setSelectedId(null)
      },
      showGuides,
      setShowGuides,
      focusGuideField: noteFocus,
      applyView: (operation: (current: TypstDocument) => OperationResult) => applyViewChoice(operation, setDocument),
      lastGuideCategory: scene.lastCategory,
      noteGuideCategory: noteCategory,
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe) })
}

function Probe() {
   const drag = useTypstGuideDrag({ scrollRef, regions: [], snapping, onRefused: (page, point) => refusals.push({ page, point }) })
   const keys = useTypstGuideKeys({ scrollRef, onRefused: (page, point) => refusals.push({ page, point }) })
   useEffect(() => {
      scene.drag = drag
      scene.keys = keys
   })
   return null
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function mount(document: TypstDocument = letterhead(), showGuides = true): void {
   scene.document = document
   scene.selectedId = 'stamp'
   scene.showGuides = showGuides
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   commits = []
   views = 0
   refusals = []
   scene.lastCategory = null
   snapping = true
   scene.focused = null
   originalRect = Element.prototype.getBoundingClientRect
   Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this instanceof HTMLElement && this.dataset.scroll !== undefined) return rect(SCROLL_BOX.left, SCROLL_BOX.top, SCROLL_BOX.width, SCROLL_BOX.height)
      if (this instanceof HTMLElement && this.dataset.pageIndex !== undefined) return rect(PAGE_LEFT, PAGE_TOP[Number(this.dataset.pageIndex)], A4.widthPt, A4.heightPt)
      return rect(0, 0, 0, 0)
   }
   container = document.createElement('div')
   document.body.appendChild(container)
   const scroll = document.createElement('div')
   scroll.dataset.scroll = ''
   scroll.tabIndex = -1
   PAGE_TOP.forEach((_top, index) => {
      const page = document.createElement('div')
      page.dataset.pageIndex = String(index)
      page.dataset.pageMaster = 'letterhead'
      page.dataset.pageWidthPt = String(A4.widthPt)
      page.dataset.pageHeightPt = String(A4.heightPt)
      scroll.appendChild(page)
   })
   container.appendChild(scroll)
   scrollRef.current = scroll
   const mountPoint = document.createElement('div')
   container.appendChild(mountPoint)
   root = createRoot(mountPoint)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   Element.prototype.getBoundingClientRect = originalRect
})

function guideDrag(): TypstGuideDrag {
   if (scene.drag === null) throw new Error('the probe has not rendered')
   return scene.drag
}

function press(clientX: number, clientY: number, target: Element = document.body): ReactPointerEvent<Element> {
   return { button: 0, clientX, clientY, target, stopPropagation: () => {}, preventDefault: () => {} } as unknown as ReactPointerEvent<Element>
}

function windowPointer(type: string, clientX: number, clientY: number, altKey = false): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX, clientY, altKey })) })
}

/** A ruler mark of a guide, as the rulers draw it. */
function mark(guideId: string): Element {
   const element = document.createElementNS('http://www.w3.org/2000/svg', 'g')
   element.setAttribute('data-guide-mark', guideId)
   element.setAttribute('data-guide-master', 'letterhead')
   return element
}

function yOf(mm: number, page = 0): number {
   return PAGE_TOP[page] + mm * PT_PER_MM
}

function xOf(mm: number): number {
   return PAGE_LEFT + mm * PT_PER_MM
}

function guides(): readonly PageGuide[] {
   return scene.document.masters[0].guides ?? []
}

function positionOf(guideId: string): number | undefined {
   return guides().find(guide => guide.id === guideId)?.at.value
}

describe('dragging a guide out of a ruler', () => {
   it('shows it on its way from the top ruler, adds it once on release, keeps the selection and flashes it', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, 52)
      expect(guideDrag().drag).toBeNull()
      windowPointer('pointermove', 300, yOf(185.6, 1))
      expect(guideDrag().drag).toMatchObject({ kind: 'create', axis: 'horizontal', masterId: 'letterhead', guideId: null, removing: false, templateName: 'Letterhead' })
      expect(guideDrag().drag?.mm).toBeCloseTo(186, 9)
      windowPointer('pointerup', 300, yOf(185.6, 1))
      expect(commits).toEqual([{ undoKind: 'typst-master:letterhead:guides', coalesce: false }])
      const added = guides().at(-1)
      expect(added).toMatchObject({ axis: 'horizontal', at: { unit: 'mm', value: 186 } })
      expect(scene.selectedId).toBe('stamp')
      expect(scene.selectedGuide).toBeNull()
      expect(guideDrag().flash).toEqual({ masterId: 'letterhead', guideId: added?.id })
      expect(guideDrag().drag).toBeNull()
      expect(guideDrag().takeClick()).toBe(true)
   })

   it('holds the resize cursor of its direction for the whole drag, over the paper and over a ruler', () => {
      mount()
      const body = document.body.classList
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, 52)
      expect(body.contains('guide-moving-rows')).toBe(false)
      windowPointer('pointermove', 300, yOf(120))
      expect(body.contains('guide-moving-rows')).toBe(true)
      windowPointer('pointermove', 10, yOf(120))
      expect(body.contains('guide-moving-rows')).toBe(true)
      windowPointer('pointerup', 10, yOf(120))
      expect(body.contains('guide-moving-rows')).toBe(false)
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'totals' }, 'vertical', press(xOf(115), 300)))
      windowPointer('pointermove', xOf(100), 300)
      expect(body.contains('guide-moving-columns')).toBe(true)
      expect(body.contains('guide-moving-rows')).toBe(false)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(body.contains('guide-moving-columns')).toBe(false)
   })

   it('keeps the page cursor when the drag is refused on locked guides', () => {
      mount(lockedLetterhead())
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      expect(document.body.classList.contains('guide-moving-rows')).toBe(false)
      windowPointer('pointerup', 300, yOf(100))
   })

   it('drags a vertical guide out of the left ruler', () => {
      mount()
      act(() => guideDrag().beginFromRuler('left', press(10, 300)))
      windowPointer('pointermove', xOf(60.7), 300)
      windowPointer('pointerup', xOf(60.7), 300)
      expect(guides().at(-1)).toMatchObject({ axis: 'vertical', at: { unit: 'mm', value: 60 } })
   })

   it('snaps to a margin, and goes where Alt puts it', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(43.5))
      expect(guideDrag().drag).toMatchObject({ snapped: true })
      expect(guideDrag().drag?.mm).toBeCloseTo(42, 9)
      windowPointer('pointermove', 300, yOf(43.54), true)
      expect(guideDrag().drag).toMatchObject({ snapped: false })
      expect(guideDrag().drag?.mm).toBeCloseTo(43.5, 9)
      windowPointer('pointerup', 300, yOf(43.54), true)
      expect(positionOf(guides().at(-1)?.id ?? '')).toBe(43.5)
   })

   it('adds nothing when it lands on a guide of its direction, and flashes that guide', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(161))
      windowPointer('pointerup', 300, yOf(161))
      expect(commits).toEqual([])
      expect(guideDrag().flash).toEqual({ masterId: 'letterhead', guideId: 'terms' })
   })

   it('drops a guide released over the ruler or off the paper', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      windowPointer('pointermove', 300, 40)
      expect(guideDrag().drag).toMatchObject({ mm: null, removing: false })
      windowPointer('pointerup', 300, 40)
      expect(commits).toEqual([])
   })

   it('shows the guides again when they were hidden', () => {
      mount(letterhead(), false)
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      expect(scene.showGuides).toBe(true)
   })

   it('puts everything back on Escape', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(guideDrag().drag).toBeNull()
      windowPointer('pointerup', 300, yOf(100))
      expect(commits).toEqual([])
   })
})

describe('moving a guide', () => {
   it('by its ruler mark or on the page: one step, and the guide is selected', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(xOf(115), 50, mark('totals'))))
      windowPointer('pointermove', xOf(108.2), 400)
      expect(guideDrag().drag).toMatchObject({ kind: 'move', guideId: 'totals', axis: 'vertical', removing: false })
      windowPointer('pointerup', xOf(108.2), 400)
      expect(commits).toEqual([{ undoKind: 'typst-master:letterhead:guides', coalesce: false }])
      expect(positionOf('totals')).toBe(108)
      expect(scene.selectedGuide).toEqual({ masterId: 'letterhead', guideId: 'totals' })
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'terms' }, 'horizontal', press(300, yOf(162))))
      windowPointer('pointermove', 300, yOf(200.3, 1))
      windowPointer('pointerup', 300, yOf(200.3, 1))
      expect(positionOf('terms')).toBe(200)
      expect(scene.selectedGuide).toEqual({ masterId: 'letterhead', guideId: 'terms' })
      expect(commits).toHaveLength(2)
   })

   it('removes it when released over a ruler or off the paper, leaving a ghost meanwhile', () => {
      mount()
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'terms' }, 'horizontal', press(300, yOf(162))))
      windowPointer('pointermove', 10, yOf(150))
      expect(guideDrag().drag).toMatchObject({ removing: true, mm: null })
      windowPointer('pointerup', 10, yOf(150))
      expect(commits).toEqual([{ undoKind: 'typst-master:letterhead:guides', coalesce: false }])
      expect(positionOf('terms')).toBeUndefined()
   })

   it('merges with a guide of its direction it lands on, which is then selected', () => {
      mount()
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'terms' }, 'horizontal', press(300, yOf(162))))
      windowPointer('pointermove', 300, yOf(131))
      windowPointer('pointerup', 300, yOf(131))
      expect(commits).toHaveLength(1)
      expect(guides().map(guide => guide.id)).toEqual(['totals', 'totals-top'])
      expect(scene.selectedGuide).toEqual({ masterId: 'letterhead', guideId: 'totals-top' })
   })

   it('selects the guide pressed without moving it', () => {
      mount()
      act(() => guideDrag().beginFromRuler('top', press(xOf(115), 50, mark('totals'))))
      windowPointer('pointermove', xOf(115) + 1, 50)
      windowPointer('pointerup', xOf(115) + 1, 50)
      expect(commits).toEqual([])
      expect(scene.selectedGuide).toEqual({ masterId: 'letterhead', guideId: 'totals' })
      expect(guideDrag().takeClick()).toBe(false)
   })

   it('refuses on locked guides with the label by the pointer, and writes nothing', () => {
      mount(lockedLetterhead())
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'terms' }, 'horizontal', press(300, yOf(162))))
      windowPointer('pointermove', 300, yOf(170))
      windowPointer('pointerup', 300, yOf(170))
      expect(commits).toEqual([])
      expect(guideDrag().drag).toBeNull()
      expect(refusals).toHaveLength(1)
      expect(refusals[0].page).toBe(0)
      expect(refusals[0].point.y).toBeCloseTo(170 * PT_PER_MM, 6)
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      windowPointer('pointerup', 300, yOf(100))
      expect(commits).toEqual([])
      expect(refusals).toHaveLength(2)
   })
})

describe('guides by category', () => {
   /** totals (115 mm) in the locked category "head", totals-top (130 mm) in "columns", terms (162 mm) in Uncategorized. */
   function categorized(columns: { hidden?: true } = {}): TypstDocument {
      return {
         ...letterhead({ guides: [{ ...GUIDES[0], category: 'head' }, { ...GUIDES[1], category: 'columns' }, GUIDES[2]] }),
         guideCategories: [
            { id: 'head', name: 'Head', color: '#c2410c', locked: true },
            { id: 'columns', name: 'Columns', color: '#be185d', ...columns },
         ],
      }
   }

   it('refuses a move in a locked category, and moves the guides of the others', () => {
      mount(categorized())
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'totals' }, 'vertical', press(xOf(115), 300)))
      windowPointer('pointermove', xOf(100), 300)
      windowPointer('pointerup', xOf(100), 300)
      expect(commits).toEqual([])
      expect(refusals).toHaveLength(1)
      expect(positionOf('totals')).toBe(115)
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'totals-top' }, 'horizontal', press(300, yOf(130))))
      windowPointer('pointermove', 300, yOf(170.3))
      windowPointer('pointerup', 300, yOf(170.3))
      expect(commits).toHaveLength(1)
      expect(positionOf('totals-top')).toBe(170)
   })

   it('catches nothing on a guide of a hidden category, which a new guide then lands beside instead of merging with', () => {
      mount(categorized({ hidden: true }))
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(131.2))
      expect(guideDrag().drag).toMatchObject({ snapped: false })
      expect(guideDrag().drag?.mm).toBeCloseTo(132, 9)
      windowPointer('pointerup', 300, yOf(131.2))
      expect(commits).toHaveLength(1)
      expect(guides()).toHaveLength(4)
   })

   it('catches on a guide of a shown category', () => {
      mount(categorized())
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(131.2))
      expect(guideDrag().drag).toMatchObject({ snapped: true })
      expect(guideDrag().drag?.mm).toBeCloseTo(130, 9)
   })

   it('keeps a percent guide a percent when it is moved', () => {
      mount(letterhead({ guides: [{ id: 'middle', axis: 'vertical', at: { unit: 'percent', value: 50 } }] }))
      act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'middle' }, 'vertical', press(xOf(105), 300)))
      windowPointer('pointermove', xOf(63), 300)
      const landed = guideDrag().drag?.mm ?? 0
      windowPointer('pointerup', xOf(63), 300)
      expect(guides()[0].at.unit).toBe('percent')
      expect(guides()[0].at.value).toBeCloseTo(landed / 210 * 100, 3)
   })

   it('drags a new guide into the last category used, drawn in its color on its way, and notes it', () => {
      scene.lastCategory = 'columns'
      mount(categorized())
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      expect(guideDrag().drag).toMatchObject({ kind: 'create', category: 'columns' })
      windowPointer('pointerup', 300, yOf(100))
      expect(guides().at(-1)).toMatchObject({ axis: 'horizontal', category: 'columns' })
      expect(scene.lastCategory).toBe('columns')
   })

   it('sends a new guide to Uncategorized when the last category used is locked', () => {
      scene.lastCategory = 'head'
      mount(categorized())
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      windowPointer('pointerup', 300, yOf(100))
      expect(guides().at(-1)?.category).toBeUndefined()
      expect(scene.lastCategory).toBeNull()
   })

   it('adds a new guide to an open last category while Uncategorized is locked', () => {
      scene.lastCategory = 'columns'
      mount({ ...categorized(), uncategorizedGuides: { locked: true } })
      act(() => guideDrag().addAt('vertical', xOf(60.7), 300))
      expect(guides().at(-1)).toMatchObject({ axis: 'vertical', category: 'columns' })
      expect(refusals).toEqual([])
   })

   it('shows a hidden category again when a new guide goes to it', () => {
      scene.lastCategory = 'columns'
      mount(categorized({ hidden: true }))
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      windowPointer('pointerup', 300, yOf(100))
      expect(views).toBe(1)
      expect(scene.document.guideCategories?.find(category => category.id === 'columns')?.hidden).toBeUndefined()
      expect(commits).toEqual([{ undoKind: 'typst-master:letterhead:guides', coalesce: false }])
      expect(guides().at(-1)?.category).toBe('columns')
   })

   it('refuses a guide dragged out of a ruler while Uncategorized is locked, though another category is open', () => {
      mount({ ...categorized(), uncategorizedGuides: { locked: true } })
      act(() => guideDrag().beginFromRuler('top', press(300, 50)))
      windowPointer('pointermove', 300, yOf(100))
      windowPointer('pointerup', 300, yOf(100))
      expect(commits).toEqual([])
      expect(refusals).toHaveLength(1)
   })
})

function key(name: string, shiftKey = false): ReactKeyboardEvent<HTMLElement> {
   return { key: name, shiftKey, ctrlKey: false, metaKey: false, altKey: false, target: document.body, preventDefault: () => {} } as unknown as ReactKeyboardEvent<HTMLElement>
}

function runKey(name: string, shiftKey = false): boolean {
   let taken = false
   act(() => { taken = scene.keys?.handleKey(key(name, shiftKey)) ?? false })
   return taken
}

function selectTerms(): void {
   act(() => guideDrag().beginFromGuide({ masterId: 'letterhead', guideId: 'terms' }, 'horizontal', press(300, yOf(162))))
   windowPointer('pointerup', 300, yOf(162))
}

describe('the keys of a selected guide', () => {
   it('nudge it one ruler tick, ten with Shift, coalesced into one step per guide', () => {
      mount()
      selectTerms()
      expect(runKey('ArrowDown')).toBe(true)
      expect(runKey('ArrowDown')).toBe(true)
      expect(positionOf('terms')).toBe(166)
      expect(runKey('ArrowUp', true)).toBe(true)
      expect(positionOf('terms')).toBe(146)
      expect(commits).toEqual([
         { undoKind: 'typst-guide:letterhead:terms', coalesce: undefined },
         { undoKind: 'typst-guide:letterhead:terms', coalesce: undefined },
         { undoKind: 'typst-guide:letterhead:terms', coalesce: undefined },
      ])
      expect(runKey('ArrowLeft')).toBe(false)
   })

   it('remove it with Delete or Backspace, one step', () => {
      mount()
      selectTerms()
      expect(runKey('Backspace')).toBe(true)
      expect(positionOf('terms')).toBeUndefined()
      expect(commits).toEqual([{ undoKind: 'typst-master:letterhead:guides', coalesce: false }])
   })

   it('let it go on Escape', () => {
      mount()
      selectTerms()
      expect(runKey('Escape')).toBe(true)
      expect(scene.selectedGuide).toBeNull()
   })

   it('refuse on locked guides, by the guide', () => {
      mount(lockedLetterhead())
      selectTerms()
      expect(runKey('Delete')).toBe(true)
      expect(runKey('ArrowDown')).toBe(true)
      expect(commits).toEqual([])
      expect(refusals).toHaveLength(2)
      expect(refusals[0].point.y).toBeCloseTo(162 * PT_PER_MM, 6)
   })

   it('leave every key alone with no guide selected', () => {
      mount()
      expect(runKey('Delete')).toBe(false)
      expect(runKey('ArrowDown')).toBe(false)
   })
})
