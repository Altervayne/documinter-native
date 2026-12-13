// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, createRef, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstTextEditing, type TextCaretStore } from './useTypstTextEditing'
import { useTypstTextKeys } from './useTypstTextKeys'
import { useTypstTextStructureKeys } from './useTypstTextStructure'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { flowDocument, imageLeaf, leaf } from '../lib/typst/emitTestDocuments'
import { findNode } from '../lib/typst/model/nodeIndex'
import { TypstTextInput } from '../molecules/TypstTextInput'
import type { InlineContent } from '../types'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// Enter, Backspace and Delete at a field's edge over a stand-in canvas wired as TypstCanvasEditor wires its keys: the
// typing keys with the structure keys, the page's text input, on a document with a heading, two paragraphs around an
// image, and a slot. jsdom has no EditContext, so the input is the textarea.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const startDocument = (): TypstDocument => flowDocument([
   leaf('title', 'h3', { richText: [{ text: 'Objet' }] }),
   leaf('paragraph', 'p', { richText: [{ text: 'Bonjour' }] }),
   imageLeaf('photo', 'data:image/png;base64,AA'),
   leaf('after', 'p', { richText: [{ text: 'Vue' }] }),
   leaf('date', 'p', { richText: [{ text: '3 mars' }], slot: { label: 'Date', placeholder: '' } }),
   leaf('below', 'p', { richText: [{ text: 'Fin' }] }),
])

const field = (nodeId: string): TypstTextEditing => ({ nodeId, field: { kind: 'richText' }, copy: null })

let documentOfHarness = startDocument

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
   const structureKeys = useTypstTextStructureKeys(text)
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys, structureKeys })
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
   const [document, setDocument] = useState(documentOfHarness)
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

function canvas(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('[data-typst-canvas]')
   if (element === null) throw new Error('no canvas')
   return element
}

function input(): HTMLTextAreaElement {
   const element = document.body.querySelector<HTMLTextAreaElement>('textarea[data-typst-text-input]')
   if (element === null) throw new Error('no page text input')
   return element
}

function startTyping(target: TypstTextEditing, offset: number): void {
   act(() => stage.editing?.startEditing(target))
   act(() => stage.store?.set({ target, selection: { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
}

function keyDown(target: Element, init: KeyboardEventInit): boolean {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { target.dispatchEvent(event) })
   return event.defaultPrevented
}

function block(nodeId: string): BlockNode | null {
   const node = findNode(stage.document as TypstDocument, nodeId)?.node
   return node?.kind === 'block' ? node : null
}

function textOf(content: InlineContent | undefined): string {
   return (content ?? []).map(run => run.text).join('')
}

function flowTexts(): string[] {
   return (stage.document?.flow ?? []).map(node => (node.kind === 'block' && node.type !== 'image' ? textOf(node.richText) : node.id))
}

function caret(): { nodeId: string; offset: number; isStructural: boolean } | null {
   const state = stage.store?.get() ?? null
   return state === null ? null : { nodeId: state.target.nodeId, offset: state.selection.caret.offset, isStructural: state.isStructural === true }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   scrollRef = createRef<HTMLDivElement>()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   stage.commits = []
   documentOfHarness = startDocument
   act(() => root.render(createElement(Harness)))
})

/** Renders the harness again on another document. */
function renderWith(document: TypstDocument): void {
   act(() => root.unmount())
   documentOfHarness = () => document
   root = createRoot(container)
   act(() => root.render(createElement(Harness)))
}

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// #########
// # TESTS #
// #########

describe('Enter', () => {
   it('splits the field at the caret as one step of its own, typing on at the start of the new field', () => {
      startTyping(field('paragraph'), 3)
      expect(keyDown(input(), { key: 'Enter' })).toBe(true)
      expect(flowTexts()).toEqual(['Objet', 'Bon', 'jour', 'photo', 'Vue', '3 mars', 'Fin'])
      const created = stage.document?.flow[2].id ?? ''
      expect(stage.editing?.textEditing).toEqual(field(created))
      expect(caret()).toEqual({ nodeId: created, offset: 0, isStructural: true })
      expect(stage.commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
   })

   it('gives a paragraph at the end of a heading, and a line break with Shift', () => {
      startTyping(field('title'), 5)
      keyDown(input(), { key: 'Enter', shiftKey: true })
      expect(textOf(block('title')?.richText)).toBe('Objet\n')
      keyDown(input(), { key: 'Enter' })
      const created = stage.document?.flow[1]
      expect(created).toMatchObject({ type: 'p', richText: [] })
      expect(stage.editing?.textEditing?.nodeId).toBe(created?.id)
   })

   it('breaks the line in a slot', () => {
      startTyping(field('date'), 1)
      keyDown(input(), { key: 'Enter' })
      expect(textOf(block('date')?.richText)).toBe('3\n mars')
      expect(caret()).toMatchObject({ nodeId: 'date', offset: 2 })
   })
})

describe('Backspace and Delete at a field\'s edge', () => {
   it('joins the field into the one before it, the caret at the seam', () => {
      startTyping(field('paragraph'), 0)
      expect(keyDown(input(), { key: 'Backspace' })).toBe(true)
      expect(flowTexts()).toEqual(['ObjetBonjour', 'photo', 'Vue', '3 mars', 'Fin'])
      expect(stage.editing?.textEditing).toEqual(field('title'))
      expect(caret()).toEqual({ nodeId: 'title', offset: 5, isStructural: true })
      expect(stage.commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
   })

   it('joins the next field with Delete at the end', () => {
      startTyping(field('title'), 5)
      keyDown(input(), { key: 'Delete' })
      expect(flowTexts()[0]).toBe('ObjetBonjour')
      expect(caret()).toMatchObject({ nodeId: 'title', offset: 5 })
   })

   it('leaves a Backspace inside the text to the input', () => {
      startTyping(field('paragraph'), 2)
      expect(keyDown(input(), { key: 'Backspace' })).toBe(false)
      expect(stage.commits).toEqual([])
   })

   it('never joins, selects or deletes with a held key', () => {
      startTyping(field('paragraph'), 0)
      expect(keyDown(input(), { key: 'Backspace', repeat: true })).toBe(true)
      startTyping(field('after'), 0)
      keyDown(input(), { key: 'Backspace', repeat: true })
      expect(stage.commits).toEqual([])
      expect([stage.editing?.selectedId, stage.editing?.textEditing?.nodeId]).toEqual(['after', 'after'])
   })

   it('selects the image before the field first, deletes it with a second press and puts the caret back', () => {
      startTyping(field('after'), 0)
      keyDown(input(), { key: 'Backspace' })
      expect([stage.editing?.selectedId, stage.editing?.textEditing]).toEqual(['photo', null])
      expect(stage.commits).toEqual([])
      expect(keyDown(canvas(), { key: 'Backspace', repeat: true })).toBe(true)
      expect(block('photo')).not.toBeNull()
      expect(keyDown(canvas(), { key: 'Backspace' })).toBe(true)
      expect(block('photo')).toBeNull()
      expect(stage.editing?.textEditing).toEqual(field('after'))
      expect(caret()).toMatchObject({ nodeId: 'after', offset: 0 })
      expect(stage.commits).toHaveLength(1)
   })

   it('puts the caret back at the end after a Delete deletes the image after the field', () => {
      startTyping(field('paragraph'), 7)
      keyDown(input(), { key: 'Delete' })
      expect(stage.editing?.selectedId).toBe('photo')
      keyDown(canvas(), { key: 'Delete' })
      expect(block('photo')).toBeNull()
      expect(caret()).toMatchObject({ nodeId: 'paragraph', offset: 7 })
   })

   it('does nothing at a slot\'s edge', () => {
      startTyping(field('below'), 0)
      expect(keyDown(input(), { key: 'Backspace' })).toBe(true)
      startTyping(field('date'), 6)
      keyDown(input(), { key: 'Delete' })
      startTyping(field('date'), 0)
      keyDown(input(), { key: 'Backspace' })
      expect(stage.commits).toEqual([])
      expect(flowTexts()).toEqual(['Objet', 'Bonjour', 'photo', 'Vue', '3 mars', 'Fin'])
      expect(stage.editing?.textEditing).toEqual(field('date'))
   })

   it('selects the block carrying rules, never joining, and adds no second-press delete', () => {
      renderWith(flowDocument([leaf('first', 'p', { richText: [{ text: 'ab' }] }), leaf('ruled', 'p', { richText: [{ text: 'cd' }], rules: { styles: [] } })]))
      startTyping(field('ruled'), 0)
      expect(keyDown(input(), { key: 'Backspace' })).toBe(true)
      expect([stage.editing?.selectedId, stage.editing?.textEditing]).toEqual(['ruled', null])
      expect(keyDown(canvas(), { key: 'Backspace' })).toBe(false)
      startTyping(field('first'), 2)
      keyDown(input(), { key: 'Delete' })
      expect([stage.editing?.selectedId, stage.editing?.textEditing]).toEqual(['ruled', null])
      expect(stage.commits).toEqual([])
      expect(flowTexts()).toEqual(['ab', 'cd'])
   })
})

describe('Backspace at the start of a quote\'s source', () => {
   const source = (nodeId: string): TypstTextEditing => ({ nodeId, field: { kind: 'attribution' }, copy: null })

   it('steps to the end of the passage when the source holds text, nothing edited', () => {
      renderWith(flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Dit' }], richAttribution: [{ text: 'Camus' }] })]))
      startTyping(source('quote'), 0)
      expect(keyDown(input(), { key: 'Backspace' })).toBe(true)
      expect(stage.commits).toEqual([])
      expect(textOf(block('quote')?.richAttribution)).toBe('Camus')
      expect(stage.editing?.textEditing).toEqual(field('quote'))
      expect(caret()).toMatchObject({ nodeId: 'quote', offset: 3 })
   })

   it('removes an empty source in one step of its own, the caret at the end of the passage', () => {
      renderWith(flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Dit' }], richAttribution: [] })]))
      startTyping(source('quote'), 0)
      keyDown(input(), { key: 'Backspace' })
      expect(stage.commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      expect(block('quote')).not.toHaveProperty('richAttribution')
      expect(stage.editing?.textEditing).toEqual(field('quote'))
      expect(caret()).toMatchObject({ nodeId: 'quote', offset: 3 })
   })
})

describe('a table cell and the title', () => {
   const tableDocument = (): TypstDocument => flowDocument([
      { kind: 'title', id: 'doc-title', richText: [{ text: 'Bilan' }] },
      leaf('prices', 'table', { richHeaders: [[{ text: 'Item' }], [{ text: 'Prix' }]], richRows: [[[{ text: 'Stylo' }], [{ text: '2' }]]] }),
      leaf('note', 'p', { richText: [{ text: 'Fin' }] }),
   ])
   const cell = (row: number, column: number): TypstTextEditing => ({ nodeId: 'prices', field: { kind: 'tableCell', row, column }, copy: null })

   it('breaks the line in a cell and a header cell on Enter, as one step of its own', () => {
      renderWith(tableDocument())
      startTyping(cell(0, 0), 2)
      expect(keyDown(input(), { key: 'Enter' })).toBe(true)
      expect(textOf(block('prices')?.richRows?.[0][0])).toBe('St\nylo')
      expect(caret()).toMatchObject({ nodeId: 'prices', offset: 3 })
      expect(stage.commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      startTyping({ nodeId: 'prices', field: { kind: 'tableHeader', column: 1 }, copy: null }, 4)
      keyDown(input(), { key: 'Enter' })
      expect(textOf(block('prices')?.richHeaders?.[1])).toBe('Prix\n')
      expect(stage.document?.flow.map(node => node.id)).toEqual(['doc-title', 'prices', 'note'])
   })

   it('does nothing at a cell edge for Backspace and Delete, the caret staying in the cell', () => {
      renderWith(tableDocument())
      startTyping(cell(0, 1), 0)
      expect(keyDown(input(), { key: 'Backspace' })).toBe(true)
      startTyping(cell(0, 0), 5)
      expect(keyDown(input(), { key: 'Delete' })).toBe(true)
      expect(stage.commits).toEqual([])
      expect(stage.editing?.textEditing).toEqual(cell(0, 0))
      expect(textOf(block('prices')?.richRows?.[0][0])).toBe('Stylo')
   })

   it('does nothing on Enter, Backspace or Delete at the title\'s edge', () => {
      renderWith(tableDocument())
      const title: TypstTextEditing = { nodeId: 'doc-title', field: { kind: 'title' }, copy: null }
      startTyping(title, 5)
      keyDown(input(), { key: 'Enter' })
      keyDown(input(), { key: 'Delete' })
      startTyping(title, 0)
      keyDown(input(), { key: 'Backspace' })
      expect(stage.commits).toEqual([])
      expect(stage.editing?.textEditing).toEqual(title)
   })
})
