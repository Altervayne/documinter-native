// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstTableHeaderField } from './TypstTableHeaderField'
import { findNode } from '../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { Lang } from '../lib/i18n'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The Block panel's Header row field over a stand-in editing seam that applies each commit: an icon toggle with a
// header row or without one, each click one undo step, where the header prints shown only while there is one, and
// the header cells kept for when it comes back.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

const HEADERS = [[{ text: 'Label' }], [{ text: 'Value' }]]

function start(headers = HEADERS): TypstDocument {
   return flowDocument([leaf('details', 'table', { richHeaders: headers, richRows: [[[{ text: 'Invoice no.' }], [{ text: '2026-0142' }]]] })])
}

function table(): BlockNode {
   return findNode(scene.document, 'details')?.node as BlockNode
}

function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(TypstTableHeaderField, { table: findNode(document, 'details')?.node as BlockNode }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness) })))
}

function option(title: string): HTMLButtonElement {
   const button = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(element => element.getAttribute('title') === title)
   if (button === undefined) throw new Error(`no ${title} option`)
   return button
}

function checked(): string[] {
   return Array.from(container.querySelectorAll('[role="radio"][aria-checked="true"]')).map(element => element.getAttribute('title') ?? '')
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
})

describe('TypstTableHeaderField', () => {
   it('turns the header row off and on, one undo step each, where it prints shown only while there is one', () => {
      scene.document = start()
      render()
      expect(checked()).toEqual(['With a header row', 'Repeat on each page'])
      expect(option('With a header row').querySelector('svg')).not.toBeNull()
      expect(option('With a header row').textContent).toBe('With a header row')

      act(() => option('No header row').click())
      expect(table().headerRow).toBe(false)
      expect(table().richHeaders).toEqual(HEADERS)
      expect(checked()).toEqual(['No header row'])
      expect(container.textContent).not.toContain('Repeat on each page')

      act(() => option('With a header row').click())
      expect(table().headerRow).toBeUndefined()
      expect(commits).toEqual(['typst-prop:details:headerRow', 'typst-prop:details:headerRow'])
   })

   it('shows on a table without header cells, and gives it empty ones', () => {
      scene.document = start([])
      render()
      expect(checked()).toEqual(['No header row'])
      act(() => option('With a header row').click())
      expect(table().richHeaders).toEqual([[], []])
      expect(checked()).toEqual(['With a header row', 'Repeat on each page'])
   })

   it('names its options in French', () => {
      scene.document = start()
      render('fr')
      expect(option('Avec une ligne d\'en-tête').getAttribute('aria-checked')).toBe('true')
      expect(option('Sans ligne d\'en-tête').getAttribute('aria-checked')).toBe('false')
   })
})
