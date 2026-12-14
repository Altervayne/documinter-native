// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, createRef, useEffect, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { geometryKeyOf } from '../lib/typst/pageTextField'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstFieldCrossing } from './useTypstFieldCrossing'
import { fieldPagesWanted, noteCrossingPage, noteFieldPagesWalked, onFieldPagesMissing } from '../lib/typst/fieldPages'
import { textCaretView, useTypstTextEditing, type TypstTextEditingControls } from './useTypstTextEditing'
import { useTypstTextKeys } from './useTypstTextKeys'
import type { CatalogDensity } from '../lib/typst/blockKinds'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { FieldGeometry, TypstPreviewResult } from '../lib/typst/compilePreview'
import type { TextFieldRef } from '../lib/typst/model/textEdits'
import type { FlowNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The arrows at a field's edge, Tab by density level and the arrows off a selected image, over the real typing hooks:
// the editing state, the caret store and the text keys, with a shown compile whose geometry is written by hand.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// #########
// # STAGE #
// #########

const NONE: [] = []

function paragraph(id: string, text: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text }] }
}

function documentAt(density: CatalogDensity): TypstDocument {
   const fixture = buildTypstFixture()
   return {
      ...fixture,
      // The fixture's stamp text is typable page item text; these tests walk the flow's fields.
      masters: fixture.masters.map(master => ({ ...master, items: [] })),
      ...(density === 'standard' ? {} : { density }),
      flow: [
         paragraph('first', 'Hello world'),
         { kind: 'block', id: 'pic', type: 'image', asset: 'a1abfd410973b0111c215baa879b9edc' },
         paragraph('second', 'Next one'),
         paragraph('third', 'Far page'),
         { kind: 'block', id: 'client', type: 'p', richText: [{ text: 'Acme' }], slot: { label: 'Client', placeholder: '' } },
      ],
   }
}

/** A field's lines: each a [start, end] range of offsets, one cluster per character, 5 points wide from x 10. */
function printed(document: TypstDocument, node: string, page: number, top: number, lines: [number, number][]): FieldGeometry {
   const key = geometryKeyOf(document, node, { kind: 'richText' })
   if (key === null) throw new Error(node)
   return {
      page, node, field: key,
      lines: lines.map(([start, end], index) => ({
         top: top + index * 12, baseline: top + index * 12 + 8, height: 10,
         clusters: Array.from({ length: end - start }, (_, at) => [start + at, start + at + 1, 10 + at * 5, 5] as [number, number, number, number]),
      })),
   }
}

function resultOf(document: TypstDocument): TypstPreviewResult {
   return {
      ok: true, pages: NONE, errors: NONE, warnings: NONE, clickMap: NONE,
      textGeometry: [
         printed(document, 'first', 0, 10, [[0, 11]]),
         printed(document, 'second', 0, 40, [[0, 5], [5, 8]]),
         printed(document, 'third', 1, 10, [[0, 8]]),
         printed(document, 'client', 1, 40, [[0, 4]]),
      ],
   }
}

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>
const stage: { editing: TypstEditing | null; text: TypstTextEditingControls | null } = { editing: null, text: null }

/** The shown compile as F3 sends it: the fields of page 0 alone, page 1 known by its node boxes. */
function nearResultOf(document: TypstDocument): TypstPreviewResult {
   const full = resultOf(document)
   return {
      ...full,
      clickMap:     [{ id: 'third', page: 1, x: 10, y: 600, width: 300, height: 14 }, { id: 'client', page: 1, x: 10, y: 640, width: 300, height: 14 }],
      textGeometry: full.textGeometry?.filter(entry => entry.page === 0),
   }
}

interface SurfaceProps {
   document:     TypstDocument
   shownResult?: TypstPreviewResult
   mode?:        CanvasMode
}

function Surface({ document, shownResult = resultOf(document), mode = 'content' }: SurfaceProps) {
   const editing = useTypstEditing()
   const text = useTypstTextEditing({ scrollRef, mode, shownResult, shownDocument: document })
   const crossKeys = useTypstFieldCrossing({ text, mode, shownResult, shownDocument: document, documentKey: 'tab' })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys, crossKeys })
   useEffect(() => {
      stage.editing = editing
      stage.text = text
   })
   return createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => { textKeys(event) } })
}

function Harness({ document, shownResult, mode }: SurfaceProps) {
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (_kind: string, _operation: (document: TypstDocument) => OperationResult) => [],
      applyView: () => {},
      highlightDataFields: true,
      zoom: FIT_WIDTH,
      setZoom: () => {},
      showRulers: true,
      setShowRulers: () => {},
      showGuides: true,
      setShowGuides: () => {},
   }
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Surface, { document, shownResult, mode }) })
}

function mount(density: CatalogDensity): void {
   act(() => root.render(createElement(Harness, { document: documentAt(density) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

function caret(): { offset: number; anchor: number; page: number; goalX: number | null } {
   const state = stage.text?.store.get()
   if (state === null || state === undefined) throw new Error('no caret')
   return { offset: state.selection.caret.offset, anchor: state.selection.anchor, page: state.page, goalX: state.selection.caret.goalX }
}

function startTyping(nodeId: string, offset?: number): void {
   act(() => editing().startEditing({ nodeId, field: { kind: 'richText' }, copy: null }))
   if (offset !== undefined) {
      const target = { nodeId, field: { kind: 'richText' } as const, copy: null }
      act(() => stage.text?.store.set({ target, selection: { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
   }
}

function press(init: KeyboardEventInit): KeyboardEvent {
   const surface = document.querySelector('[data-typst-canvas]')
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { surface?.dispatchEvent(event) })
   return event
}

function typedIn(): string | undefined {
   return editing().textEditing?.nodeId
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   scrollRef = createRef<HTMLDivElement>()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   stage.editing = null
   stage.text = null
   noteCrossingPage('tab', null)
   noteFieldPagesWalked('tab', new Set())
})

// #########
// # TESTS #
// #########

describe('an arrow at the edge of a field', () => {
   it('goes on with Right at the end and Left at the start, an image on the way selected and the next arrow past it', () => {
      mount('standard')
      startTyping('first')
      expect(press({ key: 'ArrowRight' }).defaultPrevented).toBe(true)
      expect([editing().selectedId, typedIn()]).toEqual(['pic', undefined])
      press({ key: 'ArrowRight' })
      expect([typedIn(), caret().offset]).toEqual(['second', 0])
      press({ key: 'ArrowLeft' })
      expect([editing().selectedId, typedIn()]).toEqual(['pic', undefined])
      press({ key: 'ArrowLeft' })
      expect([typedIn(), caret().offset]).toEqual(['first', 11])
   })

   it('moves inside a field first, and at the first or last field of the document only takes the key', () => {
      mount('standard')
      startTyping('first', 3)
      press({ key: 'ArrowLeft' })
      expect([typedIn(), caret().offset]).toEqual(['first', 2])
      startTyping('first', 0)
      expect(press({ key: 'ArrowLeft' }).defaultPrevented).toBe(true)
      expect([typedIn(), caret().offset]).toEqual(['first', 0])
      startTyping('client', 4)
      press({ key: 'ArrowDown' })
      expect([typedIn(), caret().offset]).toEqual(['client', 4])
   })

   it('goes to another page, and Down lands on the next field\'s first line at the remembered x', () => {
      mount('standard')
      startTyping('second', 8)
      press({ key: 'ArrowDown' })
      expect(typedIn()).toBe('third')
      expect(caret()).toMatchObject({ page: 1, offset: 3, goalX: 25 })
      press({ key: 'ArrowUp' })
      expect(typedIn()).toBe('second')
      expect(caret()).toMatchObject({ page: 0 })
   })

   it('lands Up on the previous field\'s last line at the carried x', () => {
      mount('standard')
      startTyping('third', 0)
      press({ key: 'ArrowUp' })
      expect(typedIn()).toBe('second')
      expect(caret()).toMatchObject({ offset: 5, goalX: 10, page: 0 })
   })

   it('keeps the goal x over a run of Up and Down, inside a field, across fields and onto the next page, until a horizontal move', () => {
      mount('standard')
      startTyping('first', 2)
      press({ key: 'ArrowDown' })
      expect([typedIn(), caret().offset, caret().goalX]).toEqual(['second', 2, 20])
      press({ key: 'ArrowDown' })
      expect([typedIn(), caret().offset, caret().goalX]).toEqual(['second', 7, 20])
      press({ key: 'ArrowDown' })
      expect([typedIn(), caret().offset, caret().goalX, caret().page]).toEqual(['third', 2, 20, 1])
      press({ key: 'ArrowRight' })
      expect([caret().offset, caret().goalX]).toEqual([3, null])
      press({ key: 'ArrowUp' })
      expect([typedIn(), caret().offset, caret().goalX]).toEqual(['second', 8, 25])
   })

   it('leaves Shift to extend the selection inside the field', () => {
      mount('standard')
      startTyping('first', 11)
      press({ key: 'ArrowRight', shiftKey: true })
      expect([typedIn(), caret().offset, caret().anchor]).toEqual(['first', 11, 11])
   })
})

describe('Tab', () => {
   it('goes to the next field in Focused with the caret at its start, and Shift+Tab back, an image skipped', () => {
      mount('focused')
      startTyping('first', 4)
      expect(press({ key: 'Tab' }).defaultPrevented).toBe(true)
      expect([typedIn(), caret().offset, caret().anchor]).toEqual(['second', 0, 0])
      press({ key: 'Tab', shiftKey: true })
      expect([typedIn(), caret().offset]).toEqual(['first', 0])
   })

   it('selects the text of a slot it lands in, and wraps from the last field to the first', () => {
      mount('focused')
      startTyping('third', 0)
      press({ key: 'Tab' })
      expect([typedIn(), caret().anchor, caret().offset]).toEqual(['client', 0, 4])
      press({ key: 'Tab' })
      expect([typedIn(), caret().offset]).toEqual(['first', 0])
      press({ key: 'Tab', shiftKey: true })
      expect([typedIn(), caret().anchor, caret().offset]).toEqual(['client', 0, 4])
   })

   it('does nothing in a paragraph in Standard and Pro, yet keeps the key from the page', () => {
      for (const level of ['standard', 'pro'] as const) {
         mount(level)
         startTyping('first', 4)
         expect(press({ key: 'Tab' }).defaultPrevented, level).toBe(true)
         expect([typedIn(), caret().offset], level).toEqual(['first', 4])
         act(() => root.render(null))
      }
   })

   it('goes slot to slot in Standard, and a lone slot selects its own text again', () => {
      mount('standard')
      startTyping('client', 1)
      press({ key: 'Tab' })
      expect([typedIn(), caret().anchor, caret().offset]).toEqual(['client', 0, 4])
   })
})

describe('crossing to a field on a page the shown compile did not walk', () => {
   /** Page 1 below a 400 px high view, at a scale of one: its frame starts 1000 px down the canvas. */
   function layOutPages(): { scrollTo: ReturnType<typeof vi.fn> } {
      const scroller = scrollRef.current
      if (scroller === null) throw new Error('no canvas')
      const page = document.createElement('div')
      page.dataset.pageIndex = '1'
      page.dataset.pageWidthPt = '600'
      scroller.appendChild(page)
      const scrollTo = vi.fn()
      Object.assign(scroller, { scrollTo })
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 400 })
      Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 600 })
      scroller.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400)
      page.getBoundingClientRect = () => new DOMRect(0, 1000, 600, 800)
      return { scrollTo }
   }

   function mountNear(): TypstDocument {
      const shown = documentAt('focused')
      act(() => root.render(createElement(Harness, { document: shown, shownResult: nearResultOf(shown) })))
      return shown
   }

   it('enters it by Tab, asks for its page, scrolls it into view, and lands the caret once its fields come', async () => {
      const shown = mountNear()
      const { scrollTo } = layOutPages()
      const missing = vi.fn<(documentKey: string) => void>()
      const unsubscribe = onFieldPagesMissing(missing)
      startTyping('second', 2)
      press({ key: 'Tab' })
      expect([typedIn(), caret().page, caret().offset]).toEqual(['third', 1, 0])
      expect(fieldPagesWanted('tab', null)).toContain(1)
      await act(async () => { await Promise.resolve() })
      expect(missing).toHaveBeenCalledWith('tab')
      unsubscribe()
      // The node box 14 px high at y 600 of page 1 comes to the middle of the view: 1000 + 600 - (400 - 14) / 2.
      expect(scrollTo).toHaveBeenCalledWith({ top: 1407, left: 0, behavior: 'smooth' })
      const field = stage.text?.field
      expect(field === null || field === undefined ? null : textCaretView(field, stage.text?.store.get() ?? null).caret).toBeNull()
      act(() => root.render(createElement(Harness, { document: shown, shownResult: resultOf(shown) })))
      const landed = stage.text?.field
      if (landed === null || landed === undefined) throw new Error('no field')
      expect(textCaretView(landed, stage.text?.store.get() ?? null).caret).toMatchObject({ page: 1, x: 10, top: 10 })
   })

   it('enters it by an arrow at the edge of the last walked field', () => {
      mountNear()
      layOutPages()
      startTyping('second', 8)
      press({ key: 'ArrowRight' })
      expect([typedIn(), caret().page]).toEqual(['third', 1])
      expect(fieldPagesWanted('tab', null)).toContain(1)
   })

   it('leaves the scroll alone for a field already in view', () => {
      mount('focused')
      const { scrollTo } = layOutPages()
      const page = scrollRef.current?.querySelector<HTMLElement>('[data-page-index="1"]')
      if (page !== null && page !== undefined) page.getBoundingClientRect = () => new DOMRect(0, 0, 600, 800)
      startTyping('second', 2)
      press({ key: 'Tab' })
      expect(typedIn()).toBe('third')
      expect(scrollTo).not.toHaveBeenCalled()
      expect(fieldPagesWanted('tab', null)).not.toContain(1)
   })
})

// #########
// # TABLE #
// #########

describe('the cells of a table', () => {
   const SLOT: FlowNode = { kind: 'block', id: 'after-slot', type: 'p', richText: [{ text: 'Done' }], slot: { label: 'Done', placeholder: '' } }

   function tableDocumentAt(density: CatalogDensity): TypstDocument {
      return {
         ...buildTypstFixture(),
         ...(density === 'standard' ? {} : { density }),
         flow: [
            paragraph('lead', 'Lead'),
            {
               kind: 'block', id: 'grid', type: 'table',
               richHeaders: [[{ text: 'Item' }], [{ text: 'Price' }]],
               richRows: [[[{ text: 'Pen' }], [{ text: 'Two euros' }]]],
            },
            paragraph('tail', 'Tail'),
            SLOT,
         ],
      }
   }

   /** A one line field of the table at `left`, one cluster per character, 5 points wide. */
   function cellLine(document: TypstDocument, field: TextFieldRef, text: string, top: number, left: number): FieldGeometry {
      const key = geometryKeyOf(document, 'grid', field)
      if (key === null) throw new Error('no key')
      return {
         page: 0, node: 'grid', field: key,
         lines: [{ top, baseline: top + 8, height: 10, clusters: [...text].map((_, at) => [at, at + 1, left + at * 5, 5] as [number, number, number, number]) }],
      }
   }

   function tableResultOf(document: TypstDocument): TypstPreviewResult {
      return {
         ok: true, pages: NONE, errors: NONE, warnings: NONE, clickMap: NONE,
         textGeometry: [
            printed(document, 'lead', 0, 10, [[0, 4]]),
            cellLine(document, { kind: 'tableHeader', column: 0 }, 'Item', 40, 10),
            cellLine(document, { kind: 'tableHeader', column: 1 }, 'Price', 40.3, 110),
            cellLine(document, { kind: 'tableCell', row: 0, column: 0 }, 'Pen', 60, 10),
            cellLine(document, { kind: 'tableCell', row: 0, column: 1 }, 'Two euros', 60, 110),
            printed(document, 'tail', 0, 90, [[0, 4]]),
         ],
      }
   }

   function mountTable(density: CatalogDensity): void {
      const shown = tableDocumentAt(density)
      act(() => root.render(createElement(Harness, { document: shown, shownResult: tableResultOf(shown) })))
   }

   function startInCell(field: TextFieldRef, offset: number): void {
      const target = { nodeId: 'grid', field, copy: null }
      act(() => editing().startEditing(target))
      act(() => stage.text?.store.set({ target, selection: { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
   }

   function inField(): { nodeId: string; field: TextFieldRef } | null {
      const target = editing().textEditing
      return target === null ? null : { nodeId: target.nodeId, field: target.field }
   }

   it('tabs through the header cells then the body cells row by row, each landing with its text selected, then out of the table', () => {
      mountTable('focused')
      startTyping('lead', 1)
      press({ key: 'Tab' })
      expect([inField(), caret().anchor, caret().offset]).toEqual([{ nodeId: 'grid', field: { kind: 'tableHeader', column: 0 } }, 0, 4])
      press({ key: 'Tab' })
      expect(inField()?.field).toEqual({ kind: 'tableHeader', column: 1 })
      press({ key: 'Tab' })
      expect(inField()?.field).toEqual({ kind: 'tableCell', row: 0, column: 0 })
      press({ key: 'Tab' })
      expect([inField()?.field, caret().anchor, caret().offset]).toEqual([{ kind: 'tableCell', row: 0, column: 1 }, 0, 9])
      press({ key: 'Tab' })
      expect([typedIn(), caret().offset]).toEqual(['tail', 0])
      press({ key: 'Tab', shiftKey: true })
      expect(inField()?.field).toEqual({ kind: 'tableCell', row: 0, column: 1 })
      press({ key: 'Tab', shiftKey: true })
      press({ key: 'Tab', shiftKey: true })
      expect(inField()?.field).toEqual({ kind: 'tableHeader', column: 1 })
   })

   it('tabs from cell to cell in Standard and Pro, and on to the next slot after the last cell', () => {
      for (const level of ['standard', 'pro'] as const) {
         mountTable(level)
         startInCell({ kind: 'tableHeader', column: 1 }, 2)
         press({ key: 'Tab' })
         expect(inField()?.field, level).toEqual({ kind: 'tableCell', row: 0, column: 0 })
         startInCell({ kind: 'tableCell', row: 0, column: 1 }, 2)
         press({ key: 'Tab' })
         expect(typedIn(), level).toBe('after-slot')
         // Back from a slot goes slot to slot: the cells are in the Tab order only while the caret is in their table.
         press({ key: 'Tab', shiftKey: true })
         expect(typedIn(), level).toBe('after-slot')
         act(() => root.render(null))
      }
   })

   it('crosses to the neighbouring cell with an arrow at the cell edge, in reading order, and out of the table at its ends', () => {
      mountTable('standard')
      startInCell({ kind: 'tableHeader', column: 0 }, 4)
      press({ key: 'ArrowRight' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableHeader', column: 1 }, 0])
      press({ key: 'ArrowLeft' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableHeader', column: 0 }, 4])
      startInCell({ kind: 'tableCell', row: 0, column: 1 }, 9)
      press({ key: 'ArrowRight' })
      expect([typedIn(), caret().offset]).toEqual(['tail', 0])
      press({ key: 'ArrowLeft' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableCell', row: 0, column: 1 }, 9])
      startInCell({ kind: 'tableHeader', column: 0 }, 0)
      press({ key: 'ArrowLeft' })
      expect([typedIn(), caret().offset]).toEqual(['lead', 4])
   })

   it('goes Down to the cell below in the same column, then to the field under the table, and Up back into the column', () => {
      mountTable('standard')
      startInCell({ kind: 'tableHeader', column: 1 }, 2)
      press({ key: 'ArrowDown' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableCell', row: 0, column: 1 }, 2])
      press({ key: 'ArrowDown' })
      expect([typedIn(), caret().offset]).toEqual(['tail', 4])
      press({ key: 'ArrowUp' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableCell', row: 0, column: 1 }, 2])
      press({ key: 'ArrowUp' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableHeader', column: 1 }, 2])
      press({ key: 'ArrowUp' })
      expect([typedIn(), caret().offset]).toEqual(['lead', 4])
   })

   it('continues the column on the next page when the table breaks there', () => {
      const shown: TypstDocument = {
         ...tableDocumentAt('standard'),
         flow: [{
            kind: 'block', id: 'grid', type: 'table',
            richHeaders: [[{ text: 'Item' }], [{ text: 'Price' }]],
            richRows: [[[{ text: 'Pen' }], [{ text: 'Two euros' }]], [[{ text: 'Ink' }], [{ text: 'Five' }]]],
         }],
      }
      const lines = [
         cellLine(shown, { kind: 'tableCell', row: 0, column: 0 }, 'Pen', 760, 10),
         cellLine(shown, { kind: 'tableCell', row: 0, column: 1 }, 'Two euros', 760, 110),
         { ...cellLine(shown, { kind: 'tableCell', row: 1, column: 0 }, 'Ink', 20, 10), page: 1 },
         { ...cellLine(shown, { kind: 'tableCell', row: 1, column: 1 }, 'Five', 20, 110), page: 1 },
      ]
      act(() => root.render(createElement(Harness, { document: shown, shownResult: { ok: true, pages: NONE, errors: NONE, warnings: NONE, clickMap: NONE, textGeometry: lines } })))
      startInCell({ kind: 'tableCell', row: 0, column: 1 }, 1)
      press({ key: 'ArrowDown' })
      expect([inField()?.field, caret().offset, caret().page]).toEqual([{ kind: 'tableCell', row: 1, column: 1 }, 1, 1])
      press({ key: 'ArrowUp' })
      expect([inField()?.field, caret().page]).toEqual([{ kind: 'tableCell', row: 0, column: 1 }, 0])
   })

   it('moves inside a cell first', () => {
      mountTable('standard')
      startInCell({ kind: 'tableCell', row: 0, column: 0 }, 1)
      press({ key: 'ArrowRight' })
      expect([inField()?.field, caret().offset]).toEqual([{ kind: 'tableCell', row: 0, column: 0 }, 2])
   })
})

describe('the copies of a repeat', () => {
   /** A Repeat over two items, each copy printing "Item" then "Note", after the first paragraph. */
   function repeatDocument(): TypstDocument {
      const fixture = buildTypstFixture()
      return {
         ...fixture,
         density: 'focused',
         flow:    [paragraph('first', 'Hello world'), { kind: 'repeat', id: 'repeat', array: 'items', body: [paragraph('item', 'Item'), paragraph('note', 'Note')] }],
      }
   }

   function repeatResult(document: TypstDocument): TypstPreviewResult {
      return {
         ok: true, pages: NONE, errors: NONE, warnings: NONE, clickMap: NONE,
         textGeometry: [
            printed(document, 'first', 0, 10, [[0, 11]]),
            { ...printed(document, 'item', 0, 40, [[0, 4]]), copy: [0] },
            { ...printed(document, 'note', 0, 60, [[0, 4]]), copy: [0] },
            { ...printed(document, 'item', 0, 80, [[0, 4]]), copy: [1] },
            { ...printed(document, 'note', 0, 100, [[0, 4]]), copy: [1] },
         ],
      }
   }

   function typeIn(nodeId: string, copy: number[], offset: number): void {
      const target = { nodeId, field: { kind: 'richText' } as const, copy }
      act(() => editing().startEditing(target))
      act(() => stage.text?.store.set({ target, selection: { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
   }

   function place(): [string | undefined, readonly number[] | null | undefined] {
      return [typedIn(), editing().textEditing?.copy]
   }

   it('tabs through every copy in the order the copies print, and back', () => {
      const document = repeatDocument()
      act(() => root.render(createElement(Harness, { document, shownResult: repeatResult(document) })))
      typeIn('note', [0], 0)
      press({ key: 'Tab' })
      expect(place()).toEqual(['item', [1]])
      expect(editing().selectedCopy).toEqual([1])
      press({ key: 'Tab' })
      expect(place()).toEqual(['note', [1]])
      press({ key: 'Tab', shiftKey: true })
      press({ key: 'Tab', shiftKey: true })
      expect(place()).toEqual(['note', [0]])
   })

   it('goes Down and Up within the copy printed in the same column when the copies print side by side', () => {
      const document = repeatDocument()
      const at = (geometry: FieldGeometry, copy: number[], left: number): FieldGeometry => ({
         ...geometry, copy, lines: geometry.lines.map(line => ({ ...line, clusters: line.clusters.map(([start, end, x, advance]) => [start, end, x + left, advance] as [number, number, number, number]) })),
      })
      const shownResult: TypstPreviewResult = {
         ok: true, pages: NONE, errors: NONE, warnings: NONE, clickMap: NONE,
         textGeometry: [
            printed(document, 'first', 0, 10, [[0, 11]]),
            at(printed(document, 'item', 0, 40, [[0, 4]]), [0], 0),
            at(printed(document, 'item', 0, 40, [[0, 4]]), [1], 300),
            at(printed(document, 'note', 0, 60, [[0, 4]]), [0], 0),
            at(printed(document, 'note', 0, 60, [[0, 4]]), [1], 300),
         ],
      }
      act(() => root.render(createElement(Harness, { document, shownResult })))
      typeIn('item', [1], 1)
      press({ key: 'ArrowDown' })
      expect([...place(), caret().offset]).toEqual(['note', [1], 1])
      press({ key: 'ArrowUp' })
      press({ key: 'ArrowUp' })
      expect([...place(), caret().offset]).toEqual(['first', null, 11])
      typeIn('note', [0], 2)
      press({ key: 'ArrowUp' })
      expect([...place(), caret().offset]).toEqual(['item', [0], 2])
   })

   it('crosses with an arrow from the last field of one copy to the first of the next', () => {
      const document = repeatDocument()
      act(() => root.render(createElement(Harness, { document, shownResult: repeatResult(document) })))
      typeIn('note', [0], 4)
      press({ key: 'ArrowRight' })
      expect([...place(), caret().offset]).toEqual(['item', [1], 0])
      press({ key: 'ArrowLeft' })
      expect([...place(), caret().offset]).toEqual(['note', [0], 4])
   })
})

// ############
// # TEMPLATE #
// ############

describe('template mode', () => {
   function templateResult(document: TypstDocument): TypstPreviewResult {
      return {
         ok: true, pages: NONE, errors: NONE, warnings: NONE, clickMap: NONE,
         textGeometry: [printed(document, 'header-text', 0, 10, [[0, 7]]), printed(document, 'first', 0, 40, [[0, 11]]), printed(document, 'footer-text', 0, 780, [[0, 4]])],
      }
   }

   function mountTemplate(density: CatalogDensity): void {
      const document = documentAt(density)
      act(() => root.render(createElement(Harness, { document, shownResult: templateResult(document), mode: 'template' })))
      act(() => editing().enterTemplate(document.masters[0].id))
   }

   it('tabs over the fields of the template being edited, at every level, wrapping, and never into the flow', () => {
      for (const level of ['standard', 'focused'] as const) {
         mountTemplate(level)
         startTyping('header-text', 2)
         press({ key: 'Tab' })
         expect([typedIn(), caret().offset], level).toEqual(['footer-text', 0])
         press({ key: 'Tab' })
         expect(typedIn(), level).toBe('header-text')
         press({ key: 'Tab', shiftKey: true })
         expect(typedIn(), level).toBe('footer-text')
         act(() => root.render(null))
      }
   })

   it('crosses the template\'s fields with the arrows, Down to the field printed below whatever the flow holds between', () => {
      mountTemplate('standard')
      startTyping('header-text', 7)
      press({ key: 'ArrowRight' })
      expect([typedIn(), caret().offset]).toEqual(['footer-text', 0])
      press({ key: 'ArrowLeft' })
      expect([typedIn(), caret().offset]).toEqual(['header-text', 7])
      startTyping('header-text', 2)
      press({ key: 'ArrowDown' })
      expect([typedIn(), caret().offset]).toEqual(['footer-text', 2])
      press({ key: 'ArrowUp' })
      expect([typedIn(), caret().offset]).toEqual(['header-text', 2])
   })
})
