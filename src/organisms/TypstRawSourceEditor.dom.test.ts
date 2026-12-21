// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstCanvasFacts, type TypstEditing } from '../contexts/TypstEditingContext'
import { translations } from '../lib/i18n'
import { applyUndo, COALESCE_MS, emptyHistory, HISTORY_DEPTH_CAP, recordEdit, type DocSnapshot } from '../lib/undoHistory'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { findNode } from '../lib/typst/model/nodeIndex'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import type { NodeId, OperationResult, RawNode, TypstDocument } from '../lib/typst/model/types'
import { TypstLeafEditor } from './TypstLeafEditor'

// The raw source window commits every key as a property edit of its node, marks the line of the newest settled
// error, and shows an undone source.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en
const RAW_ID = 'raw-1'

let container: HTMLDivElement
let root: Root
let current: TypstDocument
let commits: { kind: string; options: unknown }[]
let facts: TypstCanvasFacts | null

function rawNode(source: string): RawNode {
   return { kind: 'raw', id: RAW_ID, source }
}

function documentOf(source: string): TypstDocument {
   return flowDocument([rawNode(source), leaf('para', 'p', { richText: [{ text: 'Body' }] })])
}

function sourceOf(document: TypstDocument): string {
   const node = findNode(document, RAW_ID)?.node
   return node?.kind === 'raw' ? node.source : ''
}

function render(): void {
   const editing = {
      document: current,
      editor: { nodeId: RAW_ID, anchorRect: new DOMRect(10, 10, 100, 30) },
      canvasFacts: facts,
      commit: (kind: string, operation: (document: TypstDocument) => OperationResult, options?: unknown) => {
         commits.push({ kind, options })
         const result = operation(current)
         current = result.document
         render()
         return result.touched
      },
      closeEditor: () => {},
      templateMode: null,
   } as unknown as TypstEditing
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(TypstEditingProvider, { value: editing, children: createElement(TypstLeafEditor) }) })))
}

function open(source: string, noted: TypstCanvasFacts | null = null): void {
   current = documentOf(source)
   facts = noted
   render()
}

function field(): HTMLTextAreaElement {
   const textarea = document.body.querySelector('textarea')
   if (textarea === null) throw new Error('no raw source field')
   return textarea
}

/** Types into the field the way a keystroke does: the value changes, then React hears it. */
function type(value: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
   act(() => {
      setter?.call(field(), value)
      field().dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function factsOf(quarantined: TypstCanvasFacts['quarantined'], rawPages?: TypstCanvasFacts['rawPages']): TypstCanvasFacts {
   return { pageMasterIds: [], warnOverflowCount: 0, columns: null, zoomPercent: null, quarantined, rawPages }
}

function stateRow(): HTMLElement {
   const row = document.body.querySelector<HTMLElement>('[data-raw-state]')
   if (row === null) throw new Error('no state row')
   return row
}

/** Presses a key in the field and says whether the page let it act (default not prevented). */
function press(init: KeyboardEventInit): boolean {
   let notPrevented = true
   act(() => { notPrevented = field().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })) })
   return notPrevented
}

function markedLines(): string[] {
   return [...document.body.querySelectorAll('[data-error-line]')].map(element => element.textContent ?? '')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the raw source window', () => {
   it('shows the source with one gutter number per line', () => {
      open('#a\n#b\n#c')
      expect(field().value).toBe('#a\n#b\n#c')
      expect(field().getAttribute('aria-label')).toBe(en.typstRawSourceLabel)
      const gutter = [...document.body.querySelectorAll('[aria-hidden="true"]')].find(element => element.textContent === '123')
      expect(gutter).toBeDefined()
   })

   it('commits each key as a property edit of the node and key', () => {
      open('')
      type('a')
      type('ab')
      type('ab\nc')
      expect(commits.map(commit => commit.kind)).toEqual(Array(3).fill(typstPropertyUndoKind(RAW_ID, 'source')))
      expect(sourceOf(current)).toBe('ab\nc')
   })

   it('leaves the options of a key to coalesce, never opening a step of its own', () => {
      open('')
      type('a')
      expect(commits[0].options).toBeUndefined()
   })

   it('lands a Go to error on the failing line, selecting it', () => {
      current = documentOf('#a\n#bb\n#c')
      facts = null
      const editing = { document: current, editor: { nodeId: RAW_ID, anchorRect: new DOMRect(), focusLine: 2 }, canvasFacts: null, commit: () => [], closeEditor: () => {}, templateMode: null } as unknown as TypstEditing
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(TypstEditingProvider, { value: editing, children: createElement(TypstLeafEditor) }) })))
      expect(document.activeElement).toBe(field())
      expect(field().value.slice(field().selectionStart, field().selectionEnd)).toBe('#bb')
   })

   it('keeps the same field and the typed text across the commit that follows each key', () => {
      open('')
      const before = field()
      type('#set')
      type('#set text')
      expect(field()).toBe(before)
      expect(field().value).toBe('#set text')
   })

   it('commits on blur only when the field differs from the node', () => {
      open('#a')
      act(() => { field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
      expect(commits).toHaveLength(0)
      type('#ab')
      act(() => { field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
      expect(commits).toHaveLength(1)
   })

   it('keeps the text when the window closes mid-burst', () => {
      open('')
      type('#let x = (')
      act(() => root.render(null))
      expect(sourceOf(current)).toBe('#let x = (')
   })

   it('shows the restored source after an undo while open', () => {
      open('#a')
      const before = current
      type('#ab')
      type('#abc')
      current = before
      render()
      expect(field().value).toBe('#a')
   })

   it('keeps typing after an undo', () => {
      open('#a')
      const before = current
      type('#ab')
      current = before
      render()
      type('#az')
      expect(sourceOf(current)).toBe('#az')
      expect(field().value).toBe('#az')
   })
})

describe('the meta row and the state row', () => {
   const message = (text: string, column: number | null = null, neverCompiled = false) => ({ nodeId: RAW_ID, state: 'error' as const, line: 2, column, message: text, neverCompiled })

   it('says the block compiles on its own, with the page it starts on', () => {
      open('#a', factsOf([], { [RAW_ID]: 1 }))
      expect(document.body.textContent).toContain(en.typstRawSourceMeta)
      expect(document.body.querySelector('[data-raw-page]')?.textContent).toBe('Page 2')
   })

   it('shows no page while it is not known', () => {
      open('#a', factsOf([]))
      expect(document.body.querySelector('[data-raw-page]')).toBeNull()
   })

   it('reads pending before the first compile and for a pending block', () => {
      open('#a', null)
      expect(stateRow().dataset.rawState).toBe('pending')
      expect(stateRow().textContent).toBe(en.typstRawStatePending)
      facts = factsOf([{ nodeId: RAW_ID, state: 'pending', line: null, column: null, message: null, neverCompiled: false }])
      render()
      expect(stateRow().dataset.rawState).toBe('pending')
   })

   it('reads compiles for a block the compile did not hold out', () => {
      open('#a', factsOf([]))
      expect(stateRow().dataset.rawState).toBe('compiles')
      expect(stateRow().textContent).toBe(en.typstRawStateCompiles)
   })

   it('reads the error with its line, in Typst\'s words', () => {
      open('#a\n#b(', factsOf([message('unclosed delimiter')]))
      expect(stateRow().dataset.rawState).toBe('error')
      expect(stateRow().textContent).toContain('Line 2: unclosed delimiter')
   })

   it('adds the column when the diagnostic span gives one', () => {
      open('#a\n#b(', factsOf([message('unclosed delimiter', 4)]))
      expect(stateRow().textContent).toContain('Line 2, column 4: unclosed delimiter')
   })

   it('words the hold-out under the error: the last good height, or the default stub of a block that never compiled', () => {
      open('#a\n#b(', factsOf([message('unclosed delimiter')]))
      expect(stateRow().textContent).toContain(en.typstRawQuarantinedKept)
      facts = factsOf([message('unclosed delimiter', null, true)])
      render()
      expect(stateRow().textContent).toContain(en.typstRawQuarantinedNever)
      expect(stateRow().textContent).not.toContain(en.typstRawQuarantinedKept)
   })

   it('words a refused page break in the app\'s sentence', () => {
      open('#a()\n#pagebreak()\n#b()', factsOf([message('pagebreaks are not allowed inside of containers')]))
      expect(stateRow().textContent).toContain('Line 2: ' + en.typstRawPageBreakCodeAround)
   })
})

describe('Tab in the field', () => {
   it('types two spaces at the caret as one commit of the same burst, and stays in the field', () => {
      open('ab')
      field().setSelectionRange(1, 1)
      expect(press({ key: 'Tab' })).toBe(false)
      expect(field().value).toBe('a  b')
      expect(sourceOf(current)).toBe('a  b')
      expect(commits.map(commit => commit.kind)).toEqual([typstPropertyUndoKind(RAW_ID, 'source')])
      expect(field().selectionStart).toBe(3)
   })

   it('replaces a selection', () => {
      open('abc')
      field().setSelectionRange(0, 2)
      press({ key: 'Tab' })
      expect(field().value).toBe('  c')
   })

   it('leaves Shift+Tab alone', () => {
      open('ab')
      expect(press({ key: 'Tab', shiftKey: true })).toBe(true)
      expect(commits).toHaveLength(0)
      expect(field().value).toBe('ab')
   })
})

describe('the failing-line mark', () => {
   it('marks the line of a settled error in the gutter and behind the field', () => {
      open('#a\n#b\n#c', factsOf([{ nodeId: RAW_ID, state: 'error', line: 2, column: null, message: null, neverCompiled: false }]))
      expect(markedLines()).toEqual(['2'])
      expect(document.body.querySelector('[data-error-band]')).not.toBeNull()
   })

   it('marks nothing for a source that compiles', () => {
      open('#a\n#b', factsOf([]))
      expect(markedLines()).toEqual([])
      expect(document.body.querySelector('[data-error-band]')).toBeNull()
   })

   it('ignores the error of another block', () => {
      open('#a\n#b', factsOf([{ nodeId: 'other', state: 'error', line: 1, column: null, message: null, neverCompiled: false }]))
      expect(markedLines()).toEqual([])
   })

   it('keeps the mark where it was while the block is pending, and draws none of its own', () => {
      open('#a\n#b\n#c', factsOf([{ nodeId: RAW_ID, state: 'error', line: 2, column: null, message: null, neverCompiled: false }]))
      facts = factsOf([{ nodeId: RAW_ID, state: 'pending', line: 3, column: null, message: null, neverCompiled: false }])
      render()
      expect(markedLines()).toEqual(['2'])
   })

   it('opens with no mark while the first compile is still pending', () => {
      open('#a\n#b', factsOf([{ nodeId: RAW_ID, state: 'pending', line: 2, column: null, message: null, neverCompiled: false }]))
      expect(markedLines()).toEqual([])
   })

   it('moves to the line of the next settled error', () => {
      open('#a\n#b\n#c', factsOf([{ nodeId: RAW_ID, state: 'error', line: 1, column: null, message: null, neverCompiled: false }]))
      facts = factsOf([{ nodeId: RAW_ID, state: 'error', line: 3, column: null, message: null, neverCompiled: false }])
      render()
      expect(markedLines()).toEqual(['3'])
   })

   it('clears on a good compile', () => {
      open('#a\n#b', factsOf([{ nodeId: RAW_ID, state: 'error', line: 2, column: null, message: null, neverCompiled: false }]))
      facts = factsOf([])
      render()
      expect(markedLines()).toEqual([])
   })

   it('draws no mark past the last line of a source that shrank', () => {
      open('#a\n#b\n#c', factsOf([{ nodeId: RAW_ID, state: 'error', line: 3, column: null, message: null, neverCompiled: false }]))
      type('#a')
      expect(markedLines()).toEqual([])
   })
})

describe('one burst, one undo step', () => {
   const kind = typstPropertyUndoKind(RAW_ID, 'source')
   const snapshotOf = (source: string): DocSnapshot => ({ sections: [], docTheme: 'light', docAccent: '', typst: documentOf(source) } as unknown as DocSnapshot)
   const record = (history: ReturnType<typeof emptyHistory>, undoKind: string, at: number) =>
      recordEdit(history, snapshotOf('x'), undoKind, at, COALESCE_MS, HISTORY_DEPTH_CAP)

   it('merges keys typed within the window into one step', () => {
      let history = record(emptyHistory(), kind, 1000)
      history = record(history, kind, 1100)
      history = record(history, kind, 1200)
      expect(history.undo).toHaveLength(1)
      expect(applyUndo(history, snapshotOf('y'))?.history.undo).toHaveLength(0)
   })

   it('never merges into an edit of another node or another key of the same node', () => {
      let history = record(emptyHistory(), kind, 1000)
      history = record(history, typstPropertyUndoKind('other' as NodeId, 'source'), 1100)
      history = record(history, typstPropertyUndoKind(RAW_ID, 'align'), 1200)
      history = record(history, kind, 1300)
      expect(history.undo).toHaveLength(4)
   })
})
