// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, createRef, useEffect, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { geometryKeyOf } from '../lib/typst/pageTextField'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstFieldCrossing } from './useTypstFieldCrossing'
import { useTypstTextEditing, type TypstTextEditingControls } from './useTypstTextEditing'
import { useTypstTextKeys } from './useTypstTextKeys'
import type { CatalogDensity } from '../lib/typst/blockKinds'
import type { FieldGeometry, TypstPreviewResult } from '../lib/typst/compilePreview'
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

function Surface({ document }: { document: TypstDocument }) {
   const editing = useTypstEditing()
   const shownResult = resultOf(document)
   const text = useTypstTextEditing({ scrollRef, mode: 'content', shownResult, shownDocument: document })
   const crossKeys = useTypstFieldCrossing({ text, mode: 'content', shownResult, shownDocument: document })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys, crossKeys })
   useEffect(() => {
      stage.editing = editing
      stage.text = text
   })
   return createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => { textKeys(event) } })
}

function Harness({ document }: { document: TypstDocument }) {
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
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Surface, { document }) })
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
