// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, createRef, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { historyCaretOf, restoreTextCaret, useTypstTextEditing, type EditedField, type TextCaretStore } from './useTypstTextEditing'
import { useTypstTextKeys } from './useTypstTextKeys'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { createPageHostStore } from '../lib/typst/pageHosts'
import { FIELD_CHIP_TEXT } from '../lib/inline'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { FramedCanvasPage } from '../molecules/FramedCanvasPage'
import { TypstCaret } from '../molecules/TypstCaret'
import { TypstTextInput } from '../molecules/TypstTextInput'
import { TypstTextSelection } from '../molecules/TypstTextSelection'
import type { ClickRegion, FieldGeometry, TypstPageDescriptor, TypstPreviewResult } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { FlowNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The press gestures of text typed on the page, over a stand-in canvas wired as TypstCanvasEditor wires them: the
// fixture's paragraph "Bonjour monde" printed on two lines of a page shown at 1 px per pt, "Bonjour " from x 60 in
// steps of 10 pt at the top 60, "monde" below it at the top 74, with a raw block beside that is not typed on the page.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }

const REGIONS: ClickRegion[] = [
   { id: 'paragraph', page: 0, x: 60, y: 60, width: 480, height: 30 },
   { id: 'raw', page: 0, x: 60, y: 130, width: 480, height: 80 },
]

const GEOMETRY: FieldGeometry[] = [{
   page:  0,
   node:  'paragraph',
   field: 'body',
   lines: [
      { top: 60, baseline: 70, height: 12, clusters: [...'Bonjour '].map((_, index) => [index, index + 1, 60 + index * 10, 10]) },
      { top: 74, baseline: 84, height: 12, clusters: [...'monde'].map((_, index) => [8 + index, 9 + index, 60 + index * 10, 10]) },
   ],
}]

/** What the stand-in canvas shows: the document it starts from, its regions and its text geometry. */
interface Scene {
   document: () => TypstDocument
   shown:    TypstPreviewResult
}

function sceneOf(document: () => TypstDocument, regions: ClickRegion[], geometry: FieldGeometry[]): Scene {
   return { document, shown: { ok: true, errors: [], warnings: [], clickMap: regions, pages: [PAGE], textGeometry: geometry } as TypstPreviewResult }
}

const PARAGRAPH_SCENE = sceneOf(buildTypstFixture, REGIONS, GEOMETRY)
let scene = PARAGRAPH_SCENE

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

// #############
// # THE STAGE #
// #############

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>

interface Stage {
   editing: TypstEditing | null
   store:   TextCaretStore | null
   field:   EditedField | null
}
const stage: Stage = { editing: null, store: null, field: null }

function Canvas() {
   const editing = useTypstEditing()
   const text = useTypstTextEditing({ scrollRef, mode: 'content', shownResult: scene.shown, shownDocument: editing.document })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys })
   const [hosts] = useState(createPageHostStore)
   useEffect(() => {
      stage.editing = editing
      stage.store = text.store
      stage.field = text.field
   })
   const field = text.field
   const page = createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         editing.document.masters[0].id,
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          scene.shown.clickMap,
      breakMarkers:     [],
      selectedId:       editing.selectedId,
      isTyping:         editing.textEditing !== null,
      onTextPress:      text.pressText,
      isTextRegion:     text.isTextRegion,
      textHosts:        hosts,
      onSelect:         regionId => { if (!text.takeClick()) editing.select(regionId, 0) },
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
   const input = createElement(TypstTextInput, { store: text.store, field, inputRef: text.inputRef, canvasRef: scrollRef, documentKey: 'tab' })
   const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => { textKeys(event) }
   const layers = field === null ? [] : [
      createElement(TypstTextSelection, { key: 'selection', store: text.store, field, hosts }),
      createElement(TypstCaret, { key: 'caret', store: text.store, field, hosts }),
   ]
   return createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onKeyDown }, input, ...layers, page)
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (_undoKind: string, operation: (document: TypstDocument) => OperationResult) => {
         const result = operation(document)
         setDocument(result.document)
         return result.touched
      },
      applyView: () => {},
      highlightDataFields: true,
      zoom: FIT_WIDTH,
      setZoom: () => {},
      showRulers: true,
      setShowRulers: () => {},
      showGuides: true,
      setShowGuides: () => {},
   }
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Canvas) })
}

function render(): void {
   act(() => root.render(createElement(Harness)))
}

function find(selector: string): HTMLElement {
   const element = document.body.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

/** A press of `count` clicks at a page point, and its click, on the region of a node (in one of its copies). */
function press(regionId: string, x: number, y: number, count = 1, init: MouseEventInit = {}, copy?: string): MouseEvent {
   const region = find(copy === undefined ? `[data-region-id="${regionId}"]` : `[data-region-id="${regionId}"][data-region-copy="${copy}"]`)
   const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, detail: count, clientX: x, clientY: y, ...init })
   act(() => { region.dispatchEvent(down) })
   act(() => { region.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: count, clientX: x, clientY: y })) })
   return down
}

function pointer(type: 'pointermove' | 'pointerup', x: number, y: number): void {
   // jsdom has no PointerEvent: a mouse event under its name carries the same client point.
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y })) })
}

function selection(): { anchor: number; offset: number } | null {
   const state = stage.store?.get() ?? null
   return state === null ? null : { anchor: state.selection.anchor, offset: state.selection.caret.offset }
}

function drawnSelection(): string[][] {
   return [...document.body.querySelectorAll<HTMLElement>('[data-text-selection]')].map(rect => [rect.style.left, rect.style.top, rect.style.width])
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path }, devicePixelRatio: 1 })
   // The page sits at the viewport's origin at 1 px per pt.
   vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.dataset.pageIndex === undefined ? new DOMRect(0, 0, 0, 0) : new DOMRect(0, 0, PAGE.widthPt, PAGE.heightPt)
   })
   scrollRef = createRef<HTMLDivElement>()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   scene = PARAGRAPH_SCENE
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   vi.restoreAllMocks()
})

// #########
// # TESTS #
// #########

describe('pressing text typed on the page', () => {
   it('starts typing at the character clicked, keeps the selection through its click, and holds the focus in the page input', () => {
      render()
      const down = press('paragraph', 93, 65)
      expect(down.defaultPrevented).toBe(true)
      expect(stage.editing?.textEditing).toEqual({ nodeId: 'paragraph', field: { kind: 'richText' }, copy: null })
      expect([stage.editing?.selectedId, stage.editing?.selectedPage]).toEqual(['paragraph', 0])
      expect(selection()).toEqual({ anchor: 3, offset: 3 })
      expect(find('[data-typst-caret]').style.left).toBe('90px')
      expect(document.activeElement?.hasAttribute('data-typst-text-input')).toBe(true)
      expect(find('[data-region-id="paragraph"]').className).toContain('cursor-text')
   })

   it('selects by a drag, clamped to the field past its last line', () => {
      render()
      press('paragraph', 93, 65)
      pointer('pointermove', 82, 80)
      expect(selection()).toEqual({ anchor: 3, offset: 10 })
      expect(drawnSelection()).toEqual([['90px', '60px', '50px'], ['60px', '74px', '20px']])
      pointer('pointermove', 300, 400)
      expect(selection()).toEqual({ anchor: 3, offset: 13 })
      pointer('pointermove', 300, 10)
      expect(selection()).toEqual({ anchor: 3, offset: 0 })
      pointer('pointerup', 300, 10)
      pointer('pointermove', 82, 80)
      expect(selection()).toEqual({ anchor: 3, offset: 0 })
   })

   it('selects a word on a double-click and the field on a triple-click', () => {
      render()
      press('paragraph', 72, 80, 2)
      expect(selection()).toEqual({ anchor: 8, offset: 13 })
      expect(drawnSelection()).toEqual([['60px', '74px', '50px']])
      press('paragraph', 72, 80, 3)
      expect(selection()).toEqual({ anchor: 0, offset: 13 })
      expect(find('[data-typst-caret]').dataset.caretLook).toBe('hidden')
   })

   it('extends from the anchor with a Shift press, and moves the caret with the keys', () => {
      render()
      press('paragraph', 93, 65)
      press('paragraph', 72, 80, 1, { shiftKey: true })
      expect(selection()).toEqual({ anchor: 3, offset: 9 })
      const input = find('[data-typst-text-input]')
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })) })
      expect(selection()).toEqual({ anchor: 3, offset: 3 })
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, ctrlKey: true, bubbles: true, cancelable: true })) })
      expect(selection()).toEqual({ anchor: 3, offset: 8 })
   })

   it('leaves a press on text not typed on the page to the page, which selects', () => {
      render()
      const down = press('raw', 100, 150)
      expect(down.defaultPrevented).toBe(false)
      expect(stage.editing?.textEditing).toBeNull()
      expect(stage.editing?.selectedId).toBe('raw')
      expect(find('[data-region-id="raw"]').className).not.toContain('cursor-text')
   })

   it('gives the focus back to the canvas when typing ends', () => {
      render()
      press('paragraph', 93, 65)
      act(() => { find('[data-typst-text-input]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
      expect(stage.editing?.textEditing).toBeNull()
      expect(document.activeElement).toBe(find('[data-typst-canvas]'))
   })
})

// ##########
// # COPIES #
// ##########

/** A line of text from x 60 in steps of 10 pt, its offsets from `start`. */
function textLine(text: string, top: number, start = 0): FieldGeometry['lines'][number] {
   return { top, baseline: top + 10, height: 12, clusters: [...text].map((_, index) => [start + index, start + index + 1, 60 + index * 10, 10]) }
}

function withFlow(...nodes: FlowNode[]): () => TypstDocument {
   return () => {
      const fixture = buildTypstFixture()
      return { ...fixture, press: { fields: [], samples: [] }, flow: [...fixture.flow, ...nodes] }
   }
}

// A Repeat over three items printing "Item " and the item's name in each copy, one under the other at the tops 300,
// 330 and 360.
const REPEAT_SCENE = sceneOf(
   withFlow({
      kind: 'repeat', id: 'repeat', array: 'items',
      body: [{ kind: 'block', id: 'repeat-text', type: 'p', richText: [{ text: 'Item ' }, { text: FIELD_CHIP_TEXT, field: 'name' }] }],
   }),
   [0, 1, 2].map(copy => ({ id: 'repeat-text', page: 0, x: 60, y: 300 + copy * 30, width: 480, height: 20, copy: [copy] })),
   [0, 1, 2].map(copy => ({ page: 0, node: 'repeat-text', field: 'body', copy: [copy], lines: [textLine(`Item ${FIELD_CHIP_TEXT}`, 300 + copy * 30)] })),
)

// A table whose second row repeats over three items: "Pen" at the top 410, then "Ink" at 430, 450 and 470, the
// repeated cell's lines under one entry with no copy, as a plain repeated row prints.
const ROW_SCENE = sceneOf(
   withFlow({ kind: 'block', id: 'lines', type: 'table', richRows: [[[{ text: 'Pen' }]], [[{ text: 'Ink' }]]], rowBindings: [{ row: 1, repeat: 'items' }] }),
   [{ id: 'lines', page: 0, x: 60, y: 400, width: 480, height: 90 }],
   [
      { page: 0, node: 'lines', field: 'cell:0:0', lines: [textLine('Pen', 410)] },
      { page: 0, node: 'lines', field: 'cell:1:0', lines: [textLine('Ink', 430), textLine('Ink', 450), textLine('Ink', 470)] },
   ],
)

function caretTop(): string {
   return find('[data-typst-caret]').style.top
}

function typeKey(character: string): void {
   const input = find('[data-typst-text-input]')
   act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: character, bubbles: true, cancelable: true })) })
   act(() => { input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: character, bubbles: true, cancelable: true })) })
   act(() => { input.dispatchEvent(new KeyboardEvent('keyup', { key: character, bubbles: true })) })
}

function runsOfNode(nodeId: string): { text: string; field?: string }[] {
   const node = stage.editing?.document.flow.flatMap(entry => (entry.kind === 'repeat' ? [entry, ...entry.body] : [entry])).find(entry => entry.id === nodeId)
   return node?.kind === 'block' ? (node.richText ?? []).map(run => ({ text: run.text, ...(run.field === undefined ? {} : { field: run.field }) })) : []
}

describe('typing in the copies of a repeat', () => {
   it('puts the caret in the copy clicked, types into the template beside its chip and keeps the caret in that copy', () => {
      scene = REPEAT_SCENE
      render()
      expect(press('repeat-text', 82, 365, 1, {}, '2').defaultPrevented).toBe(true)
      expect(stage.editing?.textEditing).toEqual({ nodeId: 'repeat-text', field: { kind: 'richText' }, copy: [2] })
      expect(stage.editing?.selectedCopy).toEqual([2])
      expect(selection()).toEqual({ anchor: 2, offset: 2 })
      expect([find('[data-typst-caret]').style.left, caretTop()]).toEqual(['80px', '360px'])
      typeKey('X')
      expect(runsOfNode('repeat-text')).toEqual([{ text: 'ItXem ' }, { text: FIELD_CHIP_TEXT, field: 'name' }])
      expect(stage.editing?.textEditing?.copy).toEqual([2])
      expect(selection()).toEqual({ anchor: 3, offset: 3 })
      expect(caretTop()).toBe('360px')
   })

   it('puts the caret an undo restores back in the copy it was typed in', () => {
      scene = REPEAT_SCENE
      render()
      press('repeat-text', 82, 365, 1, {}, '2')
      const field = stage.field
      if (field === null) throw new Error('no field')
      const caret = historyCaretOf(field, stage.store?.get() ?? null)
      press('repeat-text', 62, 305, 1, {}, '0')
      expect(caretTop()).toBe('300px')
      act(() => {
         stage.editing?.startEditing(caret.target)
         if (stage.store !== null) restoreTextCaret(stage.store, caret)
      })
      expect(stage.editing?.textEditing?.copy).toEqual([2])
      expect(stage.editing?.selectedCopy).toEqual([2])
      expect(caretTop()).toBe('360px')
   })

   it('types a repeated table row in the print clicked', () => {
      scene = ROW_SCENE
      render()
      expect(press('lines', 72, 455).defaultPrevented).toBe(true)
      expect(stage.editing?.textEditing).toEqual({ nodeId: 'lines', field: { kind: 'tableCell', row: 1, column: 0 }, copy: null, print: 1 })
      expect([selection(), caretTop()]).toEqual([{ anchor: 1, offset: 1 }, '450px'])
      typeKey('X')
      expect(stage.editing?.textEditing?.print).toBe(1)
      expect(caretTop()).toBe('450px')
      press('lines', 72, 415)
      expect(stage.editing?.textEditing).toEqual({ nodeId: 'lines', field: { kind: 'tableCell', row: 0, column: 0 }, copy: null })
      expect(caretTop()).toBe('410px')
   })
})
