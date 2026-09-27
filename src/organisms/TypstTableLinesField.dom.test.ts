// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider, useToast } from '../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstTableLinesField } from './TypstTableLinesField'
import { findNode } from '../lib/typst/model/nodeIndex'
import { editTableLineEdges } from '../lib/typst/model/tableLines'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { BlockNode, NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The Block panel's Lines field over a stand-in editing seam that applies each commit: Custom starts from the
// printed lines and opens the lines mode, a preset over custom lines replaces them and says so only when lines were
// lost, and Header only is refused to a table without a header.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let entered: NodeId[]
let toasts: string[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

function start(headers = true): TypstDocument {
   return flowDocument([leaf('items', 'table', {
      richHeaders: headers ? [[{ text: '#' }], [{ text: 'Description' }]] : [],
      richRows:    [[[{ text: '1' }], [{ text: 'Design' }]]],
   })])
}

function table(): BlockNode {
   return findNode(scene.document, 'items')?.node as BlockNode
}

function ToastProbe() {
   const { toasts: shown } = useToast()
   useEffect(() => { toasts = shown.map(toast => toast.message) })
   return null
}

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness({ linesMode }: { linesMode: NodeId | null }) {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      linesMode,
      commit:     (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      enterLines: (tableId: NodeId) => { entered.push(tableId) },
      leaveLines: () => {},
   } as unknown as TypstEditing
   const node = findNode(document, 'items')?.node as BlockNode
   return createElement(TypstEditingProvider, { value: editing, children: [
      createElement(TypstTableLinesField, { key: 'field', table: node }),
      createElement(ToastProbe, { key: 'toasts' }),
   ] })
}

function render(linesMode: NodeId | null = null): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness, { linesMode }) }) })))
}

function option(label: string): HTMLButtonElement {
   const button = container.querySelector<HTMLButtonElement>(`[role="radio"][title^="${label}"]`)
   if (button === null) throw new Error(`no ${label} option`)
   return button
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   entered = []
   toasts = []
   scene.document = start()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Lines field', () => {
   it('shows the five choices as icons, Rows for a table without a value', () => {
      render()
      const options = Array.from(container.querySelectorAll('[role="radio"]'))
      expect(options.map(element => element.getAttribute('title'))).toEqual(['All lines', 'Rows', 'Header only', 'None', 'Custom'])
      expect(option('Rows').getAttribute('aria-checked')).toBe('true')
      expect(container.querySelector('svg')).not.toBeNull()
   })

   it('starts Custom from the printed lines and opens the lines mode; picked again, it only reopens it', () => {
      render()
      act(() => option('Custom').click())
      expect(table()).toMatchObject({ lines: 'custom' })
      expect(table().lineEdges?.length).toBe(4)
      expect([commits, entered]).toEqual([['typst-prop:items:lines'], ['items']])
      act(() => option('Custom').click())
      expect([commits.length, entered.length]).toEqual([1, 2])
   })

   it('offers Edit lines while Custom is set and the mode is off', () => {
      scene.document = { ...start(), flow: [{ ...(start().flow[0] as BlockNode), lines: 'custom' }] }
      render()
      const edit = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Edit lines')
      expect(edit).toBeDefined()
      act(() => edit?.click())
      expect(entered).toEqual(['items'])
      render('items')
      expect(Array.from(container.querySelectorAll('button')).some(button => button.textContent === 'Edit lines')).toBe(false)
   })

   it('replaces custom lines by a preset at once, with a toast only when lines were lost', () => {
      render()
      act(() => option('Custom').click())
      act(() => option('Rows').click())
      expect(table()).not.toHaveProperty('lines')
      expect(toasts).toEqual([])
      act(() => option('Custom').click())
      scene.document = editTableLineEdges(scene.document, 'items', [{ axis: 'vertical', boundary: 1, row: 0, weight: 'thick', color: 'accent' }]).document
      render()
      act(() => option('None').click())
      expect(table()).toMatchObject({ lines: 'none' })
      expect(toasts).toEqual(['Custom lines replaced by None. Ctrl+Z brings them back.'])
   })

   it('refuses Header only to a table without a header, saying why', () => {
      scene.document = start(false)
      render()
      const header = option('Header only')
      expect(header.getAttribute('aria-disabled')).toBe('true')
      expect(header.getAttribute('title')).toBe('Header only (this table has no header row)')
      act(() => header.click())
      expect(commits).toEqual([])
   })
})
