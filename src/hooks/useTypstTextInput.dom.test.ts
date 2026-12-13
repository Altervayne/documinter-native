// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, createRef, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstTextEditing, type TextCaretStore } from './useTypstTextEditing'
import { useTypstTextKeys } from './useTypstTextKeys'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { isComposingOnPage } from '../lib/typst/fieldPages'
import { findNode } from '../lib/typst/model/nodeIndex'
import { TypstTextInput } from '../molecules/TypstTextInput'
import type { InlineContent } from '../types'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The page's text input over a stand-in canvas wired as TypstCanvasEditor wires it (the text keys first, then the
// input), on a document with a paragraph, a quote with its source, and a slot. jsdom has no EditContext, so the input
// is the hidden textarea, and its input events are dispatched by hand as a webview would fire them.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PARAGRAPH: TypstTextEditing = { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }

function startDocument(): TypstDocument {
   return flowDocument([
      leaf('paragraph', 'p', { richText: [{ text: 'Bonjour' }] }),
      leaf('quote', 'quote', { richText: [{ text: 'Citation' }], richAttribution: [{ text: 'Auteur' }] }),
      leaf('slot', 'p', { richText: [{ text: 'Nom' }], slot: { label: 'Nom', placeholder: '' } }),
   ])
}

// #############
// # THE STAGE #
// #############

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>

interface Stage {
   editing:  TypstEditing | null
   store:    TextCaretStore | null
   document: TypstDocument | null
   commits:  { undoKind: string; coalesce: boolean | undefined }[]
}
const stage: Stage = { editing: null, store: null, document: null, commits: [] }

function Canvas() {
   const editing = useTypstEditing()
   const text = useTypstTextEditing({ scrollRef, mode: 'content', shownResult: null, shownDocument: editing.document })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys })
   useEffect(() => {
      stage.editing = editing
      stage.store = text.store
      stage.document = editing.document
   })
   const input = createElement(TypstTextInput, { store: text.store, field: text.field, inputRef: text.inputRef, canvasRef: scrollRef, documentKey: 'tab' })
   const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => { textKeys(event) }
   return createElement('div', { ref: scrollRef, 'data-typst-canvas': '', tabIndex: -1, onKeyDown }, input)
}

function Harness() {
   const [document, setDocument] = useState(startDocument)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (undoKind, operation: (document: TypstDocument) => OperationResult, options) => {
         const result = operation(document)
         if (result.touched.length > 0) stage.commits.push({ undoKind, coalesce: options?.coalesce })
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

function input(): HTMLTextAreaElement {
   const element = document.body.querySelector<HTMLTextAreaElement>('textarea[data-typst-text-input]')
   if (element === null) throw new Error('no page text input')
   return element
}

function startTyping(target: TypstTextEditing, anchor?: number, caret?: number): void {
   act(() => stage.editing?.startEditing(target))
   if (anchor === undefined) return
   act(() => stage.store?.set({ target, selection: { anchor, caret: { offset: caret ?? anchor, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
}

function keyDown(init: KeyboardEventInit): boolean {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { input().dispatchEvent(event) })
   return event.defaultPrevented
}

function keyUp(key: string): void {
   act(() => { input().dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true })) })
}

/** Fires a `beforeinput` at the input; true when it was cancelled. */
function beforeInput(inputType: string, data: string | null = null): boolean {
   const event = new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true })
   act(() => { input().dispatchEvent(event) })
   return event.defaultPrevented
}

function typeText(text: string): void {
   for (const character of text) {
      keyDown({ key: character })
      beforeInput('insertText', character)
      keyUp(character)
   }
}

function clipboard(type: 'copy' | 'cut' | 'paste', pasted = ''): { written: string | null; prevented: boolean } {
   const event = new Event(type, { bubbles: true, cancelable: true })
   const box = { written: null as string | null }
   Object.defineProperty(event, 'clipboardData', { value: { getData: () => pasted, setData: (_type: string, value: string) => { box.written = value } } })
   act(() => { input().dispatchEvent(event) })
   return { written: box.written, prevented: event.defaultPrevented }
}

function block(nodeId: string): BlockNode {
   return findNode(stage.document as TypstDocument, nodeId)?.node as BlockNode
}

function textOf(content: InlineContent | undefined): string {
   return (content ?? []).map(run => run.text).join('')
}

function caret(): { anchor: number; offset: number } | null {
   const state = stage.store?.get() ?? null
   return state === null ? null : { anchor: state.selection.anchor, offset: state.selection.caret.offset }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   scrollRef = createRef<HTMLDivElement>()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   stage.commits = []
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

describe('typing through input events', () => {
   it('types from input events only: a key alone inserts nothing, a dead key then its input types the accented letter', () => {
      startTyping(PARAGRAPH)
      expect(document.activeElement).toBe(input())
      expect(keyDown({ key: 'a', code: 'KeyA' })).toBe(false)
      expect(keyDown({ key: 'Dead', code: 'BracketLeft' })).toBe(false)
      expect(stage.commits).toEqual([])
      expect(beforeInput('insertText', '\u00e9')).toBe(true)
      expect(textOf(block('paragraph').richText)).toBe('Bonjour\u00e9')
      expect(caret()).toEqual({ anchor: 8, offset: 8 })
      expect(stage.commits).toEqual([{ undoKind: 'typst-text:paragraph:richText', coalesce: undefined }])
      // The input mirrors the field, its selection on the caret.
      expect([input().value, input().selectionStart]).toEqual(['Bonjour\u00e9', 8])
   })

   it('replaces a selection with what is typed, and deletes a selection with Backspace or Delete', () => {
      startTyping(PARAGRAPH, 0, 3)
      typeText('S')
      expect(textOf(block('paragraph').richText)).toBe('Sjour')
      act(() => stage.store?.set({ target: PARAGRAPH, selection: { anchor: 4, caret: { offset: 1, prefersEnd: false, goalX: null } }, page: 0, serial: 5 }))
      beforeInput('deleteContentBackward')
      expect(textOf(block('paragraph').richText)).toBe('Sr')
      expect(caret()).toEqual({ anchor: 1, offset: 1 })
      act(() => stage.store?.set({ target: PARAGRAPH, selection: { anchor: 0, caret: { offset: 1, prefersEnd: false, goalX: null } }, page: 0, serial: 6 }))
      beforeInput('deleteContentForward')
      expect(textOf(block('paragraph').richText)).toBe('r')
   })

   it('stops a held Backspace at the field start', () => {
      startTyping(PARAGRAPH, 2)
      for (let press = 0; press < 5; press += 1) {
         keyDown({ key: 'Backspace', repeat: press > 0 })
         beforeInput('deleteContentBackward')
      }
      keyUp('Backspace')
      expect(textOf(block('paragraph').richText)).toBe('njour')
      expect(caret()).toEqual({ anchor: 0, offset: 0 })
      expect(stage.commits).toHaveLength(2)
   })

   it('deletes by word', () => {
      startTyping(PARAGRAPH)
      typeText(' monde')
      beforeInput('deleteWordBackward')
      expect(textOf(block('paragraph').richText)).toBe('Bonjour ')
   })

   it('takes Shift+Enter as a line break and plain Enter as a split', () => {
      startTyping(PARAGRAPH)
      keyDown({ key: 'Enter', shiftKey: true })
      beforeInput('insertLineBreak')
      keyUp('Enter')
      expect(textOf(block('paragraph').richText)).toBe('Bonjour\n')
      keyDown({ key: 'Enter' })
      expect(beforeInput('insertLineBreak')).toBe(true)
      expect(textOf(block('paragraph').richText)).toBe('Bonjour\n')
      const created = stage.document?.flow[1]
      expect(created).toMatchObject({ kind: 'block', type: 'p', richText: [] })
      expect(stage.editing?.textEditing?.nodeId).toBe(created?.id)
      expect(stage.commits.at(-1)).toEqual({ undoKind: 'typst-structure', coalesce: false })
   })

   it('types nothing once typing has ended', () => {
      startTyping(PARAGRAPH)
      act(() => stage.editing?.stopEditing())
      expect(beforeInput('insertText', 'x')).toBe(true)
      expect(stage.commits).toEqual([])
   })
})

describe('a composition', () => {
   it('replaces the selection at its start and puts its text in only at its end', () => {
      startTyping(PARAGRAPH, 0, 3)
      act(() => { input().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })) })
      expect(textOf(block('paragraph').richText)).toBe('jour')
      expect(stage.commits).toHaveLength(1)
      // The preedit lives in the input alone: the field does not move while it changes.
      input().value = '^jour'
      expect(beforeInput('insertCompositionText', '^')).toBe(false)
      act(() => { input().dispatchEvent(new Event('input', { bubbles: true })) })
      expect(textOf(block('paragraph').richText)).toBe('jour')
      expect(stage.commits).toHaveLength(1)
      // The caret store carries the preedit for the chip, and the page's image swap is held.
      expect(stage.store?.get()?.preedit).toBe('^')
      expect(isComposingOnPage('tab', 0)).toBe(true)
      input().value = '\u00eajour'
      act(() => { input().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '\u00ea' })) })
      expect(stage.store?.get()?.preedit).toBeUndefined()
      expect(isComposingOnPage('tab', 0)).toBe(false)
      expect(textOf(block('paragraph').richText)).toBe('\u00eajour')
      expect(caret()).toEqual({ anchor: 1, offset: 1 })
      expect(stage.commits).toHaveLength(2)
      expect([input().value, input().selectionStart]).toEqual(['\u00eajour', 1])
   })

   it('leaves the field as it was when a composition ends with nothing', () => {
      startTyping(PARAGRAPH)
      act(() => { input().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })) })
      expect(isComposingOnPage('tab', 0)).toBe(true)
      act(() => { input().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' })) })
      expect(isComposingOnPage('tab', 0)).toBe(false)
      expect(textOf(block('paragraph').richText)).toBe('Bonjour')
      expect(stage.commits).toEqual([])
      expect(input().value).toBe('Bonjour')
   })
})

describe('the typable kinds', () => {
   it('types in a quote source and in a slot', () => {
      startTyping({ nodeId: 'quote', field: { kind: 'attribution' }, copy: null })
      typeText(' fils')
      expect(textOf(block('quote').richAttribution)).toBe('Auteur fils')
      expect(textOf(block('quote').richText)).toBe('Citation')
      startTyping({ nodeId: 'slot', field: { kind: 'richText' }, copy: null })
      typeText(' Martin')
      expect(textOf(block('slot').richText)).toBe('Nom Martin')
   })
})

describe('the text clipboard', () => {
   it('copies the selection as plain text and leaves the field', () => {
      startTyping(PARAGRAPH, 0, 3)
      expect(clipboard('copy')).toEqual({ written: 'Bon', prevented: true })
      expect(textOf(block('paragraph').richText)).toBe('Bonjour')
   })

   it('cuts the selection, one step of its own', () => {
      startTyping(PARAGRAPH, 3, 7)
      expect(clipboard('cut').written).toBe('jour')
      expect(textOf(block('paragraph').richText)).toBe('Bon')
      expect(stage.commits).toEqual([{ undoKind: 'typst-text:paragraph:richText', coalesce: false }])
   })

   it('pastes plain text at the caret with the marks of the text before it', () => {
      act(() => stage.editing?.commit('setup', document => {
         const next = structuredClone(document)
         const paragraph = next.flow[0] as BlockNode
         paragraph.richText = [{ text: 'Bon', bold: true }, { text: 'jour' }]
         return { document: next, touched: ['paragraph'] }
      }))
      startTyping(PARAGRAPH, 3)
      expect(clipboard('paste', 'ne\r\nnuit').prevented).toBe(true)
      expect(block('paragraph').richText).toEqual([{ text: 'Bonne\nnuit', bold: true }, { text: 'jour' }])
      expect(caret()).toEqual({ anchor: 10, offset: 10 })
   })

   it('copies nothing with no selection', () => {
      startTyping(PARAGRAPH)
      expect(clipboard('copy').written).toBeNull()
   })
})

describe('the URL autolink', () => {
   it('links a typed URL once a space closes it, the space left out', () => {
      startTyping(PARAGRAPH)
      typeText(' www.exemple.fr ')
      expect(block('paragraph').richText).toEqual([{ text: 'Bonjour ' }, { text: 'www.exemple.fr', link: 'https://www.exemple.fr' }, { text: ' ' }])
   })

   it('links a typed URL when the caret leaves its field', () => {
      startTyping(PARAGRAPH)
      typeText(' https://a.fr.')
      expect(block('paragraph').richText?.some(run => run.link !== undefined)).toBe(false)
      act(() => stage.editing?.stopEditing())
      expect(block('paragraph').richText).toEqual([{ text: 'Bonjour ' }, { text: 'https://a.fr', link: 'https://a.fr' }, { text: '.' }])
   })

   it('links nothing in plain words', () => {
      startTyping(PARAGRAPH)
      typeText(' le site ')
      act(() => stage.editing?.stopEditing())
      expect(block('paragraph').richText).toEqual([{ text: 'Bonjour le site ' }])
   })
})
