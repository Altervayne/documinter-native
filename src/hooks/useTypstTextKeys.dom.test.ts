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
import { useTypstCanvasKeys } from './useTypstCanvasKeys'
import { useTypstCanvasMenu } from './useTypstCanvasMenu'
import { useTypstDeleteKey } from './useTypstDeleteKey'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstTemplateCanvas } from './useTypstTemplateCanvas'
import { useTypstTextKeys } from './useTypstTextKeys'
import { PAGE_TEXT_INPUT_ATTRIBUTE } from '../lib/typst/canvasShortcuts'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { findNode } from '../lib/typst/model/nodeIndex'
import { FramedCanvasPage } from '../molecules/FramedCanvasPage'
import { TypstCanvasMenus } from '../organisms/TypstCanvasMenus'
import type { TypstShellMenus } from '../contexts/typstShell'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { OperationResult, TypstDocument } from '../lib/typst/model/types'

// The keys of the Typst page while text is typed on it, over a stand-in canvas wired as TypstCanvasEditor wires its
// keys: the typing keys first, then the canvas shortcuts and Delete, with the template mode's own Escape around them.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }

const REGIONS: ClickRegion[] = [
   { id: 'paragraph', page: 0, x: 60, y: 60, width: 480, height: 30 },
   { id: 'cell-text', page: 0, x: 300, y: 100, width: 240, height: 20 },
   { id: 'table', page: 0, x: 60, y: 130, width: 480, height: 80 },
   { id: 'stamp-text', page: 0, x: 400, y: 20, width: 100, height: 20 },
   { id: 'raw', page: 0, x: 60, y: 230, width: 480, height: 30 },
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

// #############
// # THE STAGE #
// #############

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>

interface Stage {
   current: TypstDocument
   commits: string[]
   editing: TypstEditing | null
}
const stage: Stage = { current: buildTypstFixture(), commits: [], editing: null }

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0) return []
   stage.commits.push(undoKind)
   stage.current = result.document
   show(result.document)
   return result.touched
}

function Canvas() {
   const editing = useTypstEditing()
   const canvasMenu = useTypstCanvasMenu({
      scrollRef,
      isEnabled:    true,
      isBusy:       false,
      onEmptyClick: () => editing.select(null),
      drawn:        { document: editing.document, clickMap: REGIONS, atomBoxes: [] },
      itemCount:    () => 0,
      candidatesOf: () => null,
   })
   useEffect(() => { stage.editing = editing })
   const master = editing.document.masters[0]
   useTypstTemplateCanvas({ canvasRef: scrollRef, drawnDocument: editing.document, pages: [PAGE], regions: REGIONS, pageMasters: [master] })
   const textKeys = useTypstTextKeys({ scrollRef })
   const canvasKeys = useTypstCanvasKeys({ scrollRef, canvasMenu, isBusy: false })
   const handleDeleteKey = useTypstDeleteKey(editing.select)
   const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
      if (textKeys(event)) return
      if (!canvasKeys(event)) handleDeleteKey(event)
   }
   const page = createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         master.id,
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          REGIONS,
      breakMarkers:     [],
      selectedId:       editing.selectedId,
      isTyping:         editing.textEditing !== null,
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
   })
   const column = createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onKeyDown: handleKeyDown }, page)
   return createElement('div', null, column, createElement(TypstCanvasMenus, { canvasMenu, zoomPercent: 100, onAddGuide: () => {} }))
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
   const ruleBuilder = { request: null, visibilityPicker: null, focusedCell: null, openRule: () => {}, openVisibilityPicker: () => {} } as unknown as RuleBuilder
   return createElement(RuleBuilderContext.Provider, { value: ruleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(Canvas) }) }) })
}

function render(): void {
   stage.current = buildTypstFixture()
   stage.commits = []
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, menus, children: createElement(Harness) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

function find(selector: string): HTMLElement {
   const element = document.body.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

function canvas(): HTMLElement {
   return find('[data-typst-canvas]')
}

function keyDown(target: Element, init: KeyboardEventInit): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { target.dispatchEvent(event) })
   return event
}

function paragraphText(): string {
   const node = findNode(stage.current, 'paragraph')?.node
   return node?.kind === 'block' ? (node.richText ?? []).map(run => run.text).join('') : ''
}

function clickRegion(nodeId: string): void {
   act(() => find(`[data-region-id="${nodeId}"]`).click())
}

/** An input inside the canvas, the page's own text input when `isPageInput`, else another one. */
function inputOnCanvas(isPageInput: boolean): HTMLTextAreaElement {
   const input = document.createElement('textarea')
   if (isPageInput) input.setAttribute(PAGE_TEXT_INPUT_ATTRIBUTE, '')
   canvas().appendChild(input)
   return input
}

function historyInput(target: Element, inputType: string): InputEvent {
   const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType })
   target.dispatchEvent(event)
   return event
}

const TYPING_RING = 'shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent-fill)_45%,transparent)]'
const SELECTED_RING = 'shadow-[inset_0_0_0_2px_var(--color-accent-fill)]'

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   // jsdom scrolls nothing; the menu from the keys scrolls the selection into view first.
   Object.assign(HTMLElement.prototype, { scrollTo: () => {} })
   vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 0, 0))
   localStorage.clear()
   scrollRef = createRef<HTMLDivElement>()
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

describe('the three states of text on the page', () => {
   it('starts typing in a selected paragraph with Enter, its ring a hairline, and Escape climbs back to selected, then to nothing', () => {
      render()
      clickRegion('paragraph')
      expect(find('[data-region-id="paragraph"]').className).toContain(SELECTED_RING)
      expect(keyDown(canvas(), { key: 'Enter', code: 'Enter' }).defaultPrevented).toBe(true)
      expect(editing().textEditing).toEqual({ nodeId: 'paragraph', field: { kind: 'richText' }, copy: null })
      expect(find('[data-region-id="paragraph"]').className).toContain(TYPING_RING)
      expect(find('[data-region-id="paragraph"]').className).not.toContain(SELECTED_RING)
      expect(keyDown(canvas(), { key: 'Escape' }).defaultPrevented).toBe(true)
      expect([editing().selectedId, editing().textEditing]).toEqual(['paragraph', null])
      expect(find('[data-region-id="paragraph"]').className).toContain(SELECTED_RING)
      keyDown(canvas(), { key: 'Escape' })
      expect(editing().selectedId).toBeNull()
      expect(stage.commits).toEqual([])
   })

   it('starts typing with a key that types a character, P and Shift included, and with nothing selected does nothing', () => {
      render()
      for (const init of [{ key: 'a', code: 'KeyA' }, { key: 'P', code: 'KeyP', shiftKey: true }, { key: 'p', code: 'KeyP' }, { key: ' ', code: 'Space' }]) {
         clickRegion('paragraph')
         expect(keyDown(canvas(), init).defaultPrevented, init.key).toBe(true)
         expect(editing().textEditing?.nodeId, init.key).toBe('paragraph')
         expect(editing().pen).toBe('off')
         keyDown(canvas(), { key: 'Escape' })
         keyDown(canvas(), { key: 'Escape' })
      }
      expect(keyDown(canvas(), { key: 'a', code: 'KeyA' }).defaultPrevented).toBe(false)
      expect(editing().textEditing).toBeNull()
   })

   it('adds the key that starts typing at the end of the selected block, as typing', () => {
      render()
      const before = paragraphText()
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'a', code: 'KeyA' })
      expect(paragraphText()).toBe(`${before}a`)
      expect(stage.commits).toEqual(['typst-text:paragraph:richText'])
      keyDown(canvas(), { key: 'Escape' })
      keyDown(canvas(), { key: 'p', code: 'KeyP' })
      expect(paragraphText()).toBe(`${before}ap`)
   })

   it('starts typing at the start of a table\'s first cell with Enter', () => {
      render()
      clickRegion('table')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      expect([editing().editor, editing().textEditing]).toEqual([null, { nodeId: 'table', field: { kind: 'tableHeader', column: 0 }, copy: null }])
      expect(editing().textCaret?.get()?.selection).toEqual({ anchor: 0, caret: { offset: 0, prefersEnd: false, goalX: null } })
   })

   it('opens the window with Enter on text not typed on the page; a letter there does nothing', () => {
      render()
      clickRegion('raw')
      expect(keyDown(canvas(), { key: 'a', code: 'KeyA' }).defaultPrevented).toBe(false)
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      expect([editing().editor?.nodeId, editing().textEditing]).toEqual(['raw', null])
   })
})

describe('the keys while typing', () => {
   it('stands the canvas keys and Delete down: no step, no copy, no move, no pen, no window', () => {
      render()
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      for (const init of [
         { key: 'Delete' }, { key: 'Backspace' }, { key: 'd', code: 'KeyD', ctrlKey: true }, { key: 'ArrowDown', altKey: true },
         { key: 'ArrowUp', ctrlKey: true }, { key: 'p', code: 'KeyP' }, { key: 'Enter', code: 'Enter' },
      ]) {
         keyDown(canvas(), init)
      }
      expect(stage.commits).toEqual([])
      expect(findNode(stage.current, 'paragraph')).not.toBeNull()
      expect([editing().pen, editing().editor, editing().textEditing?.nodeId]).toEqual(['off', null, 'paragraph'])
   })

   it('still opens the menu with Shift+F10', () => {
      render()
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      expect(keyDown(canvas(), { key: 'F10', code: 'F10', shiftKey: true }).defaultPrevented).toBe(true)
      expect(document.body.querySelector('[data-context-menu]')).not.toBeNull()
   })

   it('opens the menu with Shift+F10 from the page\'s own text input, and with no other key from it', () => {
      render()
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      const pageInput = inputOnCanvas(true)
      keyDown(pageInput, { key: 'd', code: 'KeyD', ctrlKey: true })
      expect(stage.commits).toEqual([])
      expect(keyDown(pageInput, { key: 'F10', code: 'F10', shiftKey: true }).defaultPrevented).toBe(true)
      expect(document.body.querySelector('[data-context-menu]')).not.toBeNull()
   })

   it('leaves the keys of an input it does not own alone: Escape and Delete there keep typing on', () => {
      render()
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      const other = inputOnCanvas(false)
      expect(keyDown(other, { key: 'Escape' }).defaultPrevented).toBe(false)
      keyDown(other, { key: 'Delete' })
      expect(editing().textEditing?.nodeId).toBe('paragraph')
      expect(stage.commits).toEqual([])
   })

   it('takes the keys of the page\'s own text input: Escape there stops typing', () => {
      render()
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      keyDown(inputOnCanvas(true), { key: 'Escape' })
      expect([editing().selectedId, editing().textEditing]).toEqual(['paragraph', null])
   })

   it('refuses the input history of the page\'s own text input while typing, and of no other input', () => {
      render()
      const pageInput = inputOnCanvas(true)
      const other = inputOnCanvas(false)
      expect(historyInput(pageInput, 'historyUndo').defaultPrevented).toBe(false)
      clickRegion('paragraph')
      keyDown(canvas(), { key: 'Enter', code: 'Enter' })
      expect(historyInput(pageInput, 'historyUndo').defaultPrevented).toBe(true)
      expect(historyInput(pageInput, 'historyRedo').defaultPrevented).toBe(true)
      expect(historyInput(pageInput, 'insertText').defaultPrevented).toBe(false)
      expect(historyInput(other, 'historyUndo').defaultPrevented).toBe(false)
   })
})

describe('Escape in template mode', () => {
   it('lets the selection go first, then leaves the page template', () => {
      render()
      act(() => editing().enterTemplate('master-main', 'stamp-text', 0))
      keyDown(canvas(), { key: 'Escape' })
      expect([editing().templateMode, editing().selectedId]).toEqual(['master-main', null])
      keyDown(canvas(), { key: 'Escape' })
      expect(editing().templateMode).toBeNull()
   })
})
