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
import type { BlockNode, FlowNode, GridNode, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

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

describe('a placed item\'s Label', () => {
   function labelInputs(): HTMLInputElement[] {
      return Array.from(container.querySelectorAll<HTMLInputElement>('input[aria-label="Label"]'))
   }

   function placed(): PlacedNode {
      return findNode(scene.document, 'box')?.node as PlacedNode
   }

   function typeInto(field: HTMLInputElement, value: string, commitWith: 'blur' | 'Enter' = 'blur'): void {
      act(() => {
         field.focus()
         field.value = value
         if (commitWith === 'Enter') field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
         else field.blur()
      })
   }

   it('opens the Page item section, shows the derived name until set, and names the header once set, one step each', () => {
      scene.document = pageItemDocument(paragraph())
      scene.selectedId = 'box'
      scene.templateMode = 'master'
      render()
      expect(fieldLabels(section('Page item'))[0]).toBe('Label')
      const [field] = labelInputs()
      expect(section('Page item').contains(field)).toBe(true)
      expect([field.value, field.placeholder]).toEqual(['', 'Claire Vasseur'])
      expect(header()).toBe('ParagraphClaire Vasseur')

      typeInto(field, '  Recipient address ')
      expect(placed().label).toBe('Recipient address')
      expect(header()).toBe('ParagraphRecipient address')
      expect(labelInputs()[0].value).toBe('Recipient address')

      typeInto(labelInputs()[0], 'Address window', 'Enter')
      expect(placed().label).toBe('Address window')

      typeInto(labelInputs()[0], '   ')
      expect('label' in placed()).toBe(false)
      expect(header()).toBe('ParagraphClaire Vasseur')
      expect(commits).toEqual(['typst-prop:box:label', 'typst-prop:box:label', 'typst-prop:box:label'])
   })

   it('names an item holding no lone text block Placed item until it has a label', () => {
      scene.document = flowDocument([frame(paragraph(), { body: [paragraph(), leaf('second', 'p')] }), leaf('anchor', 'p')])
      scene.selectedId = 'box'
      scene.templateMode = null
      render()
      expect(labelInputs()[0].placeholder).toBe('Placed item')
      expect(header()).toBe('Placed itemPlaced item')
      typeInto(labelInputs()[0], 'Notes')
      expect(header()).toBe('Placed itemNotes')
   })

   it('keeps one Label while the lone block is a slot, and carries the name across the Fill-in slot switch', () => {
      scene.document = pageItemDocument(paragraph())
      scene.selectedId = 'box'
      scene.templateMode = 'master'
      render()
      typeInto(labelInputs()[0], 'Recipient address')
      const slotSwitch = container.querySelector<HTMLButtonElement>('[data-slot-fields] [role="checkbox"]') as HTMLButtonElement

      act(() => slotSwitch.click())
      expect(labelInputs()).toHaveLength(1)
      expect(container.querySelector('[data-slot-fields]')?.contains(labelInputs()[0])).toBe(true)
      expect(labelInputs()[0].value).toBe('Recipient address')
      expect(fieldLabels(section('Page item'))).not.toContain('Label')
      expect('label' in placed()).toBe(false)
      expect(header()).toBe('ParagraphRecipient address')

      typeInto(labelInputs()[0], 'Client address')
      expect(header()).toBe('ParagraphClient address')

      act(() => slotSwitch.click())
      expect(labelInputs()).toHaveLength(1)
      expect(section('Page item').contains(labelInputs()[0])).toBe(true)
      expect(labelInputs()[0].value).toBe('Client address')
      expect(placed().label).toBe('Client address')
      expect(commits).toEqual(['typst-prop:box:label', 'typst-prop:text:slot', 'typst-prop:text:slotLabel', 'typst-prop:text:slot'])
   })

   it('speaks French', () => {
      scene.document = pageItemDocument(paragraph())
      scene.selectedId = 'box'
      scene.templateMode = 'master'
      render('fr')
      expect(fieldLabels(section('Élément de page'))[0]).toBe('Libellé')
   })
})

describe('the Grid cell section', () => {
   function footerDocument(cellExtra: Partial<GridNode['cells'][number]> = {}, gridExtra: Partial<GridNode> = {}, number: FlowNode = { kind: 'pageNumber', id: 'number', style: 'pageOf' }): TypstDocument {
      const grid: GridNode = {
         kind: 'grid', id: 'footer', columns: [{ kind: 'fr', value: 1 }, { kind: 'length', length: { unit: 'mm', value: 40 } }],
         cells: [{ id: 'legal', body: [leaf('legal-lines', 'p', { richText: [{ text: 'IBAN' }] })] }, { id: 'number-cell', body: [number], ...cellExtra }],
         ...gridExtra,
      }
      return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ footer: [grid] })] })
   }

   function numberCell(): GridNode['cells'][number] {
      const grid = scene.document.masters[0].footer?.[0] as GridNode
      return grid.cells[1]
   }

   function iconOption(label: string): HTMLButtonElement {
      const button = Array.from(section('Grid cell').querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(element => element.textContent === label)
      if (button === undefined) throw new Error(`no ${label} option`)
      return button
   }

   it('follows the grid row\'s Vertical align until set, and sets the cell\'s Align content, one step each', () => {
      scene.document = footerDocument({}, { verticalAlign: 'bottom' })
      scene.selectedId = 'number'
      scene.templateMode = 'master'
      render()
      expect(sections()).toEqual(['Page number', 'Grid cell'])
      expect(fieldLabels(section('Grid cell'))).toEqual(['Align content'])
      expect(section('Grid cell').textContent).toContain('Follows the grid row\'s Vertical align.')
      expect(iconOption('Bottom').getAttribute('aria-checked')).toBe('true')
      expect(iconOption('Left').getAttribute('aria-checked')).toBe('true')

      act(() => iconOption('Right').click())
      expect(numberCell().align).toBe('right')
      act(() => iconOption('Top').click())
      expect(numberCell().verticalAlign).toBe('top')
      expect(section('Grid cell').textContent).not.toContain('Follows the grid row\'s Vertical align.')
      act(() => button('Follow the grid row')?.click())
      expect('verticalAlign' in numberCell()).toBe(false)
      expect(iconOption('Bottom').getAttribute('aria-checked')).toBe('true')
      expect(commits).toEqual(['typst-prop:number-cell:cell-align', 'typst-prop:number-cell:cell-align', 'typst-prop:number-cell:cell-align'])
   })

   it('has a paragraph in the cell follow the cell\'s Align content, and return to it in one step', () => {
      scene.document = footerDocument({ align: 'right' }, {}, paragraph({ align: 'center' }))
      scene.selectedId = 'text'
      scene.templateMode = 'master'
      render()
      expect(sections()).toEqual(['Paragraph', 'Grid cell'])
      expect(checkedIn('Alignment')).toEqual(['Align center'])
      act(() => button('Follow the cell')?.click())
      expect(current().align).toBeUndefined()
      expect(checkedIn('Alignment')).toEqual(['Align right'])
      expect(section('Paragraph').textContent).toContain('Follows the cell\'s Align content.')
      expect(button('Follow the cell')).toBeUndefined()
   })

   it('shows no Grid cell section outside a cell', () => {
      scene.document = flowDocument([paragraph()])
      scene.selectedId = 'text'
      scene.templateMode = null
      render()
      expect(sections()).not.toContain('Grid cell')
   })

   it('speaks French', () => {
      scene.document = footerDocument()
      scene.selectedId = 'number'
      scene.templateMode = 'master'
      render('fr')
      expect(sections()).toEqual(['Numéro de page', 'Cellule de grille'])
      expect(section('Cellule de grille').textContent).toContain('Suit l\'alignement vertical de la rangée de grille.')
   })
})
