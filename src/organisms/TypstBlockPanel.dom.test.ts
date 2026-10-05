// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../contexts/ruleBuilder'
import { TypstBlockPanel } from './TypstBlockPanel'
import { findNode } from '../lib/typst/model/nodeIndex'
import { flowDocument, leaf, testMaster } from '../lib/typst/emitTestDocuments'
import type { Lang } from '../lib/i18n'
import type { BlockNode, FlowNode, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The Typst Block panel in sections over a stand-in editing seam that applies each commit: a flow block's Fill-in slot
// section then its own section; a page item holding one slot paragraph speaking for both (the paragraph's section,
// then Page item with Lock, Shows on and Layer before the geometry, then Frame, then Lives on and the note); a placed
// item holding one paragraph showing the paragraph's Alignment, which follows the frame's Align content while unset
// and returns to it through Follow the frame.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument; selectedId: string; templateMode: string | null } = { document: flowDocument([]), selectedId: 'text', templateMode: null }

const at = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 } } as const
const box = { width: { unit: 'mm', value: 80 }, height: { unit: 'mm', value: 30 } } as const

function paragraph(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('text', 'p', { richText: [{ text: 'Claire Vasseur' }], ...extra })
}

function frame(body: FlowNode, extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id: 'box', ...at, ...box, body: [body], ...extra }
}

/** A page item holding `body`, in the template's items. */
function pageItemDocument(body: FlowNode): TypstDocument {
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame(body), align: 'top-left' }] })] })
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
      selectedId: scene.selectedId,
      templateMode: scene.templateMode,
      positionNote: null,
      overlappingItem: null,
      deleteRefused: null,
      slotLabelFocus,
      focusSlotLabel,
      openEditor: () => {},
      select: () => {},
      requestPosition: () => {},
   } as unknown as TypstEditing
   return createElement(RuleBuilderContext.Provider, { value: {} as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(TypstBlockPanel) }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness) })))
}

function sections(): string[] {
   return Array.from(container.querySelectorAll('[data-panel-section]')).map(element => element.getAttribute('data-panel-section') ?? '')
}

function section(title: string): HTMLElement {
   const element = container.querySelector<HTMLElement>(`[data-panel-section="${title}"]`)
   if (element === null) throw new Error(`no ${title} section`)
   return element
}

function header(): string {
   return container.querySelector('.border-b')?.textContent ?? ''
}

function radio(label: string): HTMLButtonElement {
   const button = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(element => element.textContent === label)
   if (button === undefined) throw new Error(`no ${label} option`)
   return button
}

function checkedIn(group: string): string[] {
   const radiogroup = container.querySelector(`[role="radiogroup"][aria-label="${group}"]`)
   return Array.from(radiogroup?.querySelectorAll('[role="radio"][aria-checked="true"]') ?? []).map(element => element.textContent ?? '')
}

function button(label: string): HTMLButtonElement | undefined {
   return Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([role])')).find(element => element.textContent === label)
}

/** Whether `first` comes before `second` in the panel. */
function precedes(first: Element, second: Element): boolean {
   return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

/** The labels of a section's fields, in order. */
function fieldLabels(element: HTMLElement): string[] {
   return Array.from(element.querySelectorAll('span.uppercase')).map(label => label.textContent ?? '').slice(1)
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

describe('the Block panel sections', () => {
   it('opens a flow paragraph with its Fill-in slot section, then its own section', () => {
      scene.document = flowDocument([paragraph({ align: 'right' })])
      scene.selectedId = 'text'
      scene.templateMode = null
      render()
      expect(header()).toBe('ParagraphClaire Vasseur')
      expect(sections()).toEqual(['Paragraph'])
      const slotFields = container.querySelector('[data-slot-fields]')
      expect(slotFields).not.toBeNull()
      expect(precedes(slotFields as Element, section('Paragraph'))).toBe(true)
      expect(fieldLabels(section('Paragraph'))).toEqual(['Content', 'Width', 'Alignment', 'Space above (em)', 'Space below (em)', 'Link id'])
      expect(checkedIn('Alignment')).toEqual(['Align right'])
      expect(button('Follow the frame')).toBeUndefined()
      expect(container.textContent).toContain('Lives on')
      expect(precedes(section('Paragraph'), Array.from(container.querySelectorAll('span')).find(span => span.textContent === 'Lives on') as Element)).toBe(true)
   })

   it('titles a heading section by its kind', () => {
      scene.document = flowDocument([leaf('text', 'h4', { richText: [{ text: 'Subject' }] })])
      scene.selectedId = 'text'
      scene.templateMode = null
      render()
      expect(sections()).toEqual(['Heading'])
   })

   it('speaks for a page item and its slot paragraph: the slot, the paragraph, Page item, Frame, then Lives on and the note', () => {
      scene.document = pageItemDocument(paragraph({ richText: [], slot: { label: 'Recipient address', placeholder: '', overflow: 'warn' } }))
      scene.selectedId = 'box'
      scene.templateMode = 'master'
      render()
      expect(header()).toBe('ParagraphRecipient address')
      expect(sections()).toEqual(['Paragraph', 'Page item', 'Frame'])
      expect(precedes(container.querySelector('[data-slot-fields]') as Element, section('Paragraph'))).toBe(true)
      expect(container.querySelector('[data-slot-fields]')?.textContent).toContain('Overflow')
      expect(fieldLabels(section('Paragraph'))).toContain('Alignment')
      const pageItem = fieldLabels(section('Page item'))
      expect(pageItem.slice(0, 4)).toEqual(['Position', 'Lock', 'Shows on', 'Layer'])
      expect(pageItem.slice(4, 8)).toEqual(['Offset X', 'Offset Y', 'Width', 'Height'])
      expect(fieldLabels(section('Frame'))[0]).toBe('Align content')
      const livesOn = Array.from(container.querySelectorAll('span')).find(span => span.textContent === 'Lives on') as Element
      expect(precedes(section('Frame'), livesOn)).toBe(true)
      expect(container.textContent?.endsWith('Changes apply to every page that uses this template.')).toBe(true)
   })

   it('shows a selected placed item\'s lone paragraph section, its Alignment following the frame while unset', () => {
      scene.document = flowDocument([frame(paragraph(), { contentAlign: { horizontal: 'right', vertical: 'top' } }), leaf('anchor', 'p')])
      scene.selectedId = 'box'
      scene.templateMode = null
      render()
      expect(sections()).toEqual(['Paragraph', 'Placed item', 'Frame'])
      expect(header()).toBe('ParagraphClaire Vasseur')
      expect(checkedIn('Alignment')).toEqual(['Align right'])
      expect(section('Paragraph').textContent).toContain('Follows the frame\'s Align content.')
      expect(button('Follow the frame')).toBeUndefined()
   })

   it('sets the paragraph\'s own alignment in a frame and returns it to the frame in one step', () => {
      scene.document = flowDocument([frame(paragraph({ align: 'center' })), leaf('anchor', 'p')])
      scene.selectedId = 'box'
      scene.templateMode = null
      render()
      expect(checkedIn('Alignment')).toEqual(['Align center'])
      expect(section('Paragraph').textContent).not.toContain('Follows the frame\'s Align content.')
      act(() => button('Follow the frame')?.click())
      expect(current().align).toBeUndefined()
      expect(commits).toEqual(['typst-prop:text:align'])
      expect(checkedIn('Alignment')).toEqual(['Align left'])
      expect(section('Paragraph').textContent).toContain('Follows the frame\'s Align content.')
      expect(button('Follow the frame')).toBeUndefined()
      act(() => radio('Align right').click())
      expect(current().align).toBe('right')
      expect(button('Follow the frame')).toBeDefined()
   })

   it('offers no way back to the frame for a block in the flow', () => {
      scene.document = flowDocument([paragraph({ align: 'center' })])
      scene.selectedId = 'text'
      scene.templateMode = null
      render()
      expect(button('Follow the frame')).toBeUndefined()
      expect(container.textContent).not.toContain('Follows the frame\'s Align content.')
   })

   it('speaks French', () => {
      scene.document = flowDocument([frame(paragraph({ align: 'center' })), leaf('anchor', 'p')])
      scene.selectedId = 'box'
      scene.templateMode = null
      render('fr')
      expect(sections()).toEqual(['Paragraphe', 'Élément placé', 'Cadre'])
      expect(button('Suivre le cadre')).toBeDefined()

      scene.document = pageItemDocument(paragraph())
      scene.templateMode = 'master'
      render('fr')
      expect(sections()).toEqual(['Paragraphe', 'Élément de page', 'Cadre'])
   })
})
