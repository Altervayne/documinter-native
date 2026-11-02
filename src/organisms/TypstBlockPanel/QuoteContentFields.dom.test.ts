// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { FIELD_CHIP_TEXT } from '../../lib/inline'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../../lib/typst/emitTestDocuments'
import { QuoteContentFields } from './QuoteContentFields'
import type { Lang } from '../../lib/i18n'
import type { BlockNode, OperationResult, PressLayer, TypstDocument } from '../../lib/typst/model/types'

// A quote's two Content fields in the Block panel: Text and a single-line Source, each named by a label row, each
// committed on blur to its own field and its own undo key, the source removed when cleared, a data field's chip
// reachable from the Source through its Field button in a document filled from data.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

const press: PressLayer = { fields: [{ key: 'author', type: 'string' }], samples: [] }

function quote(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('quote', 'quote', { richText: [{ text: 'The passage.' }], richAttribution: [{ text: 'The source' }], ...extra })
}

function current(): BlockNode {
   return findNode(scene.document, 'quote')?.node as BlockNode
}

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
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
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      contentFocus: null,
      focusContent: () => {},
   } as unknown as TypstEditing
   const fields = createElement(QuoteContentFields, { leaf: findNode(document, 'quote')?.node as BlockNode, textPlaceholder: 'Block text' })
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: fields }) }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness) })))
}

function labels(): string[] {
   return Array.from(container.querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

function editables(): HTMLElement[] {
   return Array.from(container.querySelectorAll<HTMLElement>('[data-rich="true"]'))
}

/** Types into an editable the way the panel is used: focus, change its content, blur to commit. */
function typeInto(element: HTMLElement, text: string): void {
   act(() => { element.focus() })
   act(() => { element.textContent = text })
   act(() => { element.blur() })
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

describe('a quote\'s Content fields', () => {
   it('shows Text and Source, each named, with no data buttons in a document without fields', () => {
      scene.document = flowDocument([quote()])
      render()
      expect(labels()).toEqual(['Text', 'Source'])
      expect(editables().map(element => element.textContent)).toEqual(['The passage.', 'The source'])
      expect(container.querySelectorAll('button')).toHaveLength(0)
   })

   it('speaks French', () => {
      scene.document = flowDocument([quote()])
      render('fr')
      expect(labels()).toEqual(['Texte', 'Source'])
   })

   it('shows the stock source placeholder while the source is empty, the slot\'s own when it sets one', () => {
      scene.document = flowDocument([quote({ richText: [], richAttribution: undefined })])
      render()
      expect(editables()[0].getAttribute('data-placeholder')).toBe('Block text')
      expect(editables()[1].getAttribute('data-placeholder')).toBe('Author or source (optional)')

      scene.document = flowDocument([quote({ richText: [], richAttribution: undefined, slot: { label: 'Testimonial', placeholder: '', sourcePlaceholder: 'Name, role' } })])
      render()
      expect(editables()[1].getAttribute('data-placeholder')).toBe('Name, role')
   })

   it('commits the text and the source each to its own field and undo step', () => {
      scene.document = flowDocument([quote()])
      render()
      typeInto(editables()[0], 'Another passage.')
      expect(current().richText).toEqual([{ text: 'Another passage.' }])
      expect(current().richAttribution).toEqual([{ text: 'The source' }])
      typeInto(editables()[1], 'Another source')
      expect(current().richAttribution).toEqual([{ text: 'Another source' }])
      expect(current().richText).toEqual([{ text: 'Another passage.' }])
      expect(commits).toEqual(['typst-text:quote:richText', 'typst-text:quote:attribution'])
   })

   it('removes the source when it is cleared', () => {
      scene.document = flowDocument([quote()])
      render()
      typeInto(editables()[1], '')
      expect('richAttribution' in current()).toBe(false)
      expect(current().richText).toEqual([{ text: 'The passage.' }])
   })

   it('holds a chip in the source and offers Field and Rules on both fields of a document filled from data', () => {
      scene.document = { ...flowDocument([quote({ richAttribution: [{ text: FIELD_CHIP_TEXT, field: 'author' }] })]), press }
      render()
      expect(container.querySelectorAll('button')).toHaveLength(4)
      expect(editables()[1].querySelector('[data-field="author"]')).not.toBeNull()
      expect(labels()).toEqual(['Text', 'Source'])
   })
})
