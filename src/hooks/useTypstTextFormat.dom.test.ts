// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, createRef, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstTextEditing, type TextCaretStore } from './useTypstTextEditing'
import { useTypstTextFormat } from './useTypstTextFormat'
import { useTypstTextKeys } from './useTypstTextKeys'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { buildPressFixture } from '../lib/typst/model/fixtures'
import { findNode } from '../lib/typst/model/nodeIndex'
import { TypstTextInput } from '../molecules/TypstTextInput'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The marks and the field picker of text typed on the page, over a stand-in canvas wired as TypstCanvasEditor wires
// them: the format keys first in the text keys, the picker's text taken from the page's input. The input is the hidden
// textarea (jsdom has no EditContext), its input events dispatched by hand.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PARAGRAPH: TypstTextEditing = { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }

function startDocument(withData: boolean): TypstDocument {
   const document = flowDocument([leaf('paragraph', 'p', { richText: [{ text: 'Bonjour' }] })])
   return withData ? { ...document, press: buildPressFixture().press } : document
}

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>
const stage: { editing: TypstEditing | null; store: TextCaretStore | null; document: TypstDocument | null } = { editing: null, store: null, document: null }

function Canvas() {
   const editing = useTypstEditing()
   const text = useTypstTextEditing({ scrollRef, mode: 'content', shownResult: null, shownDocument: editing.document })
   const format = useTypstTextFormat({ store: text.store, field: text.field, scrollRef })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys, formatKeys: format.formatKeys })
   useEffect(() => {
      stage.editing = editing
      stage.store = text.store
      stage.document = editing.document
   })
   const input = createElement(TypstTextInput, { store: text.store, field: text.field, inputRef: text.inputRef, canvasRef: scrollRef, documentKey: 'tab', takeText: format.takeText })
   const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => { textKeys(event) }
   return createElement('div', { ref: scrollRef, tabIndex: -1, onKeyDown }, input)
}

function Harness({ withData }: { withData: boolean }) {
   const [document, setDocument] = useState(() => startDocument(withData))
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (_undoKind, operation: (document: TypstDocument) => OperationResult) => {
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
   return createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, null, createElement(Canvas)) }) })
}

function mount(withData = false): void {
   act(() => root.render(createElement(Harness, { withData })))
   act(() => stage.editing?.startEditing(PARAGRAPH))
}

function input(): HTMLTextAreaElement {
   const element = document.body.querySelector<HTMLTextAreaElement>('textarea')
   if (element === null) throw new Error('no page text input')
   return element
}

function place(anchor: number, caret = anchor): void {
   act(() => stage.store?.set({ target: PARAGRAPH, selection: { anchor, caret: { offset: caret, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
}

function keyDown(init: KeyboardEventInit): boolean {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { input().dispatchEvent(event) })
   return event.defaultPrevented
}

function typeText(text: string): void {
   for (const character of text) {
      act(() => { input().dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: character, bubbles: true, cancelable: true })) })
   }
}

function runs(): BlockNode['richText'] {
   return (findNode(stage.document as TypstDocument, 'paragraph')?.node as BlockNode).richText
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
})

describe('bold and italic on the page', () => {
   it('toggles a mark over the selection with Ctrl+B and Ctrl+I', () => {
      mount()
      place(0, 3)
      expect(keyDown({ key: 'b', code: 'KeyB', ctrlKey: true })).toBe(true)
      expect(runs()).toEqual([{ text: 'Bon', bold: true }, { text: 'jour' }])
      keyDown({ key: 'i', code: 'KeyI', ctrlKey: true })
      expect(runs()).toEqual([{ text: 'Bon', bold: true, italic: true }, { text: 'jour' }])
   })

   it('holds a mark at a collapsed caret for the text typed next, and a caret move drops it', () => {
      mount()
      place(7)
      keyDown({ key: 'b', code: 'KeyB', ctrlKey: true })
      expect(stage.store?.get()?.pendingMarks).toEqual({ bold: true })
      typeText('!')
      expect(runs()).toEqual([{ text: 'Bonjour' }, { text: '!', bold: true }])
      expect(stage.store?.get()?.typed?.isMarked).toBe(true)
      keyDown({ key: 'i', code: 'KeyI', ctrlKey: true })
      place(2)
      expect(stage.store?.get()?.pendingMarks).toBeUndefined()
   })

   it('leaves Ctrl+Alt (AltGr) to the layout', () => {
      mount()
      place(0, 3)
      expect(keyDown({ key: 'b', code: 'KeyB', ctrlKey: true, altKey: true })).toBe(false)
      expect(runs()).toEqual([{ text: 'Bonjour' }])
   })
})

describe('the field picker on the page', () => {
   it('types a brace on a document with no data', () => {
      mount()
      place(7)
      typeText('{')
      expect(runs()).toEqual([{ text: 'Bonjour{' }])
   })

   it('keeps what follows the brace off the field and inserts the chosen chip', () => {
      mount(true)
      place(7)
      typeText('{cli')
      expect(runs()).toEqual([{ text: 'Bonjour' }])
      expect(stage.store?.get()?.picker?.query).toBe('cli')
      keyDown({ key: 'Enter' })
      expect(runs()?.[1]).toMatchObject({ field: 'client.name' })
      expect(stage.store?.get()?.picker).toBeUndefined()
      expect(stage.store?.get()?.selection.caret.offset).toBe(8)
   })

   it('leaves the brace and the filter as text on Escape, and a brace and a space as typed', () => {
      mount(true)
      place(7)
      typeText('{ab')
      keyDown({ key: 'Escape' })
      expect(runs()).toEqual([{ text: 'Bonjour{ab' }])
      typeText('{ ')
      expect(runs()).toEqual([{ text: 'Bonjour{ab{ ' }])
   })

   it('inserts an exact match on a closing brace', () => {
      mount(true)
      place(7)
      typeText('{client.name}')
      expect(runs()?.[1]).toMatchObject({ field: 'client.name' })
      expect(stage.store?.get()?.picker).toBeUndefined()
   })

   it('closes on a closing brace with no exact match, the brace and the filter left as text, the closing brace not typed', () => {
      mount(true)
      place(7)
      typeText('{cli}')
      expect(runs()).toEqual([{ text: 'Bonjour{cli' }])
      expect(stage.store?.get()?.picker).toBeUndefined()
      expect(stage.store?.get()?.selection.caret.offset).toBe(11)
   })
})
