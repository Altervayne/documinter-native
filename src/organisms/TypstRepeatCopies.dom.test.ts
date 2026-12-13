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
import { useTypstArrayMenu } from '../hooks/useTypstArrayMenu'
import { useTypstCanvasKeys } from '../hooks/useTypstCanvasKeys'
import { useTypstCanvasMenu } from '../hooks/useTypstCanvasMenu'
import { useCopySelectionFollow, useLinkedRingPulse } from '../hooks/useTypstCopySelection'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { findNode, regionNodeId } from '../lib/typst/model/nodeIndex'
import { updateLeaf } from '../lib/typst/model/operations'
import { setActiveSample } from '../lib/typst/model/pressSampleOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { buildExhibitorDocument, CARDS_ID, EXHIBITOR_SAMPLES } from '../lib/typst/pressGate/exhibitorDocument'
import { repeatsPrintingNoCopy } from '../lib/typst/press/hiddenNodes'
import { pageDataMarks } from '../lib/typst/press/pageDataMarks'
import { groupTagText, repeatChromeByPage, repeatChromeOn } from '../lib/typst/press/repeatChrome'
import { placeOfDrop } from '../lib/typst/catalogDropTarget'
import { catalogDropAt } from './TypstBlocksPanel/useCatalogCardDrag'
import { TypstBlockPanel } from './TypstBlockPanel'
import { TypstBlocksPanel } from './TypstBlocksPanel'
import { TypstCanvasMenus } from './TypstCanvasMenus'
import { TypstRepeatArrayMenu } from './TypstRepeatArrayMenu'
import { FramedCanvasPage } from '../molecules/FramedCanvasPage'
import { TypstDataMarks } from '../molecules/TypstDataMarks'
import { TypstMenuTargetMarks } from '../molecules/TypstMenuTargetMarks'
import { TypstRepeatChrome } from '../molecules/TypstRepeatChrome'
import { TypstRuleChrome } from '../molecules/TypstRuleChrome'
import { translations } from '../lib/i18n'
import type { TypstShellMenus } from '../contexts/typstShell'
import type { AtomBox } from '../lib/typst/atomBoxes'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { FlowNode, OperationResult, RepeatNode, TypstDocument } from '../lib/typst/model/types'

// A Repeat's copies on the Typst page, over a stand-in canvas wired as TypstCanvasEditor wires it (its compile needs
// the desktop), beside the Block panel and the Blocks catalog: the exhibitor guide's cards, three of the six drawn
// side by side on the one page shown. A click on a copy selects the node of the template in that copy, rings it there
// and links it in the other copies; the bracket, the copy outlines and the line under the Block panel's header follow
// the selection, never the undo history. A compile of the document as it is that no longer prints the copy gives the
// selection to the Repeat; a Repeat printing no copy keeps a hairline. Inserting a Repeat (the catalog card, the
// menu's Insert) opens its array menu once its hairline shows; picking an array selects the template's first block in
// the first copy and focuses its text in the Block panel. A drop in a copy lands in the template; the right-click and
// Shift+F10 read the copy they are in.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const t = translations.en

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }
const COPY_LEFTS = [60, 225, 390]

function copyRegions(copy: number): ClickRegion[] {
   const x = COPY_LEFTS[copy]
   return [
      { id: CARDS_ID, page: 0, x, y: 120, width: 150, height: 300, copy: [copy] },
      { id: 'card-name', page: 0, x: x + 5, y: 125, width: 140, height: 16, copy: [copy] },
      { id: 'card-stand', page: 0, x: x + 5, y: 150, width: 140, height: 14, copy: [copy] },
      { id: 'card-description', page: 0, x: x + 5, y: 170, width: 140, height: 30, copy: [copy] },
   ]
}

const AROUND: ClickRegion[] = [
   { id: 'title', page: 0, x: 60, y: 30, width: 480, height: 24 },
   { id: 'intro', page: 0, x: 60, y: 64, width: 480, height: 16 },
   { id: 'exhibitors-heading', page: 0, x: 60, y: 90, width: 480, height: 20 },
]

const WITH_CARDS: ClickRegion[] = [...AROUND, { id: CARDS_ID, page: 0, x: 60, y: 120, width: 480, height: 300 }, ...[0, 1, 2].flatMap(copyRegions)]

// The exhibitor's name, the chip after "1. " in each copy's heading.
const ATOM_BOXES: AtomBox[] = COPY_LEFTS.map((x, copy) => ({ nodeId: 'card-name', field: { kind: 'body' }, offset: 3, page: 0, x: x + 25, y: 126, width: 80, height: 14, copy: [copy] }))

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

const menus: TypstShellMenus = {
   documentMenu: {
      onEditPageTemplate: () => {}, onOpenExport: () => {}, onManualSave: () => {}, onSaveAs: () => {},
      documentLanguage: 'en', onDocumentLanguageChange: () => {},
   },
   pageView: { zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: false, onToggleRulers: () => {}, showGuides: false, onToggleGuides: () => {}, guideCategories: [], onToggleGuideCategory: null, onNewGuide: null },
   highlightDataFields: { isOn: true, onToggle: () => {} },
}

// #############
// # THE STAGE #
// #############

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>

/** The page as the last compile drew it: the document it compiled, whether it failed, and its boxes. */
interface Drawn {
   document: TypstDocument
   ok:       boolean
   clickMap: ClickRegion[]
}

interface Stage {
   current: TypstDocument
   commits: string[]
   editing: TypstEditing | null
   land:    (clickMap?: ClickRegion[], ok?: boolean) => void
   shown:   string[]
}
const stage: Stage = { current: buildExhibitorDocument(), commits: [], editing: null, land: () => {}, shown: [] }

/** A commit as the editing seam applies it: one step in the history when it changes the document. */
function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0 && result.document === stage.current) return []
   stage.commits.push(undoKind)
   stage.current = result.document
   show(result.document)
   return result.touched.length === 0 ? ['view'] : result.touched
}

/** A view choice saved with the document (the sample shown), outside the history. */
function applyView(operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): void {
   stage.current = operation(stage.current).document
   show(stage.current)
}

function Canvas({ drawn }: { drawn: Drawn }) {
   const editing = useTypstEditing()
   const document = editing.document
   const canvasMenu = useTypstCanvasMenu({
      scrollRef,
      isEnabled:    true,
      isBusy:       false,
      onEmptyClick: () => editing.select(null),
      drawn:        { document: drawn.document, clickMap: drawn.clickMap, atomBoxes: ATOM_BOXES },
      itemCount:    () => 6,
   })
   const canvasKeys = useTypstCanvasKeys({ scrollRef, canvasMenu, isBusy: false })
   useCopySelectionFollow({ document: drawn.document, ok: drawn.ok, clickMap: drawn.clickMap }, document)
   const pulse = useLinkedRingPulse(drawn.document, editing.selectedId, editing.textEditing !== null)
   const arrayMenu = useTypstArrayMenu(scrollRef, drawn)
   useEffect(() => { stage.editing = editing })
   const noCopy = repeatsPrintingNoCopy(document)
   const chrome = repeatChromeByPage(document, drawn.clickMap, editing.selectedId, editing.selectedCopy)
   const page = createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         document.masters[0].id,
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          drawn.clickMap,
      breakMarkers:     [],
      selectedId:       editing.selectedId,
      selectedCopy:     editing.selectedCopy,
      onSelect:         (regionId, copy) => canvasMenu.selectFromPage(regionNodeId(document, regionId), 0, copy),
      onEdit:           () => {},
      toolbar:          createElement('div', { 'data-test-toolbar': '' }),
      selectedWidth:    null,
      onResizeWidth:    () => {},
      snapping:         true,
      toolbarClearance: 0,
      heldMarks:        [],
      onShown:          () => {},
      quarantine:       new Map(),
      onGoToError:      () => {},
      overlay:          (scale, hoveredId) => [
         createElement(TypstRuleChrome, {
            key: 'rules', page: 0, scale, clickMap: drawn.clickMap, atomBoxes: ATOM_BOXES, rangeBoxes: [], selectedId: editing.selectedId, hoveredId, noCopyIds: new Set(noCopy.keys()),
         }),
         createElement(TypstRepeatChrome, {
            key:           'repeat',
            page:          0,
            scale,
            pageHeightPt:  PAGE.heightPt,
            contentArea:   { x: 60, y: 40, width: 480, height: 720 },
            clickMap:      drawn.clickMap,
            chrome:        repeatChromeOn(chrome, 0),
            noCopy,
            tagOf:         holderId => groupTagText(document, holderId, t),
            pulse,
            onSelect:      holderId => canvasMenu.selectFromPage(holderId, 0, null),
            onChooseArray: arrayMenu.open,
         }),
         createElement(TypstDataMarks, {
            key:          'marks',
            marks:        pageDataMarks(document, ATOM_BOXES, 0),
            titleOf:      () => '',
            bracket:      null,
            bracketLabel: '',
            scale,
            selectedId:   editing.selectedId,
            onSelect:     (nodeId, copy) => canvasMenu.selectFromPage(nodeId, 0, copy),
         }),
         createElement(TypstMenuTargetMarks, { key: 'targets', marks: canvasMenu.subTargetMarksOn(0), scale }),
      ],
   })
   const column = createElement('div', {
      ref:           scrollRef,
      'data-typst-canvas': '',
      tabIndex:      -1,
      onContextMenu: canvasMenu.handleContextMenu,
      onKeyDown:     (event: ReactKeyboardEvent<HTMLDivElement>) => { canvasKeys(event) },
   }, page)
   return createElement('div', null,
      column,
      createElement(TypstCanvasMenus, { canvasMenu, zoomPercent: 100, onAddGuide: () => {} }),
      arrayMenu.menu === null ? null : createElement(TypstRepeatArrayMenu, {
         repeatId: arrayMenu.menu.repeatId, position: { x: arrayMenu.menu.x, y: arrayMenu.menu.y }, onClose: arrayMenu.close,
      }),
   )
}

function Harness({ clickMap }: { clickMap: ClickRegion[] }) {
   const [document, setDocument] = useState(stage.current)
   const [drawn, setDrawn] = useState<Drawn>({ document: stage.current, ok: true, clickMap })
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      applyView: operation => applyView(operation, setDocument),
      highlightDataFields: true,
      zoom: FIT_WIDTH,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   useEffect(() => {
      stage.land = (next, ok = true) => setDrawn(current => ({ document: stage.current, ok, clickMap: next ?? current.clickMap }))
   }, [])
   const ruleBuilder = { request: null, visibilityPicker: null, focusedCell: null, openRule: () => {}, openVisibilityPicker: () => {} } as unknown as RuleBuilder
   return createElement(RuleBuilderContext.Provider, { value: ruleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement('div', null,
         createElement(Canvas, { drawn }),
         createElement('div', { 'data-test-block-panel': '' }, createElement(TypstBlockPanel)),
         createElement('div', { 'data-test-blocks-panel': '' }, createElement(TypstBlocksPanel)),
      ) }) }) })
}

function render(document: TypstDocument, clickMap: ClickRegion[] = WITH_CARDS): void {
   stage.current = document
   stage.commits = []
   stage.shown = []
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: panelId => stage.shown.push(panelId), menus, children: createElement(Harness, { clickMap }) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

/** The compile of the document as it is now lands on the page, drawing `clickMap` (the boxes as they were when
 *  left out), or failing. */
function land(clickMap?: ClickRegion[], ok = true): void {
   act(() => stage.land(clickMap, ok))
}

// ############
// # THE PAGE #
// ############

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function pixels(value: string): number {
   const parsed = Number.parseFloat(value)
   return Number.isFinite(parsed) ? parsed : 0
}

/** The canvas, the page at the viewport's origin, and everything placed on the page by its style. */
function layoutRect(element: HTMLElement): DOMRect {
   if (element.hasAttribute('data-typst-canvas')) return rect(0, 0, 2000, 2000)
   if (element.hasAttribute('data-page-index')) return rect(0, 0, PAGE.widthPt, PAGE.heightPt)
   if (element.closest('[data-page-index]') !== null && element.style.position !== 'relative') {
      return rect(pixels(element.style.left), pixels(element.style.top), pixels(element.style.width), pixels(element.style.height))
   }
   return rect(0, 0, 0, 0)
}

function find(selector: string): HTMLElement {
   const element = document.body.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

function all(selector: string): HTMLElement[] {
   return Array.from(document.body.querySelectorAll<HTMLElement>(selector))
}

function region(nodeId: string, copy: number): HTMLElement {
   return find(`[data-region-id="${nodeId}"][data-region-copy="${copy}"]`)
}

function click(element: Element): void {
   act(() => { (element as HTMLElement).click() })
}

function rightClick(element: Element, x: number, y: number): void {
   act(() => { element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })) })
}

function keyDown(target: Element, init: KeyboardEventInit): void {
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })) })
}

function menuLevel(level = 0): HTMLElement | null {
   return document.body.querySelector<HTMLElement>(`[data-context-menu][data-menu-level="${level}"]`)
}

function menuText(): string {
   return menuLevel()?.textContent ?? ''
}

function row(id: string): HTMLElement {
   return find(`[data-menu-row-id="${id}"]`)
}

const SELECTED_RING = 'shadow-[inset_0_0_0_2px_var(--color-accent-fill)]'

function ringedCopies(nodeId: string): string[] {
   return all(`[data-region-id="${nodeId}"]`).filter(element => element.className.includes(SELECTED_RING)).map(element => element.getAttribute('data-region-copy') ?? 'whole')
}

function attributes(selector: string, attribute: string): string[] {
   return all(selector).map(element => element.getAttribute(attribute) ?? '')
}

function copyStatus(): string {
   return document.body.querySelector('[data-copy-status]')?.textContent ?? ''
}

/** The Repeat the document holds besides the cards: the one a test inserted. */
function insertedRepeat(): RepeatNode {
   const found = stage.current.flow.find((node): node is RepeatNode => node.kind === 'repeat' && node.id !== CARDS_ID)
   if (found === undefined) throw new Error('no inserted Repeat')
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return layoutRect(this) })
   localStorage.clear()
   scrollRef = createRef<HTMLDivElement>()
   stage.editing = null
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

describe('a click on a copy', () => {
   it('rings the clicked copy alone, links the others, outlines every copy and floats the toolbar over that copy', () => {
      render(buildExhibitorDocument())
      click(region('card-name', 1))
      expect(editing().selectedId).toBe('card-name')
      expect(editing().selectedCopy).toEqual([1])
      expect(ringedCopies('card-name')).toEqual(['1'])
      expect(attributes('[data-linked-ring]', 'data-linked-ring')).toEqual(['0', '2'])
      expect(attributes('[data-copy-outline]', 'data-copy-outline')).toEqual(['0', '1', '2'])
      expect(find('[data-selection-toolbar]').style.left).toBe(`${COPY_LEFTS[1] + 5 - 4}px`)
      expect(find(`[data-repeat-bracket="${CARDS_ID}"]`).className).toBe('repeat-bracket')
      expect(copyStatus()).toBe('Edits apply to all 6 copies. This copy: Encres Delorme, item 2 of 6.')
   })

   it('is never an undo step: picking copies leaves the document and its history as they were', () => {
      render(buildExhibitorDocument())
      const before = stage.current
      click(region('card-name', 0))
      click(region('card-stand', 2))
      click(region('card-name', 1))
      expect(stage.commits).toEqual([])
      expect(stage.current).toBe(before)
      expect(copyStatus()).toBe('Edits apply to all 6 copies. This copy: Encres Delorme, item 2 of 6.')
   })

   it('at rest shows the light bracket alone, its tag on hover, a click on it selecting the Repeat whole', () => {
      render(buildExhibitorDocument())
      const bracket = find(`[data-repeat-bracket="${CARDS_ID}"]`)
      expect(bracket.className).toBe('repeat-bracket is-rest')
      expect(all('[data-copy-outline], [data-linked-ring], [data-repeat-tag]')).toEqual([])
      act(() => { bracket.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
      expect(find(`[data-repeat-tag="${CARDS_ID}"]`).textContent).toBe('For each: exhibitors (6)')
      click(bracket)
      expect(editing().selectedId).toBe(CARDS_ID)
      expect(editing().selectedCopy).toBeNull()
      expect(ringedCopies(CARDS_ID)).toEqual(['whole'])
      expect(attributes('[data-copy-outline]', 'data-copy-outline')).toEqual(['0', '1', '2'])
      expect(all('[data-linked-ring]')).toEqual([])
      expect(copyStatus()).toBe('')
   })

   it('selects the Repeat whole from a click on a copy\'s own space', () => {
      render(buildExhibitorDocument())
      click(region(CARDS_ID, 2))
      expect(editing().selectedId).toBe(CARDS_ID)
      expect(editing().selectedCopy).toBeNull()
      expect(ringedCopies(CARDS_ID)).toEqual(['whole'])
   })

   it('tags the active bracket in the margin, cut to the bracket\'s length with its whole text on hover', () => {
      render(buildExhibitorDocument())
      click(region('card-name', 1))
      const tag = find(`[data-repeat-tag="${CARDS_ID}"]`)
      expect(tag.title).toBe('For each: exhibitors (6)')
      expect(tag.style.maxHeight).toBe('300px')
      expect(tag.querySelector('.repeat-tag-text')?.textContent).toBe('For each: exhibitors (6)')
      // A group shorter than the tag's floor still gives it 48 px.
      land([...AROUND, { id: CARDS_ID, page: 0, x: 60, y: 120, width: 150, height: 20, copy: [1] }, { id: 'card-name', page: 0, x: 65, y: 122, width: 140, height: 16, copy: [1] }])
      expect(find(`[data-repeat-tag="${CARDS_ID}"]`).style.maxHeight).toBe('48px')
   })
})

describe('an edit in a copy', () => {
   it('is one undo step on the template, and the linked rings flash once when the page shows it', () => {
      render(buildExhibitorDocument())
      click(region('card-name', 1))
      act(() => { editing().commit(typstPropertyUndoKind('card-name', 'align'), document => updateLeaf(document, 'card-name', { align: 'center' })) })
      expect(stage.commits).toEqual([typstPropertyUndoKind('card-name', 'align')])
      const name = findNode(stage.current, 'card-name')?.node
      expect(name?.kind === 'block' && name.align).toBe('center')
      // Until the page shows the edit, the rings stay still.
      expect(all('[data-linked-ring].is-pulse')).toEqual([])
      land()
      expect(attributes('[data-linked-ring].is-pulse', 'data-linked-ring')).toEqual(['0', '2'])
      expect(editing().selectedCopy).toEqual([1])
      // Another selection ends the flash.
      click(region('card-stand', 1))
      expect(all('[data-linked-ring].is-pulse')).toEqual([])
   })

   it('leaves the linked rings still while text is typed in the template, and flashes again for an edit after', () => {
      render(buildExhibitorDocument())
      click(region('card-name', 1))
      act(() => { editing().startEditing({ nodeId: 'card-name', field: { kind: 'richText' }, copy: [1] }) })
      expect(editing().textEditing).not.toBeNull()
      act(() => { editing().commit(typstPropertyUndoKind('card-name', 'align'), document => updateLeaf(document, 'card-name', { align: 'center' })) })
      land()
      expect(all('[data-linked-ring]').length).toBeGreaterThan(0)
      expect(all('[data-linked-ring].is-pulse')).toEqual([])
      act(() => { editing().stopEditing() })
      act(() => { editing().commit(typstPropertyUndoKind('card-name', 'align'), document => updateLeaf(document, 'card-name', { align: 'right' })) })
      land()
      expect(attributes('[data-linked-ring].is-pulse', 'data-linked-ring')).toEqual(['0', '2'])
   })
})

describe('a copy that stops printing', () => {
   it('gives the selection to the Repeat once the page of the new sample lands, never on a stale or failed one', () => {
      render(buildExhibitorDocument())
      click(region('card-name', 1))
      act(() => editing().applyView(document => setActiveSample(document, EXHIBITOR_SAMPLES.empty)))
      // The page still shows the sample before: the selection stays with its copy.
      expect(editing().selectedId).toBe('card-name')
      land(AROUND, false)
      expect(editing().selectedId).toBe('card-name')
      land(AROUND)
      expect(editing().selectedId).toBe(CARDS_ID)
      expect(editing().selectedCopy).toBeNull()
      expect(stage.commits).toEqual([])
   })

   it('keeps a copy that still prints after the switch', () => {
      render(buildExhibitorDocument())
      click(region('card-name', 2))
      act(() => editing().applyView(document => setActiveSample(document, EXHIBITOR_SAMPLES.long)))
      land()
      expect(editing().selectedId).toBe('card-name')
      expect(editing().selectedCopy).toEqual([2])
   })
})

describe('a Repeat printing no copy', () => {
   it('shows "exhibitors: 0 items" where it would print, selectable, and the panel offers a sample with items', () => {
      render(buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.empty }), AROUND)
      const hairline = find('[data-repeat-hairline="empty"]')
      expect(hairline.textContent).toBe('exhibitors: 0 items')
      // Under the heading before it, the last block drawn on its list.
      expect(hairline.style.top).toBe('113px')
      click(hairline)
      expect(editing().selectedId).toBe(CARDS_ID)
      expect(hairline.className).toBe('repeat-hairline is-selected')
      const panel = find('[data-test-block-panel]')
      expect(panel.textContent).toContain(t.typstEmptyNote)
      const preview = Array.from(panel.querySelectorAll('button')).find(button => button.textContent === 'Preview "Spring fair"')
      if (preview === undefined) throw new Error('no Preview button')
      click(preview)
      expect(stage.current.press?.activeSample).toBe(EXHIBITOR_SAMPLES.spring)
      expect(stage.commits).toEqual([])
   })

   it('with no array shows "Repeat: choose the array" as a button opening the arrays with their counts', () => {
      render(buildExhibitorDocument({ noArray: true }), AROUND)
      const button = find(`[data-repeat-choose="${CARDS_ID}"]`)
      expect(button.textContent).toBe(t.typstRepeatChoose)
      expect(find('[data-repeat-hairline="noArray"]').className).toBe('repeat-hairline')
      click(button)
      expect(editing().selectedId).toBe(CARDS_ID)
      expect(menuText()).toContain(t.typstRepeatForEach)
      expect(row('array:exhibitors').textContent).toBe('exhibitors6 items')
      expect(row('array:papers').textContent).toBe('papers8 items')
      expect(row('newArray').textContent).toBe(t.typstNewArrayField)
      expect(menuText()).toContain(t.typstArrayPickerHint)
      expect(find('[data-test-block-panel]').textContent).toContain(t.typstRepeatNoArray)
   })

   it('alone in the main flow keeps its hairline at the top of the first page', () => {
      const lone = buildExhibitorDocument({ noArray: true })
      render({ ...lone, flow: lone.flow.filter(node => node.id === CARDS_ID) }, [])
      const hairline = find('[data-repeat-hairline="noArray"]')
      expect([hairline.style.left, hairline.style.top, hairline.style.width]).toEqual(['60px', '40px', '480px'])
   })

   it('makes a new Array field from the menu and repeats over it, one undo step', () => {
      render(buildExhibitorDocument({ noArray: true }), AROUND)
      click(find(`[data-repeat-choose="${CARDS_ID}"]`))
      click(row('newArray'))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const cards = findNode(stage.current, CARDS_ID)?.node
      expect(cards?.kind === 'repeat' && cards.array).toBe('items')
      expect(stage.current.press?.fields.find(field => field.key === 'items')).toMatchObject({ type: 'array', fields: [{ key: 'name', type: 'string' }] })
   })
})

describe('inserting a Repeat', () => {
   it('from the catalog card opens the array menu at its hairline; an array selects the first copy\'s text', () => {
      render(buildExhibitorDocument())
      const card = Array.from(find('[data-test-blocks-panel]').querySelectorAll('button')).find(button => button.textContent?.startsWith('Repeat'))
      if (card === undefined) throw new Error('no Repeat card')
      expect(card.textContent).toContain(t.typstCatalogRepeatInfo)
      click(card)
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const repeat = insertedRepeat()
      expect(repeat.array).toBeUndefined()
      expect(repeat.body).toHaveLength(1)
      expect(editing().selectedId).toBe(repeat.id)
      // The hairline is the document's, placed from the blocks the page already draws: the menu opens at it.
      expect(menuText()).toContain(t.typstRepeatForEach)
      land()
      click(row('array:exhibitors'))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND])
      expect(insertedRepeat().array).toBe('exhibitors')
      const paragraph = insertedRepeat().body[0]
      expect(editing().selectedId).toBe(paragraph.id)
      expect(editing().selectedCopy).toEqual([0])
      // Its text is typed on the page: typing starts at its end in that copy.
      expect(editing().textEditing).toEqual({ nodeId: paragraph.id, field: { kind: 'richText' }, copy: [0] })
      expect(editing().contentFocus).toBeNull()
   })

   it('from Insert below in a node\'s menu, inside no template', () => {
      render(buildExhibitorDocument())
      rightClick(find('[data-region-id="intro"]'), 100, 70)
      click(find('[data-menu-row-id="insertBelow"]'))
      expect(menuLevel(1)?.textContent).toContain('Repeat')
      click(find('[data-menu-row-id="insert:repeat"]'))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(stage.current.flow.map((node: FlowNode) => node.kind).slice(0, 4)).toEqual(['title', 'block', 'repeat', 'block'])
      expect(menuText()).toContain(t.typstRepeatForEach)
      expect(row('array:exhibitors')).toBeTruthy()
   })

   it('is refused inside a copy, its reason said', () => {
      render(buildExhibitorDocument())
      rightClick(region('card-stand', 1), COPY_LEFTS[1] + 20, 155)
      click(find('[data-menu-row-id="insertBelow"]'))
      const refused = find('[data-menu-row-id="insert:repeat"]')
      expect(refused.getAttribute('aria-disabled')).toBe('true')
      expect(refused.textContent).toContain(t.typstMenuInsideRepeat)
   })
})

describe('a drop on the copies', () => {
   it('lands in the template at the place it falls in the copy, and between copies at the template\'s end', () => {
      render(buildExhibitorDocument())
      const inCopy = catalogDropAt(stage.current, null, 'paragraph', COPY_LEFTS[2] + 70, 146, false)
      expect(inCopy?.kind).toBe('body')
      if (inCopy?.kind !== 'body') return
      expect(placeOfDrop(inCopy)).toEqual({ kind: 'body', parent: { kind: 'body', nodeId: CARDS_ID }, index: 1, replaces: null })
      expect(inCopy.line).toMatchObject({ left: COPY_LEFTS[2], right: COPY_LEFTS[2] + 150 })
      const between = catalogDropAt(stage.current, null, 'paragraph', COPY_LEFTS[1] - 6, 300, false)
      expect(between?.kind === 'body' && placeOfDrop(between)).toEqual({ kind: 'body', parent: { kind: 'body', nodeId: CARDS_ID }, index: 4, replaces: null })
      // A Repeat card over a copy keeps to the flow.
      expect(catalogDropAt(stage.current, null, 'repeat', COPY_LEFTS[2] + 70, 146, false)?.kind).toBe('flow')
   })
})

describe('the menu of a copy', () => {
   it('opens on a right-click in the copy under the pointer, its field outlined in that copy', () => {
      render(buildExhibitorDocument())
      const name = all('[data-mark-node-id="card-name"]').find(element => element.getAttribute('data-region-copy') === '2')
      if (name === undefined) throw new Error('no underline in copy 3')
      rightClick(name, COPY_LEFTS[2] + 40, 130)
      expect(editing().selectedId).toBe('card-name')
      expect(editing().selectedCopy).toEqual([2])
      expect(menuText()).toContain('exhibitors[].name')
      expect(find('[data-menu-target-mark="field"]').style.left).toBe(`${COPY_LEFTS[2] + 25}px`)
      expect(ringedCopies('card-name')).toEqual(['2'])
   })

   it('opens with Shift+F10 under the selected copy', () => {
      render(buildExhibitorDocument())
      click(region('card-stand', 2))
      keyDown(find('[data-typst-canvas]'), { key: 'F10', code: 'F10', shiftKey: true })
      const box = region('card-stand', 2).getBoundingClientRect()
      expect(menuLevel()?.style.left).toBe(`${box.left}px`)
      expect(menuLevel()?.style.top).toBe(`${box.bottom + 6}px`)
   })
})
