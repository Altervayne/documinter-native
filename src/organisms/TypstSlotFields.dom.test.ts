// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstSlotFields } from './TypstSlotFields'
import { findNode } from '../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { Lang } from '../lib/i18n'
import type { BlockNode, FlowNode, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The Block panel's Fill-in slot section over a stand-in editing seam that applies each commit: nothing on a block
// that is not a slot (the section's plus makes it one), then its placeholder and, only inside a fixed-size placed
// frame, its overflow rule with the reset back to Warn, each change one undo step, the block's text and formatting
// untouched.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const

function block(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('text', 'p', { richText: [{ text: 'Claire Vasseur' }], align: 'right', ...extra })
}

function inFrame(body: FlowNode, size: Partial<PlacedNode>): TypstDocument {
   return flowDocument([{ kind: 'placed', id: 'box', ...at, body: [body], ...size }, leaf('anchor', 'p')])
}

function current(): BlockNode {
   return findNode(scene.document, 'text')?.node as BlockNode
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
   const [slotLabelFocus, focusSlotLabel] = useState<string | null>(null)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      slotLabelFocus,
      focusSlotLabel,
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(TypstSlotFields, { leaf: findNode(document, 'text')?.node as BlockNode }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness) })))
}

function input(label: string): HTMLInputElement {
   const field = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
   if (field === null) throw new Error(`no ${label} field`)
   return field
}

function option(label: string): HTMLButtonElement {
   const button = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(element => element.textContent === label)
   if (button === undefined) throw new Error(`no ${label} option`)
   return button
}

function typeInto(field: HTMLInputElement, value: string): void {
   act(() => {
      field.focus()
      field.value = value
      field.blur()
   })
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

describe('the Fill-in slot section', () => {
   it('shows nothing on a block that is not a slot', () => {
      scene.document = flowDocument([block()])
      render()
      expect(container.textContent).toBe('')
   })

   it('commits the placeholder on leaving its field', () => {
      scene.document = flowDocument([block({ slot: { label: 'Recipient', placeholder: '' } })])
      render()
      expect(container.textContent).toContain('Each document fills it in; a template keeps it empty.')
      expect(input('Placeholder').placeholder).toBe('Recipient')
      typeInto(input('Placeholder'), 'Name and address')
      expect(current().slot).toEqual({ label: 'Recipient', placeholder: 'Name and address' })
      expect(current()).toMatchObject({ type: 'p', align: 'right', richText: [{ text: 'Claire Vasseur' }] })
      expect(commits).toEqual(['typst-prop:text:slotPlaceholder'])
      expect(container.querySelector('[role="radiogroup"]')).toBeNull()
   })

   it('offers the overflow rule only inside a placed frame of a set height, and resets it to Warn', () => {
      scene.document = inFrame(block({ slot: { label: 'Slot', placeholder: '' } }), { width: { unit: 'mm', value: 80 } })
      render()
      expect(container.querySelector('[role="radiogroup"]')).toBeNull()

      scene.document = inFrame(block({ slot: { label: 'Slot', placeholder: '', overflow: 'warn' } }), { width: { unit: 'mm', value: 80 }, height: { unit: 'mm', value: 20 } })
      render()
      expect(option('Warn').getAttribute('aria-checked')).toBe('true')
      act(() => option('Shrink text').click())
      expect(current().slot?.overflow).toBe('shrink')
      expect(container.textContent).toContain('Smallest size')
      expect(container.textContent).toContain('8 pt')
      const reset = container.querySelector<HTMLButtonElement>('[data-field-reset]')
      expect(reset?.title).toBe('Reset to Warn')
      act(() => reset?.click())
      expect(current().slot).toEqual({ label: 'Slot', placeholder: '' })
      expect(commits).toEqual(['typst-prop:text:slotOverflow', 'typst-prop:text:slotOverflow'])
   })

   it('speaks French', () => {
      scene.document = flowDocument([block({ slot: { label: 'Client', placeholder: '' } })])
      render('fr')
      expect(container.textContent).toContain('Chaque document la remplit ; un modèle la garde vide.')
      expect(input('Texte indicatif').value).toBe('')
   })
})
