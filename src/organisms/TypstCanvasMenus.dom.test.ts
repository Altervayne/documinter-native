// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, createRef, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { RuleBuilderContext, type RuleBuilder } from '../contexts/ruleBuilder'
import { useTypstCanvasKeys } from '../hooks/useTypstCanvasKeys'
import { useTypstCanvasMenu } from '../hooks/useTypstCanvasMenu'
import { useTypstDeleteKey } from '../hooks/useTypstDeleteKey'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { useTypstGuideDrag } from '../hooks/useTypstGuideDrag'
import { useTypstTableLinesMode } from '../hooks/useTypstTableLinesMode'
import { useTypstTextKeys } from '../hooks/useTypstTextKeys'
import { useTypstTemplateCanvas } from '../hooks/useTypstTemplateCanvas'
import { candidatesAtClient } from '../lib/typst/candidatesAtClient'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { guideMillimetres, guidesOf, masterPaperMm } from '../lib/typst/model/guideOperations'
import { buildPressFixture } from '../lib/typst/model/fixtures'
import { findNode } from '../lib/typst/model/nodeIndex'
import { setColumnAlign } from '../lib/typst/model/bindingOperations'
import { updateLeaf } from '../lib/typst/model/operations'
import { insertTableColumn, insertTableRow, removeTableRow } from '../lib/typst/model/tableShape'
import { pageGuideLayer } from '../lib/typst/guideView'
import { nodesHiddenInActiveSample } from '../lib/typst/press/hiddenNodes'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { rulerBodiesOf } from '../lib/typst/rulerLayout'
import { tickPlan } from '../lib/typst/rulerScale'
import { catalogDropAt } from './TypstBlocksPanel/useCatalogCardDrag'
import { DocumentMenu } from '../molecules/DocumentMenu'
import { TypstMenuTargetMarks } from '../molecules/TypstMenuTargetMarks'
import { FramedCanvasPage } from '../molecules/FramedCanvasPage'
import { TypstDataMarks } from '../molecules/TypstDataMarks'
import { TypstRuleChrome } from '../molecules/TypstRuleChrome'
import { TypstCanvasMenus } from './TypstCanvasMenus'
import { TypstRuledArea, TypstRulers } from './TypstRulers'
import { translations } from '../lib/i18n'
import { clipboardTransport } from '../lib/typst/clipboard/clipboardTransport'
import { installFakeClipboard, removeFakeClipboard } from '../lib/typst/clipboard/fakeClipboard'
import { buildNodesPayload } from '../lib/typst/clipboard/payload'
import { writeNodes } from '../lib/typst/clipboard/transfer'
import type { TypstShellMenus } from '../contexts/typstShell'
import type { AtomBox } from '../lib/typst/atomBoxes'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { BlockNode, FlowNode, OperationResult, PageMaster, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The right-click on the Typst page, over a stand-in canvas wired as TypstCanvasEditor wires it (its compile needs the
// desktop): real pages, guide strips, data underlines, hidden hairlines and rulers, the menus of TypstCanvasMenus.
// The menu belongs to what a left click there selects (a placed item before what it holds) and the right-click selects
// it; the guide, the rulers and the Custom lines keep their own menus; empty page space opens the page's menu, whose
// Insert here and Add a guide here are one undo step each. Inside the node, the table row and cell and the printed
// field under the pointer come from the last good compile's boxes, offered only while that compile drew the node as
// it is now. The keys are wired as the editor wires them: the typing keys first, Shift+F10 and the Menu key, Enter, Ctrl+D,
// Alt+Up / Alt+Down, Delete, and the template mode's Escape.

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

// What the last good compile boxed: the table with its probed column and row edges (a header band, the items row
// printed for two items, the Total row), and the values printed in it and in the bill-to paragraph.
const COLUMN_EDGES = [60, 100, 400, 540]
const DRAWN_REGIONS: ClickRegion[] = REGIONS.map(region => (region.id === 'items-table' ? { ...region, columnLines: COLUMN_EDGES, rowLines: [130, 150, 170, 190, 210] } : region))

function atom(nodeId: string, field: AtomBox['field'], offset: number, x: number, y: number, width: number): AtomBox {
   return { nodeId, field, offset, page: 0, x, y, width, height: 12 }
}

const ATOM_BOXES: AtomBox[] = [
   atom('items-table', { kind: 'cell', row: 0, column: 1, header: false }, 0, 110, 154, 100),
   atom('items-table', { kind: 'cell', row: 0, column: 1, header: false }, 0, 110, 174, 100),
   atom('items-table', { kind: 'cell', row: 1, column: 2, header: false }, 0, 450, 194, 60),
   atom('bill-to', { kind: 'body' }, 9, 120, 102, 80),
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
   }
   return {
      ...press, flow, masters: [master], press: { ...press.press!, activeSample: 'short' },
      ...(options.guidesLocked === true ? { uncategorizedGuides: { locked: true } } : {}),
   }
}

/** The invoice with three shapes on its template's items list, back to front. */
function withShapes(): TypstDocument {
   const document = invoice()
   const shape = (id: string): PlacedNode => ({
      kind: 'placed', id, align: 'top-left', dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 }, width: { unit: 'mm', value: 30 },
      height: { unit: 'mm', value: 20 }, layer: 'background', frame: { fill: '#e8eef6' }, shape: { kind: 'rectangle' }, body: [],
   })
   return { ...document, masters: [{ ...document.masters[0], items: [shape('shape-a'), shape('shape-b'), shape('shape-c')] }] }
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
   /** The document the shown page was compiled from; null: the current one. */
   drawn:   TypstDocument | null
   /** The page on screen: its top (scrolled) and how many pixels a point takes (zoom). */
   view:    { top: number; scale: number }
}
const stage: Stage = { current: invoice(), history: [], commits: [], show: () => {}, editing: null, drawn: null, view: { top: 0, scale: 1 } }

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
      onEditPageTemplate: () => {}, onOpenExport: () => {}, onManualSave: () => {}, onSaveAs: () => {},
      documentLanguage: 'en', onDocumentLanguageChange: () => {},
   },
   pageView: {
      zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: true, onToggleRulers: () => {}, showGuides: true, onToggleGuides: () => {},
      guideCategories: [], onToggleGuideCategory: () => {}, onNewGuide: () => {},
   },
   highlightDataFields: { isOn: true, onToggle: () => {} },
}

/** The page as TypstCanvasEditor draws it, with its right-click, its guide strips, its overlay and the rulers. */
function Canvas() {
   const editing = useTypstEditing()
   const guideDrag = useTypstGuideDrag({ scrollRef, regions: REGIONS, snapping: true, onRefused: () => {} })
   const lines = useTypstTableLinesMode({ canvasRef: scrollRef, drawnDocument: editing.document, regions: REGIONS, atomBoxes: [], itemCount: () => 0 })
   const isLinesMode = lines.tableId !== null
   const regions = editing.templateMode === null ? REGIONS : []
   const canvasMenu = useTypstCanvasMenu({
      scrollRef,
      isEnabled:    true,
      isBusy:       false,
      onEmptyClick: () => { if (isLinesMode) lines.clearRange(); else editing.select(null) },
      drawn:        { document: stage.drawn ?? editing.document, clickMap: DRAWN_REGIONS, atomBoxes: ATOM_BOXES },
      itemCount:    () => 2,
      candidatesOf: (target, clientX, clientY) => candidatesAtClient(target, clientX, clientY, {
         document:      editing.document,
         drawnDocument: stage.drawn ?? editing.document,
         mode:          editing.templateMode === null ? 'content' : 'template',
         selectedId:    editing.selectedId,
         showGuides:    true,
         regions,
      }),
   })
   useEffect(() => { stage.editing = editing })
   const master = editing.document.masters[0]
   useTypstTemplateCanvas({ canvasRef: scrollRef, drawnDocument: editing.document, pages: [PAGE], regions: REGIONS, pageMasters: [master] })
   const canvasKeys = useTypstCanvasKeys({ scrollRef, canvasMenu, isBusy: isLinesMode })
   const handleDeleteKey = useTypstDeleteKey(editing.select)
   const textKeys = useTypstTextKeys({ scrollRef })
   const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
      if (isLinesMode) {
         canvasKeys(event)
         return
      }
      if (textKeys(event)) return
      if (!canvasKeys(event)) handleDeleteKey(event)
   }
   const layer = pageGuideLayer({ document: editing.document, master, page: PAGE, isShown: true, drag: null, selectedGuide: editing.selectedGuide, flashGuide: null, litIds: new Set(), preview: null })
   const page = createElement(FramedCanvasPage, {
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
         createElement(TypstMenuTargetMarks, { key: 'targets', marks: canvasMenu.subTargetMarksOn(0), scale }),
      ],
   })
   const column = createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onContextMenu: canvasMenu.handleContextMenu, onKeyDown: handleKeyDown }, page)
   return createElement('div', null,
      createElement(TypstRuledArea, {
         areaRef,
         showsRulers: true,
         rulers:      createElement(TypstRulers, {
            areaRef, scrollRef, bodies: rulerBodiesOf([PAGE], [master]), pages: [PAGE], selection: { boxes: [], topPage: null }, zoomPercent: 100, onHide: () => {},
            guides: [layer], showGuides: true, onToggleGuides: () => {}, onGuidePress: () => {}, onNewGuide: () => {},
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
   stage.drawn = null
   stage.view = { top: 0, scale: 1 }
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
   if (element.hasAttribute('data-page-index')) return rect(PAGE_LEFT, stage.view.top, PAGE.widthPt * stage.view.scale, PAGE.heightPt * stage.view.scale)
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

async function settleClipboard(): Promise<void> {
   await act(async () => {
      for (let turn = 0; turn < 6; turn++) await new Promise(resolve => setTimeout(resolve, 2))
   })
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
      rightClick(find('[data-region-id="stickerText"]'), PAGE_LEFT + 400, 240)
      expect(editing().selectedId).toBe('sticker')
      expect(menuLines()[0]).toBe('title Placed item')
      rightClick(find('[data-region-id="stickerText"]'), PAGE_LEFT + 400, 240)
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

describe('Select at the pointer', () => {
   it('is left out of the menu when only one thing lies under the pointer', () => {
      render(invoice())
      rightClick(find('[data-region-id="bill-to"]'), PAGE_LEFT + 100, 110)
      expect(menuLines().slice(0, 3)).toEqual(['title Paragraph', 'CutCtrl+X', 'CopyCtrl+C'])
   })

   it('comes right under the title and lists the item a second click selects and the placed item holding it', () => {
      render(invoice())
      rightClick(find('[data-region-id="stickerText"]'), PAGE_LEFT + 400, 240)
      rightClick(find('[data-region-id="stickerText"]'), PAGE_LEFT + 400, 240)
      expect(menuLines().slice(0, 3)).toEqual(['title Paragraph', 'Select', '---'])
      choose('select')
      expect(menuLines(1)).toEqual(['# In front of text', 'Hall 3', 'Placed item: New in 2026Moves with text'])
   })

   it('adds the guide the pointer is on and selects it from its row, previewing no item for it', () => {
      render(invoice())
      rightClick(find('[data-region-id="title"]'), PAGE_LEFT + 340, 70)
      choose('select')
      const lines = menuLines(1)
      expect(lines[lines.length - 2]).toBe('# Guides')
      expect(lines[lines.length - 1]).toBe('Vertical guide, 120 mm')
      choose('select:guide:g1')
      expect(editing().selectedGuide).toEqual({ masterId: 'master', guideId: 'g1' })
      expect(menuLevel()).toBeNull()
      expect(stage.commits).toEqual([])
   })

   it('selects an item of the list on its page, as the menu\'s node is not the one picked', () => {
      render(invoice())
      rightClick(find('[data-region-id="stickerText"]'), PAGE_LEFT + 400, 240)
      rightClick(find('[data-region-id="stickerText"]'), PAGE_LEFT + 400, 240)
      choose('select')
      choose('select:sticker')
      expect(editing().selectedId).toBe('sticker')
      expect(editing().selectedPage).toBe(0)
   })

   it('lists what holds the node, innermost first, when opened with no point', () => {
      render(invoice())
      act(() => editing().select('stickerText'))
      keyDown(canvas(), SHIFT_F10)
      expect(menuLines().slice(0, 3)).toEqual(['title Paragraph', 'Select', '---'])
      choose('select')
      expect(menuLines(1)).toEqual(['Placed item: New in 2026'])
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

   it('offers Paste right after Insert here, disabled with "Nothing to paste" while the clipboard holds no blocks', async () => {
      installFakeClipboard()
      render(invoice())
      rightClick(find('[data-page-index="0"]'), 300, 700)
      expect(menuLines().slice(0, 3)).toEqual(['title Page 1', 'Insert here', 'PasteCtrl+V'])
      await settleClipboard()
      expect(row('paste').getAttribute('aria-disabled')).toBe('true')
      expect(row('paste').textContent).toContain('Nothing to paste')
      removeFakeClipboard()
   })

   it('pastes where a card of the copied kind would land, in one step, selected', async () => {
      installFakeClipboard()
      render(invoice())
      const payload = buildNodesPayload(stage.current, 'bill-to')
      if (payload === null) throw new Error('a payload')
      await writeNodes(clipboardTransport, payload)
      rightClick(find('[data-page-index="0"]'), 300, 700)
      const expected = catalogDropAt(stage.current, null, 'paragraph', 300, 700, false)
      if (expected?.kind !== 'flow') throw new Error('a flow gap')
      const before = stage.current.flow.map(node => node.id)
      await settleClipboard()
      expect(row('paste').getAttribute('aria-disabled')).toBeNull()
      choose('paste')
      await settleClipboard()
      expect(stage.commits).toHaveLength(1)
      const after = stage.current.flow.map(node => node.id)
      expect(after).toHaveLength(before.length + 1)
      const pasted = after.filter(id => !before.includes(id))
      expect(after.indexOf(pasted[0])).toBe(expected.gap.index)
      expect(editing().selectedId).toBe(pasted[0])
      removeFakeClipboard()
   })

   it('offers Paste in template mode too', () => {
      render(invoice())
      act(() => editing().enterTemplate('master'))
      rightClick(find('[data-page-index="0"]'), 300, 400)
      expect(menuLines().slice(0, 3)).toEqual(['title Page template: Main', 'Insert here', 'PasteCtrl+V'])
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
      const mm = guideMillimetres(added!, masterPaperMm(stage.current.masters[0]))
      const step = tickPlan('mm', PT_PER_MM).minorMm
      expect(Math.abs(mm * PT_PER_MM - 150)).toBeLessThanOrEqual(step * PT_PER_MM)
      expect(Math.abs(mm / step - Math.round(mm / step))).toBeLessThan(1e-6)
   })

   it('refuses Add a guide here while the guides are locked', () => {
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

// ###############
// # SUB-TARGETS #
// ###############

describe('what the pointer is on inside the node', () => {
   const table = (): HTMLElement => find('[data-region-id="items-table"]')

   it('names the body row under the pointer and offers its row and column edits', () => {
      render(invoice())
      rightClick(table(), PAGE_LEFT + 250, 200)
      expect(editing().selectedId).toBe('items-table')
      const lines = menuLines()
      expect(lines[0]).toBe('title Table, row 2')
      expect(lines.slice(lines.indexOf('# Rows and columns'), lines.indexOf('# Rows and columns') + 6))
         .toEqual(['# Rows and columns', 'Insert row above', 'Insert row below', 'Delete this row', 'Column 2', 'Edit lines'])
      expect(lines).toContain('# Row 2')
      expect(find('[data-menu-target-mark="row"]').style.top).toBe('190px')
      expect(find('[data-menu-target-mark="cell"]').style.left).toBe('100px')
   })

   it('inserts a row above the pointer\'s row in one step, where the gutter\'s Insert row above lands', () => {
      render(invoice())
      const before = stage.current
      rightClick(table(), PAGE_LEFT + 250, 200)
      choose('insertRowAbove')
      expect(stage.commits).toHaveLength(1)
      expect(stage.current).toEqual(insertTableRow(before, 'items-table', 1).document)
      expect(menuLevel()).toBeNull()
      expect(document.body.querySelector('[data-menu-target-mark]')).toBeNull()
   })

   it('inserts a row below the pointer\'s row in one step', () => {
      render(invoice())
      const before = stage.current
      rightClick(table(), PAGE_LEFT + 250, 160)
      expect(menuLines()[0]).toBe('title Table, row 1')
      choose('insertRowBelow')
      expect(stage.commits).toHaveLength(1)
      expect(stage.current).toEqual(insertTableRow(before, 'items-table', 1).document)
   })

   it('deletes the pointer\'s row in one step', () => {
      render(invoice())
      const before = stage.current
      rightClick(table(), PAGE_LEFT + 250, 200)
      choose('deleteRow')
      expect(stage.commits).toHaveLength(1)
      expect(stage.current).toEqual(removeTableRow(before, 'items-table', 1).document)
   })

   it('inserts a column right of the pointer\'s column in one step', () => {
      render(invoice())
      const before = stage.current
      rightClick(table(), PAGE_LEFT + 250, 200)
      choose('column')
      choose('insertColumnRight')
      expect(stage.commits).toHaveLength(1)
      expect(stage.current).toEqual(insertTableColumn(before, 'items-table', 2, [{ text: t.newColumn }]).document)
   })

   it('sets the pointer\'s column alignment from its submenu in one step, the menu staying open', () => {
      render(invoice())
      const before = stage.current
      rightClick(table(), PAGE_LEFT + 450, 200)
      expect(menuLines()).toContain('Column 3')
      choose('column')
      act(() => menuLevel(1)!.querySelector<HTMLElement>('[title="Align center"]')!.click())
      expect(stage.commits).toHaveLength(1)
      expect(stage.current).toEqual(setColumnAlign(before, 'items-table', 2, 'center').document)
      expect(menuLevel()).not.toBeNull()
   })

   it('names the header row, with what only a body row takes refused', () => {
      render(invoice())
      rightClick(table(), PAGE_LEFT + 250, 140)
      const lines = menuLines()
      expect(lines[0]).toBe('title Table, header row')
      expect(lines).toContain('Delete this rowNot on the header row')
      expect(row('insertRowAbove').getAttribute('aria-disabled')).toBe('true')
      expect(lines).toContain('# Header row')
   })

   it('reads the row the same way zoomed in and scrolled', () => {
      render(invoice())
      act(() => { stage.view = { top: -300, scale: 2 } })
      // Page point (250, 160): the items row, first item.
      rightClick(table(), PAGE_LEFT + 250 * 2, -300 + 160 * 2)
      expect(menuLines()[0]).toBe('title Table, row 1')
      rightClick(table(), PAGE_LEFT + 250 * 2, -300 + 140 * 2)
      expect(menuLines()[0]).toBe('title Table, header row')
   })

   it('puts the printed field under the pointer first in Data, from its data underline', () => {
      render(invoice())
      rightClick(find('[data-mark-node-id="bill-to"]'), PAGE_LEFT + 150, 106)
      const lines = menuLines()
      expect(lines[0]).toBe('title Paragraph')
      const data = lines.indexOf('# This field: client.name')
      expect(lines.slice(data, data + 5)).toEqual(['# This field: client.name', 'Show when...', 'Hide when...', 'Style rule...', 'Paragraph'])
      expect(find('[data-menu-target-mark="field"]').style.left).toBe('120px')
   })

   it('offers no sub-target while the page trails an edit of the node: the plain table menu', () => {
      render(invoice())
      // The page still shows the table as it was before its alignment changed.
      act(() => { stage.drawn = stage.current })
      act(() => { editing().commit('test', document => setColumnAlign(document, 'items-table', 0, 'right')) })
      rightClick(table(), PAGE_LEFT + 250, 200)
      expect(menuLines()[0]).toBe('title Table')
      expect(menuLines()).not.toContain('Insert row above')
      expect(document.body.querySelector('[data-menu-target-mark]')).toBeNull()
   })

   it('keeps the sub-targets while only another node changed since the compile', () => {
      render(invoice())
      act(() => { stage.drawn = stage.current })
      act(() => { editing().commit('test', document => updateLeaf(document, 'bill-to', { richText: [{ text: 'Client' }] })) })
      expect(stage.current).not.toBe(stage.drawn)
      rightClick(table(), PAGE_LEFT + 250, 200)
      expect(menuLines()[0]).toBe('title Table, row 2')
   })
})

// ############
// # KEYBOARD #
// ############

const SHIFT_F10: KeyboardEventInit = { key: 'F10', code: 'F10', shiftKey: true }
const MENU_KEY: KeyboardEventInit = { key: 'ContextMenu', code: 'ContextMenu' }

function canvas(): HTMLElement {
   return find('[data-typst-canvas]')
}

function keyDown(target: Element, init: KeyboardEventInit): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { target.dispatchEvent(event) })
   return event
}

function keyUp(target: Element, init: KeyboardEventInit): void {
   act(() => { target.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init })) })
}

/** The contextmenu event the webview raises for the menu keys: at the focused element, at its corner. */
function webviewMenuEvent(target: Element): MouseEvent {
   const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 })
   act(() => { target.dispatchEvent(event) })
   return event
}

function focusedRowId(): string | null {
   return document.body.querySelector('[data-context-menu] [data-focused]')?.getAttribute('data-menu-row-id') ?? null
}

function openMenuCount(): number {
   return document.body.querySelectorAll('[data-context-menu][data-menu-level="0"]').length
}

/** Selects a node as a click on its region does: the canvas takes the focus. */
function clickRegion(nodeId: string): void {
   act(() => find(`[data-region-id="${nodeId}"]`).click())
}

describe('the menu from the keyboard', () => {
   it('opens the selection\'s menu under its first box with Shift+F10, first row focused, and takes the webview\'s own event', () => {
      render(invoice())
      clickRegion('bill-to')
      const press = keyDown(canvas(), SHIFT_F10)
      expect(press.defaultPrevented).toBe(true)
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(focusedRowId()).toBe('cut')
      // The menu opens 6 px under the region's left corner.
      const box = find('[data-region-id="bill-to"]').getBoundingClientRect()
      expect(menuLevel()!.style.left).toBe(`${box.left}px`)
      expect(menuLevel()!.style.top).toBe(`${box.bottom + 6}px`)
      const raised = webviewMenuEvent(canvas())
      expect(raised.defaultPrevented).toBe(true)
      expect(openMenuCount()).toBe(1)
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(menuLevel()!.style.top).toBe(`${box.bottom + 6}px`)
      expect(editing().selectedId).toBe('bill-to')
      expect(stage.commits).toEqual([])
   })

   it('brings a selection scrolled out of view back first, and opens its menu once that scroll has landed', () => {
      render(invoice())
      clickRegion('bill-to')
      // The region sits far below the column's view, until the column scrolls it to the middle.
      const region = find('[data-region-id="bill-to"]')
      let regionBox = rect(156, 3096, 488, 28)
      Object.defineProperty(region, 'getBoundingClientRect', { value: () => regionBox, configurable: true })
      const column = canvas()
      let scrolled = 0
      column.scrollTo = (() => {
         scrolled += 1
         regionBox = rect(156, 300, 488, 28)
         Object.defineProperty(column, 'scrollTop', { value: 2110, configurable: true })
      }) as typeof column.scrollTo
      keyDown(column, SHIFT_F10)
      expect(scrolled).toBe(1)
      // The menu waits for the scroll, which would otherwise close it as it lands.
      expect(menuLevel()).toBeNull()
      act(() => { column.dispatchEvent(new Event('scroll')) })
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(menuLevel()!.style.top).toBe('334px')
      expect(menuLevel()!.style.left).toBe('156px')
   })

   it('takes the Menu key\'s event that comes with its release, once: the next right-click is a right-click', () => {
      render(invoice())
      clickRegion('bill-to')
      keyDown(canvas(), MENU_KEY)
      expect(menuLines()[0]).toBe('title Paragraph')
      keyUp(canvas(), MENU_KEY)
      expect(webviewMenuEvent(canvas()).defaultPrevented).toBe(true)
      expect(openMenuCount()).toBe(1)
      expect(menuLines()[0]).toBe('title Paragraph')
      rightClick(find('[data-page-index="0"]'), 300, 700)
      expect(menuLines()[0]).toBe('title Page 1')
   })

   it('opens the menu of the page in view with nothing selected, and the guide\'s with a guide selected', () => {
      render(invoice())
      keyDown(canvas(), SHIFT_F10)
      expect(menuLines().slice(0, 2)).toEqual(['title Page 1', 'Insert here'])
      expect(focusedRowId()).toBe('insertHere')
      keyDown(canvas(), { key: 'Escape' })
      expect(menuLevel()).toBeNull()
      act(() => editing().selectGuide({ masterId: 'master', guideId: 'g1' }))
      keyDown(canvas(), SHIFT_F10)
      expect(menuLines()[0]).toMatch(/^title Vertical guide/)
      expect(document.body.querySelector('[data-context-menu] [data-focused]')).not.toBeNull()
   })

   it('walks into a submenu with the arrows, and Esc closes the menu, the selection kept and the keys back on the page', () => {
      render(invoice())
      clickRegion('bill-to')
      keyDown(canvas(), SHIFT_F10)
      for (let step = 0; step < 12 && focusedRowId() !== 'insertBelow'; step++) keyDown(canvas(), { key: 'ArrowDown' })
      expect(focusedRowId()).toBe('insertBelow')
      keyDown(canvas(), { key: 'ArrowRight' })
      expect(menuLevel(1)).not.toBeNull()
      expect(focusedRowId()).toBe('insert:paragraph')
      keyDown(canvas(), { key: 'Escape' })
      expect(menuLevel(1)).toBeNull()
      expect(menuLevel()).not.toBeNull()
      keyDown(canvas(), { key: 'Escape' })
      expect(menuLevel()).toBeNull()
      expect(editing().selectedId).toBe('bill-to')
      expect(stage.commits).toEqual([])
      keyDown(canvas(), { key: 'Delete' })
      expect(stage.commits).toHaveLength(1)
      expect(findNode(stage.current, 'bill-to')).toBeNull()
   })

   it('leaves the page template open when Escape closes a menu over it; the next Escape leaves it', () => {
      render(invoice())
      act(() => editing().enterTemplate('master'))
      keyDown(canvas(), SHIFT_F10)
      expect(menuLines()[0]).toBe('title Page template: Main')
      keyDown(canvas(), { key: 'Escape' })
      expect(menuLevel()).toBeNull()
      expect(editing().templateMode).toBe('master')
      keyDown(canvas(), { key: 'Escape' })
      expect(editing().templateMode).toBeNull()
   })

   it('opens nothing in the lines mode, still taking the webview\'s event; Escape on a menu there keeps the mode', () => {
      render(invoice())
      act(() => {
         editing().select('items-table')
         editing().enterLines('items-table')
      })
      expect(keyDown(canvas(), SHIFT_F10).defaultPrevented).toBe(true)
      expect(menuLevel()).toBeNull()
      expect(webviewMenuEvent(canvas()).defaultPrevented).toBe(true)
      expect(menuLevel()).toBeNull()
      rightClick(find('[data-page-index="0"]'), 300, 700)
      expect(menuLines()[0]).toBe('title Page 1')
      keyDown(canvas(), { key: 'Escape' })
      expect(menuLevel()).toBeNull()
      expect(editing().linesMode).toBe('items-table')
   })
})

describe('the shortcuts on the page', () => {
   it('opens the selection\'s window with Enter, no undo step, where its text is not typed on the page', () => {
      render(invoice())
      clickRegion('items-table')
      expect(keyDown(canvas(), { key: 'Enter', code: 'Enter' }).defaultPrevented).toBe(true)
      expect(editing().editor?.nodeId).toBe('items-table')
      expect(stage.commits).toEqual([])
   })

   it('starts typing in a paragraph with Enter instead, no window, no undo step', () => {
      render(invoice())
      clickRegion('bill-to')
      expect(keyDown(canvas(), { key: 'Enter', code: 'Enter' }).defaultPrevented).toBe(true)
      expect(editing().textEditing?.nodeId).toBe('bill-to')
      expect(editing().editor).toBeNull()
      expect(stage.commits).toEqual([])
   })

   it('duplicates with Ctrl+D in one step, selecting the copy, the webview never seeing the key', () => {
      render(invoice())
      clickRegion('bill-to')
      const press = keyDown(canvas(), { key: 'd', code: 'KeyD', ctrlKey: true })
      expect(press.defaultPrevented).toBe(true)
      expect(stage.commits).toHaveLength(1)
      const copyId = editing().selectedId ?? ''
      expect(copyId).not.toBe('bill-to')
      expect(findNode(stage.current, copyId)?.index).toBe((findNode(stage.current, 'bill-to')?.index ?? 0) + 1)
   })

   it('moves with Alt+Down and Alt+Up in one step each, the selection kept', () => {
      render(invoice())
      clickRegion('bill-to')
      const before = findNode(stage.current, 'bill-to')?.index ?? -1
      keyDown(canvas(), { key: 'ArrowDown', code: 'ArrowDown', altKey: true })
      expect(stage.commits).toHaveLength(1)
      expect(findNode(stage.current, 'bill-to')?.index).toBe(before + 1)
      keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', altKey: true })
      expect(stage.commits).toHaveLength(2)
      expect(findNode(stage.current, 'bill-to')?.index).toBe(before)
      expect(editing().selectedId).toBe('bill-to')
   })

   it('does nothing with Alt+Up on the first block', () => {
      render(invoice())
      clickRegion('title')
      expect(keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', altKey: true }).defaultPrevented).toBe(false)
      expect(stage.commits).toEqual([])
   })

   it('does nothing with nothing selected', () => {
      render(invoice())
      keyDown(canvas(), { key: 'Enter' })
      keyDown(canvas(), { key: 'd', code: 'KeyD', ctrlKey: true })
      keyDown(canvas(), { key: 'ArrowDown', altKey: true })
      expect(stage.commits).toEqual([])
      expect(editing().editor).toBeNull()
   })

   it('does nothing from a text field on the page, nor while a menu is open over it', () => {
      render(invoice())
      clickRegion('bill-to')
      const field = document.createElement('input')
      canvas().appendChild(field)
      keyDown(field, { key: 'd', code: 'KeyD', ctrlKey: true })
      keyDown(field, { key: 'Enter' })
      keyDown(field, { key: 'ArrowDown', altKey: true })
      expect(keyDown(field, SHIFT_F10).defaultPrevented).toBe(false)
      field.remove()
      expect(stage.commits).toEqual([])
      expect(editing().editor).toBeNull()
      expect(menuLevel()).toBeNull()
      rightClick(find('[data-region-id="bill-to"]'), 200, 110)
      keyDown(canvas(), { key: 'ArrowDown', altKey: true })
      keyDown(canvas(), { key: 'd', code: 'KeyD', ctrlKey: true })
      // Enter belongs to the menu, which has no row focused after a right-click.
      keyDown(canvas(), { key: 'Enter' })
      expect(stage.commits).toEqual([])
      expect(editing().editor).toBeNull()
   })

   it('arms the pen with P, by its letter or its place, with nothing or a block that is not text selected, the webview never seeing the key', () => {
      render(invoice())
      expect(editing().pen).toBe('off')
      const press = keyDown(canvas(), { key: 'p', code: 'KeyP' })
      expect(press.defaultPrevented).toBe(true)
      expect(editing().pen).toBe('armed')
      expect(stage.commits).toEqual([])
      act(() => { editing().disarmPen() })
      clickRegion('items-table')
      keyDown(canvas(), { key: String.fromCodePoint(0x437), code: 'KeyP' })
      expect(editing().pen).toBe('armed')
   })

   it('takes P as a letter on a selected paragraph: typing starts, the pen stays off', () => {
      render(invoice())
      clickRegion('bill-to')
      expect(keyDown(canvas(), { key: 'p', code: 'KeyP' }).defaultPrevented).toBe(true)
      expect(editing().pen).toBe('off')
      expect(editing().textEditing?.nodeId).toBe('bill-to')
   })

   it('leaves an armed pen alone when P is pressed again', () => {
      render(invoice())
      keyDown(canvas(), { key: 'p', code: 'KeyP' })
      act(() => { editing().setPen('drawing') })
      keyDown(canvas(), { key: 'p', code: 'KeyP' })
      expect(editing().pen).toBe('drawing')
   })

   it('ignores P in a text field and in editable text on the page, with a modifier held, and while a menu is open', () => {
      render(invoice())
      for (const markup of ['<input type="text">', '<textarea></textarea>', '<div contenteditable="true"></div>', '<div role="textbox"></div>']) {
         const holder = document.createElement('div')
         holder.innerHTML = markup
         const field = holder.firstElementChild as HTMLElement
         canvas().appendChild(field)
         expect(keyDown(field, { key: 'p', code: 'KeyP' }).defaultPrevented, markup).toBe(false)
         field.remove()
      }
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
         keyDown(canvas(), { key: 'p', code: 'KeyP', ...modifier })
      }
      keyDown(canvas(), { key: 'p', code: 'KeyP', repeat: true })
      expect(editing().pen).toBe('off')
      rightClick(find('[data-region-id="bill-to"]'), 200, 110)
      keyDown(canvas(), { key: 'p', code: 'KeyP' })
      expect(editing().pen).toBe('off')
   })

   it('steps a page item through its stacking order with Ctrl+Up, Ctrl+Down and the brackets, and to the ends with Shift, one step each', () => {
      render(withShapes())
      act(() => editing().enterTemplate('master'))
      act(() => editing().select('shape-b'))
      const order = (): string[] => (stage.current.masters[0].items ?? []).map(item => item.id)
      expect(keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true }).defaultPrevented).toBe(true)
      expect(order()).toEqual(['shape-a', 'shape-c', 'shape-b'])
      keyDown(canvas(), { key: '[', code: 'BracketLeft', ctrlKey: true })
      expect(order()).toEqual(['shape-a', 'shape-b', 'shape-c'])
      keyDown(canvas(), { key: '{', code: 'BracketLeft', ctrlKey: true, shiftKey: true })
      expect(order()).toEqual(['shape-b', 'shape-a', 'shape-c'])
      keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true, shiftKey: true })
      expect(order()).toEqual(['shape-a', 'shape-c', 'shape-b'])
      expect(stage.commits).toHaveLength(4)
      expect(editing().selectedId).toBe('shape-b')
      // At the front already: refused, the key left to the webview.
      expect(keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true }).defaultPrevented).toBe(false)
      expect(stage.commits).toHaveLength(4)
   })

   it('leaves the stacking keys alone on a flow block, and on page template content outside template mode', () => {
      render(withShapes())
      clickRegion('bill-to')
      expect(keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true }).defaultPrevented).toBe(false)
      act(() => editing().select('shape-b'))
      expect(keyDown(canvas(), { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true }).defaultPrevented).toBe(false)
      expect(stage.commits).toEqual([])
   })

   it('runs nothing the menu refuses: filled page template content keeps Duplicate and its window off', () => {
      render(invoice())
      act(() => editing().select('footer-text'))
      keyDown(canvas(), { key: 'd', code: 'KeyD', ctrlKey: true })
      keyDown(canvas(), { key: 'Enter' })
      expect(stage.commits).toEqual([])
      expect(editing().editor).toBeNull()
   })
})
