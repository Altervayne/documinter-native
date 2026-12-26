// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The page's text input as a webview with an EditContext runs it: the input is an element carrying one. jsdom has
// none, so a stand-in keeps the text and the selection as Chromium's does, and a key is dispatched the way Chromium
// dispatches it: a `beforeinput` at the element, and only when nothing cancels it the EditContext's own edit and its
// `textupdate`. Commits are deferred the way the app defers them, and handed over by hand.

// Set before the input module reads it at load.
const { FakeEditContext } = vi.hoisted(() => {
   class FakeEditContext extends EventTarget {
      text = ''
      selectionStart = 0
      selectionEnd = 0
      updateText(start: number, end: number, text: string): void {
         this.text = this.text.slice(0, start) + text + this.text.slice(end)
      }
      updateSelection(start: number, end: number): void {
         this.selectionStart = start
         this.selectionEnd = end
      }
      updateControlBounds(): void {}
      updateSelectionBounds(): void {}
      updateCharacterBounds(): void {}
   }
   ;(globalThis as { EditContext?: unknown }).EditContext = FakeEditContext
   return { FakeEditContext }
})
type FakeEditContext = InstanceType<typeof FakeEditContext>

import { act, createElement, createRef, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstTextEditing, type TextCaretStore } from './useTypstTextEditing'
import { useTypstTextKeys } from './useTypstTextKeys'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { blurFocusedField } from '../lib/focusedField'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { findNode } from '../lib/typst/model/nodeIndex'
import { TypstTextInput } from '../molecules/TypstTextInput'
import type { InlineContent } from '../types'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PARAGRAPH: TypstTextEditing = { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }

// #############
// # THE STAGE #
// #############

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>

interface Stage {
   store:    TextCaretStore | null
   editing:  TypstEditing | null
   handOver: (() => void) | null
}
const stage: Stage = { store: null, editing: null, handOver: null }

// The document as committed, ahead of the one rendered while a typed key's render is deferred.
const committed = {
   latest: null as TypstDocument | null,
   set(next: TypstDocument | null): void { this.latest = next },
}

function Canvas() {
   const editing = useTypstEditing()
   const text = useTypstTextEditing({ scrollRef, mode: 'content', shownResult: null, shownDocument: editing.document })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys })
   useEffect(() => {
      stage.editing = editing
      stage.store = text.store
   })
   const input = createElement(TypstTextInput, { store: text.store, field: text.field, inputRef: text.inputRef, canvasRef: scrollRef, documentKey: 'tab' })
   const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => { textKeys(event) }
   return createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onKeyDown }, input)
}

function Harness() {
   const [document, setDocument] = useState(() => flowDocument([leaf('paragraph', 'p', { richText: [{ text: 'foo bar baz' }] })]))
   const state = useTypstEditingState('tab', document)
   useEffect(() => {
      stage.handOver = () => setDocument(committed.latest ?? document)
   })
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (_undoKind, operation: (document: TypstDocument) => OperationResult, options) => {
         const result = operation(committed.latest ?? document)
         committed.set(result.document)
         if (options?.defersRender !== true) setDocument(result.document)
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

function input(): HTMLElement & { editContext: FakeEditContext } {
   const element = document.body.querySelector<HTMLElement>('[data-typst-text-input]')
   if (element === null) throw new Error('no page text input')
   return element as HTMLElement & { editContext: FakeEditContext }
}

/** A key as Chromium runs it on an element with an EditContext: keydown, then `beforeinput` (unless
 *  `firesBeforeInput` is false, as for a key the EditContext inserts itself), then, when nothing cancelled it, the
 *  EditContext's own edit of its text and its `textupdate`. */
function press(key: string, firesBeforeInput = true): void {
   const element = input()
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
   const inputType = key === 'Backspace' ? 'deleteContentBackward' : 'insertText'
   const data = key === 'Backspace' ? null : key
   const before = new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true })
   if (firesBeforeInput) act(() => { element.dispatchEvent(before) })
   if (!before.defaultPrevented) {
      const context = element.editContext
      let start = context.selectionStart
      const end = context.selectionEnd
      if (key === 'Backspace' && start === end) start = Math.max(0, start - 1)
      const insert = data ?? ''
      context.updateText(start, end, insert)
      context.updateSelection(start + insert.length, start + insert.length)
      const update = Object.assign(new Event('textupdate'), { updateRangeStart: start, updateRangeEnd: end, text: insert })
      act(() => { context.dispatchEvent(update) })
   }
   act(() => { element.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true })) })
}

function modelText(): string {
   const node = findNode(committed.latest ?? (stage.editing?.document as TypstDocument), 'paragraph')?.node as BlockNode
   return ((node.richText ?? []) as InlineContent).map(run => run.text).join('')
}

function caret(): number | undefined {
   return stage.store?.get()?.selection.caret.offset
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   scrollRef = createRef<HTMLDivElement>()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   committed.set(null)
   act(() => root.render(createElement(Harness)))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// #########
// # TESTS #
// #########

describe('backspace through an EditContext', () => {
   it('keeps the caret at the deletion when a word is deleted from its end', () => {
      act(() => stage.editing?.startEditing(PARAGRAPH))
      act(() => stage.store?.set({ target: PARAGRAPH, selection: { anchor: 7, caret: { offset: 7, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
      press('Backspace')
      expect([modelText(), caret()]).toEqual(['foo ba baz', 6])
      // The EditContext holds the edit before its render is handed over.
      expect([input().editContext.text, input().editContext.selectionStart]).toEqual(['foo ba baz', 6])
      press('Backspace')
      expect([modelText(), caret()]).toEqual(['foo b baz', 5])
      act(() => stage.handOver?.())
      press('Backspace')
      expect([modelText(), caret()]).toEqual(['foo  baz', 4])
   })

   it('keeps the caret at the deletion after keys the EditContext typed itself, before their render', () => {
      act(() => stage.editing?.startEditing(PARAGRAPH))
      act(() => stage.store?.set({ target: PARAGRAPH, selection: { anchor: 7, caret: { offset: 7, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
      for (const key of 'xyz') press(key, false)
      expect([modelText(), caret()]).toEqual(['foo barxyz baz', 10])
      press('Backspace')
      expect([modelText(), caret()]).toEqual(['foo barxy baz', 9])
      act(() => stage.handOver?.())
      press('Backspace')
      expect([modelText(), caret()]).toEqual(['foo barx baz', 8])
      // The EditContext mirrors the field and the caret.
      expect([input().editContext.text, input().editContext.selectionStart]).toEqual(['foo barx baz', 8])
   })
})

describe('leaving the text being composed, to save', () => {
   /** Chromium ends the composition as the element loses the focus. */
   function compose(text: string): void {
      const element = input()
      const { editContext } = element
      act(() => { editContext.dispatchEvent(new Event('compositionstart')) })
      editContext.updateText(3, 3, text)
      act(() => { editContext.dispatchEvent(Object.assign(new Event('textupdate'), { updateRangeStart: 3, updateRangeEnd: 3, text })) })
      element.addEventListener('blur', () => { editContext.dispatchEvent(new Event('compositionend')) }, { once: true })
   }

   beforeEach(() => {
      act(() => stage.editing?.startEditing(PARAGRAPH))
      act(() => stage.store?.set({ target: PARAGRAPH, selection: { anchor: 3, caret: { offset: 3, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
   })

   it('commits it, and keeps the focus and the caret on the page', () => {
      compose('\u00ea')
      expect(modelText()).toBe('foo bar baz')
      let isLeft = false
      act(() => { isLeft = blurFocusedField() })
      expect(isLeft).toBe(true)
      expect(modelText()).toBe('foo\u00ea bar baz')
      expect(document.activeElement).toBe(input())
      expect(caret()).toBe(4)
   })

   it('does not take the focus when nothing is composed', () => {
      const element = input()
      const blurred = vi.fn()
      element.addEventListener('blur', blurred)
      expect(document.activeElement).toBe(element)
      expect(blurFocusedField()).toBe(false)
      expect(blurred).not.toHaveBeenCalled()
      expect(caret()).toBe(3)
   })
})
