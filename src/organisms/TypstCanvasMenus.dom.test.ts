// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, createRef, useEffect, useState, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { RuleBuilderContext, type RuleBuilder } from '../contexts/ruleBuilder'
import { useTypstCanvasMenu } from '../hooks/useTypstCanvasMenu'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { useTypstGuideDrag } from '../hooks/useTypstGuideDrag'
import { useTypstTableLinesMode } from '../hooks/useTypstTableLinesMode'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { guideMillimetres, guidesOf } from '../lib/typst/model/guideOperations'
import { buildPressFixture } from '../lib/typst/model/fixtures'
import { findNode } from '../lib/typst/model/nodeIndex'
import { pageGuideLayer } from '../lib/typst/guideView'
import { nodesHiddenInActiveSample } from '../lib/typst/press/hiddenNodes'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { rulerBodiesOf } from '../lib/typst/rulerLayout'
import { tickPlan } from '../lib/typst/rulerScale'
import { catalogDropAt } from './TypstBlocksPanel/useCatalogCardDrag'
import { DocumentMenu } from '../molecules/DocumentMenu'
import { TypstCanvasPage } from '../molecules/TypstCanvasPage'
import { TypstDataMarks } from '../molecules/TypstDataMarks'
import { TypstRuleChrome } from '../molecules/TypstRuleChrome'
import { TypstCanvasMenus } from './TypstCanvasMenus'
import { TypstRuledArea, TypstRulers } from './TypstRulers'
import { translations } from '../lib/i18n'
import type { TypstShellMenus } from '../contexts/typstShell'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { BlockNode, FlowNode, OperationResult, PageMaster, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The right-click on the Typst page, over a stand-in canvas wired as TypstCanvasEditor wires it (its compile needs the
// desktop): real pages, guide strips, data underlines, hidden hairlines and rulers, the menus of TypstCanvasMenus.
// The menu belongs to what a left click there selects (a placed item before what it holds) and the right-click selects
// it; the guide, the rulers and the Custom lines keep their own menus; empty page space opens the page's menu, whose
// Insert here and Add a guide here are one undo step each.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const t = translations.en

// One A4-ish page 600 pt wide drawn 600 px wide, so a page point is a pixel, its left edge 100 px in.
const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }
const PAGE_LEFT = 100

const REGIONS: ClickRegion[] = [
   { id: 'title', page: 0, x: 60, y: 60, width: 480, height: 30 },
   { id: 'bill-to', page: 0, x: 60, y: 100, width: 480, height: 20 },
   { id: 'items-table', page: 0, x: 60, y: 130, width: 480, height: 80 },
   { id: 'sticker', page: 0, x: 380, y: 230, width: 120, height: 60 },
   { id: 'stickerText', page: 0, x: 385, y: 235, width: 110, height: 20 },
]

const idleLoads: PageLoadScheduler = { attach: () => {}, detach: () => {}, watch: () => () => {}, loadNow: () => {}, loadAtIdle: () => () => {} }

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

const sticker: PlacedNode = {
   kind: 'placed', id: 'sticker', label: 'New in 2026', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 40 },
   body: [{ kind: 'block', id: 'stickerText', type: 'p', richText: [{ text: 'Hall 3' }] }],
}

/** The invoice of the press fixture with a placed item, Custom lines on its table, a vertical guide, and the short
 *  sample active, which hides the Paid callout. */
function invoice(options: { guidesLocked?: boolean } = {}): TypstDocument {
   const press = buildPressFixture()
   const flow: FlowNode[] = press.flow.map(node => (node.id === 'items-table' ? { ...(node as BlockNode), lines: 'custom' } : node))
   flow.splice(3, 0, sticker)
   const master: PageMaster = {
      ...press.masters[0],
      guides: [{ id: 'g1', axis: 'vertical', at: { unit: 'mm', value: 120 } }],
      ...(options.guidesLocked === true ? { guidesLocked: true } : {}),
   }
   return { ...press, flow, masters: [master], press: { ...press.press!, activeSample: 'short' } }
}

// #############
// # THE STAGE #
// #############

let container: HTMLDivElement
let root: Root
// Made once per test, outside the harness's render, as the rulers' own test does.
let scrollRef: RefObject<HTMLDivElement | null>
let areaRef: RefObject<HTMLDivElement | null>

interface Stage {
   current: TypstDocument
   history: TypstDocument[]
   commits: string[]
   show:    (document: TypstDocument) => void
   editing: TypstEditing | null
}
const stage: Stage = { current: invoice(), history: [], commits: [], show: () => {}, editing: null }

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0 && result.document === stage.current) return []
   stage.history.push(stage.current)
   stage.commits.push(undoKind)
   stage.current = result.document
   show(result.document)
   return result.touched.length === 0 ? ['view'] : result.touched
}

const menus: TypstShellMenus = {
   documentMenu: {
      onOpenFormat: () => {}, onEditPageTemplate: () => {}, onOpenExport: () => {}, onManualSave: () => {}, onSaveAs: () => {},
      documentLanguage: 'en', onDocumentLanguageChange: () => {},
   },
   pageView: {
      zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: true, onToggleRulers: () => {}, showGuides: true, onToggleGuides: () => {},
   },
   highlightDataFields: { isOn: true, onToggle: () => {} },
}

/** The page as TypstCanvasEditor draws it, with its right-click, its guide strips, its overlay and the rulers. */
function Canvas() {
   const editing = useTypstEditing()
   const guideDrag = useTypstGuideDrag({ scrollRef, regions: REGIONS, snapping: true, onRefused: () => {} })
   const lines = useTypstTableLinesMode({ canvasRef: scrollRef, drawnDocument: editing.document, regions: REGIONS, atomBoxes: [], itemCount: () => 0 })
   const isLinesMode = lines.tableId !== null
   const canvasMenu = useTypstCanvasMenu({
      scrollRef,
      isEnabled:    true,
      isBusy:       false,
      onEmptyClick: () => { if (isLinesMode) lines.clearRange(); else editing.select(null) },
   })
   useEffect(() => { stage.editing = editing })
   const master = editing.document.masters[0]
   const layer = pageGuideLayer({ master, page: PAGE, isShown: true, drag: null, selectedGuide: editing.selectedGuide, flashGuide: null, litIds: new Set() })
   const regions = editing.templateMode === null ? REGIONS : []
   const page = createElement(TypstCanvasPage, {
      pageIndex:        0,
      masterId:         master.id,
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions,
      breakMarkers:     [],
      selectedId:       editing.selectedId,
      onSelect:         regionId => canvasMenu.selectFromPage(regionId, 0),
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
      guides:           {
         layer,
         isFull:        false,
         onPress:       () => {},
         onDoubleClick: () => {},
         onContextMenu: (line, event) => canvasMenu.openGuideMenu({ masterId: master.id, guideId: line.id }, event),
      },
      // The Custom lines surface over the table takes its own right-click, as TypstTableLinesChrome's does.
      linesChrome:      () => (isLinesMode
         ? createElement('div', { 'data-lines-surface': '', style: { position: 'absolute', left: 60, top: 130, width: 480, height: 80 }, onContextMenu: event => lines.onContextMenu(0, event) })
         : null),
      overlay:          scale => [
         createElement(TypstRuleChrome, { key: 'rules', page: 0, scale, clickMap: REGIONS, atomBoxes: [], rangeBoxes: [], selectedId: editing.selectedId, hoveredId: null }),
         createElement(TypstDataMarks, {
            key:          'marks',
            marks:        [{ nodeId: 'bill-to', path: 'client.name', x: 120, y: 100, width: 80, height: 18 }],
            titleOf:      () => '',
            bracket:      null,
            bracketLabel: '',
            scale,
            selectedId:   editing.selectedId,
            onSelect:     nodeId => canvasMenu.selectFromPage(nodeId),
         }),
      ],
   })
   const column = createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onContextMenu: canvasMenu.handleContextMenu }, page)
   return createElement('div', null,
      createElement(TypstRuledArea, {
         areaRef,
         showsRulers: true,
         rulers:      createElement(TypstRulers, {
            areaRef, scrollRef, bodies: rulerBodiesOf([PAGE], [master]), selection: { boxes: [], topPage: null }, zoomPercent: 100, onHide: () => {},
            guides: [layer], showGuides: true, onToggleGuides: () => {}, onGuidePress: () => {},
         }),
         children:    column,
      }),
      createElement(TypstCanvasMenus, { canvasMenu, zoomPercent: 100, onAddGuide: guideDrag.addAt }),
   )
}

function Harness() {
   const [document, setDocument] = useState(stage.current)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      applyView: () => {},
      highlightDataFields: true,
      zoom: FIT_WIDTH,
      setZoom: () => {},
      showRulers: true,
      setShowRulers: () => {},
      showGuides: true,
      setShowGuides: () => {},
   }
   useEffect(() => { stage.show = setDocument }, [])
   const ruleBuilder = { request: null, visibilityPicker: null, focusedCell: null, openRule: () => {}, openVisibilityPicker: () => {} } as unknown as RuleBuilder
   return createElement(RuleBuilderContext.Provider, { value: ruleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(Canvas) }) }) })
}

function render(document: TypstDocument): void {
   stage.current = document
   stage.history = []
   stage.commits = []
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, menus, children: createElement(Harness) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

// #############
// # THE PAGE  #
// #############

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function pixels(value: string): number {
   const parsed = Number.parseFloat(value)
   return Number.isFinite(parsed) ? parsed : 0
}

/** Boxes on screen: the canvas, the page 100 px in, and everything placed on the page by its style. */
function layoutRect(element: HTMLElement): DOMRect {
   if (element.hasAttribute('data-typst-canvas')) return rect(0, 0, 2000, 2000)
   if (element.hasAttribute('data-page-index')) return rect(PAGE_LEFT, 0, PAGE.widthPt, PAGE.heightPt)
   if (element.parentElement?.hasAttribute('data-page-index') === true && element.style.position !== 'relative') {
      return rect(PAGE_LEFT + pixels(element.style.left), pixels(element.style.top), pixels(element.style.width), pixels(element.style.height))
   }
   return rect(0, 0, 0, 0)
}

function find(selector: string): HTMLElement {
   const element = document.body.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

function rightClick(element: Element, x = 0, y = 0): void {
   act(() => { element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })) })
}

function menuLevel(level = 0): HTMLElement | null {
   return document.body.querySelector<HTMLElement>(`[data-context-menu][data-menu-level="${level}"]`)
}

function menuLines(level = 0): string[] {
   const box = menuLevel(level)
   if (box === null) return []
   return Array.from(box.children).map(child => {
      if (child.hasAttribute('data-menu-title')) return `title ${child.textContent}`
      if (child.hasAttribute('data-menu-row')) return child.textContent ?? ''
      if (child.classList.contains('h-px')) return '---'
      return `# ${child.textContent}`
   })
}

function row(id: string): HTMLElement {
   return find(`[data-menu-row-id="${id}"]`)
}

function choose(id: string): void {
   act(() => row(id).click())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return layoutRect(this) })
   localStorage.clear()
   scrollRef = createRef<HTMLDivElement>()
   areaRef = createRef<HTMLDivElement>()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   vi.restoreAllMocks()
})

// #########
// # TESTS #
// #########

describe('a right-click on a node of the page', () => {
   it('selects the node and opens its menu, as a left click there selects', () => {
      render(invoice())
      rightClick(find('[data-region-id="bill-to"]'), 200, 110)
      expect(editing().selectedId).toBe('bill-to')
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(menuLines()).toContain('Show in Structure')
      expect(stage.commits).toEqual([])
   })

   it('opens a placed item\'s menu first, and what it holds on the second right-click', () => {
      render(invoice())
      rightClick(find('[data-region-id="stickerText"]'), 400, 240)
      expect(editing().selectedId).toBe('sticker')
      expect(menuLines()[0]).toBe('title Placed item')
      rightClick(find('[data-region-id="stickerText"]'), 400, 240)
      expect(editing().selectedId).toBe('stickerText')
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(menuLines()).toContain('Select')
   })

   it('opens the node\'s menu from its data underline, which lies over its region', () => {
      render(invoice())
      rightClick(find('[data-mark-node-id="bill-to"]'), 150, 105)
      expect(editing().selectedId).toBe('bill-to')
      expect(menuLines()[0]).toBe('title Paragraph')
   })

   it('opens a hidden node\'s menu from its hairline', () => {
      const document = invoice()
      expect(nodesHiddenInActiveSample(document).has('paid')).toBe(true)
      render(document)
      rightClick(find('[data-hidden-node-id="paid"]'), 150, 300)
      expect(editing().selectedId).toBe('paid')
      expect(menuLines()[0]).toBe('title Callout')
   })
})

describe('the menus that keep winning', () => {
   it('a guide strip opens the guide\'s menu, never the node\'s or the page\'s', () => {
      render(invoice())
      rightClick(find('[data-guide-strip="g1"]'), PAGE_LEFT + 120 * PT_PER_MM, 400)
      expect(menuLines()[0]).toMatch(/^title Vertical guide/)
      expect(editing().selectedGuide).toEqual({ masterId: 'master', guideId: 'g1' })
      expect(editing().selectedId).toBeNull()
   })

   it('a ruler opens the ruler menu', () => {
      render(invoice())
      rightClick(find('[data-ruler-corner]'), 5, 5)
      expect(menuLines()[0]).toBe('title Ruler options')
      expect(menuLines()).not.toContain('Show in Structure')
   })

   it('the Custom lines surface keeps its own right-click: no node menu, the table kept', () => {
      render(invoice())
      act(() => {
         editing().select('items-table')
         editing().enterLines('items-table')
      })
      rightClick(find('[data-lines-surface]'), 200, 150)
      expect(menuLines()).not.toContain('Show in Structure')
      expect(editing().selectedId).toBe('items-table')
   })
})

describe('empty page space', () => {
   it('opens the page\'s menu in content mode, clearing the selection as a click there does', () => {
      render(invoice())
      act(() => editing().select('title'))
      rightClick(find('[data-page-index="0"]'), 300, 700)
      expect(editing().selectedId).toBeNull()
      expect(menuLines().slice(0, 2)).toEqual(['title Page 1', 'Insert here'])
      expect(menuLines()).toContain('Highlight data fields')
      expect(menuLines()).toContain('Export...')
   })

   it('names the page template in template mode, with Done and no Document menu', () => {
      render(invoice())
      act(() => editing().enterTemplate('master'))
      rightClick(find('[data-page-index="0"]'), 300, 400)
      expect(menuLines()[0]).toBe('title Page template: Main')
      expect(menuLines()).toContain('DoneEsc')
      expect(menuLines()).not.toContain('Export...')
   })

   it('inserts here at the nearest gap, as a card dropped there lands, in one step, selected', () => {
      render(invoice())
      rightClick(find('[data-page-index="0"]'), 300, 700)
      const expected = catalogDropAt(stage.current, null, 'table', 300, 700, false)
      if (expected?.kind !== 'flow') throw new Error('a flow gap')
      choose('insertHere')
      choose('insert:table')
      expect(stage.commits).toHaveLength(1)
      const inserted = stage.current.flow[expected.gap.index]
      expect(inserted).toMatchObject({ kind: 'block', type: 'table' })
      expect(editing().selectedId).toBe(inserted.id)
      expect(menuLevel()).toBeNull()
   })

   it('adds a vertical guide at the pointer, on the ruler\'s tick, in one step', () => {
      render(invoice())
      rightClick(find('[data-page-index="0"]'), PAGE_LEFT + 150, 700)
      choose('guide:vertical')
      expect(stage.commits).toHaveLength(1)
      const added = guidesOf(stage.current.masters[0]).find(guide => guide.id !== 'g1')
      expect(added?.axis).toBe('vertical')
      const mm = guideMillimetres(added!.at)
      const step = tickPlan('mm', PT_PER_MM).minorMm
      expect(Math.abs(mm * PT_PER_MM - 150)).toBeLessThanOrEqual(step * PT_PER_MM)
      expect(Math.abs(mm / step - Math.round(mm / step))).toBeLessThan(1e-6)
   })

   it('refuses Add a guide here while the template\'s guides are locked', () => {
      render(invoice({ guidesLocked: true }))
      rightClick(find('[data-page-index="0"]'), PAGE_LEFT + 150, 700)
      expect(row('guide:horizontal').getAttribute('aria-disabled')).toBe('true')
      choose('guide:horizontal')
      expect(stage.commits).toEqual([])
   })
})

describe('around the pages', () => {
   it('opens Page view and the Document menu only', () => {
      render(invoice())
      rightClick(find('[data-typst-canvas]'), 1500, 1500)
      const lines = menuLines()
      expect(lines[0]).toBe('# Page view')
      expect(lines).not.toContain('Insert here')
      expect(lines.some(line => line.startsWith('Add a'))).toBe(false)
      expect(lines).toContain('Export...')
   })
})

describe('the Document menu on the page background', () => {
   it('lists the header\'s Document menu entries, built from the same object', () => {
      render(invoice())
      rightClick(find('[data-page-index="0"]'), 300, 700)
      const page = menuLines()
      const header = document.createElement('div')
      document.body.appendChild(header)
      const headerRoot = createRoot(header)
      act(() => headerRoot.render(createElement(DocumentMenu, { t, docTheme: 'light', docAccent: '#2dcea8', ...menus.documentMenu })))
      act(() => header.querySelector<HTMLButtonElement>('button')?.click())
      const headerRows = Array.from(header.querySelectorAll('[data-menu-row]')).map(element => element.textContent ?? '')
      expect(headerRows.length).toBeGreaterThan(0)
      const pageRows = page.filter(line => line !== '---' && !line.startsWith('# '))
      expect(pageRows.slice(pageRows.length - headerRows.length)).toEqual(headerRows)
      // The language row, a segmented choice, in both.
      expect(page.some(line => line.includes('Document language'))).toBe(true)
      expect(header.textContent).toContain('Document language')
      act(() => headerRoot.unmount())
   })
})

describe('an action from the canvas menu', () => {
   it('acts on the node it was opened for: Duplicate is one step selecting the copy', () => {
      render(invoice())
      rightClick(find('[data-region-id="bill-to"]'), 200, 110)
      choose('duplicate')
      expect(stage.commits).toHaveLength(1)
      const copyId = editing().selectedId ?? ''
      expect(copyId).not.toBe('bill-to')
      expect(findNode(stage.current, copyId)?.index).toBe((findNode(stage.current, 'bill-to')?.index ?? 0) + 1)
   })

   it('holds the insertion line along the block bottom edge after Insert below, until the page shows the new block', () => {
      render(invoice())
      rightClick(find('[data-region-id="bill-to"]'), 200, 110)
      choose('insertBelow')
      choose('insert:paragraph')
      expect(stage.commits).toHaveLength(1)
      const pending = editing().pendingInsert
      expect(pending?.nodeId).toBe(editing().selectedId)
      expect(pending?.page).toBe(0)
      expect(pending?.shape).toEqual({ kind: 'line', line: { x: 60, y: 120, width: 480 } })
   })
})
