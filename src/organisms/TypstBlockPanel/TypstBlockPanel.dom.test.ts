// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstCommitOptions, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstBlockPanel } from '.'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { flowDocument, imageLeaf, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import type { Lang } from '../../lib/i18n'
import type { Visibility } from '../../lib/typst/model/ruleTypes'
import type { BlockNode, FlowNode, GridNode, OperationResult, PlacedNode, PressLayer, TypstDocument } from '../../lib/typst/model/types'

// The Typst Block panel over a stand-in editing seam that applies each commit: one section order for every node,
// named by concern, the kind and the name in the header (renamed there for a placed item and a slot), collapse
// remembered per section across nodes, the changed dot and a field's reset, the optional sections' plus and minus,
// the warning mark on a collapsed section, the Data section's rule, and every field the panel had before it was
// reorganized still reachable per node kind.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let commitOptions: (TypstCommitOptions | undefined)[]
interface Scene {
   document:        TypstDocument
   selectedId:      string | null
   templateMode:    string | null
   overlappingItem: string | null
   selectedGuide:   { masterId: string; guideId: string } | null
}
const scene: Scene = { document: flowDocument([]), selectedId: 'text', templateMode: null, overlappingItem: null, selectedGuide: null }

const at = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 } } as const
const box = { width: { unit: 'mm', value: 80 }, height: { unit: 'mm', value: 30 } } as const
const press: PressLayer = { fields: [{ key: 'status', type: 'string' }], samples: [] }
const shown: Visibility = { mode: 'showWhen', condition: { join: 'all', terms: [{ path: 'status', operator: 'present' }] } }

function paragraph(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('text', 'p', { richText: [{ text: 'Claire Vasseur' }], ...extra })
}

function frame(body: FlowNode, extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id: 'box', ...at, ...box, body: [body], ...extra }
}

function table(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('table', 'table', { richHeaders: [[{ text: 'Item' }], [{ text: 'Amount' }]], richRows: [[[{ text: 'Paper' }], [{ text: '4' }]]], ...extra })
}

/** A page item holding `body`, in the template's items. */
function pageItemDocument(body: FlowNode, extra: Partial<PlacedNode> = {}): TypstDocument {
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame(body), align: 'top-left', ...extra }] })] })
}

function footerDocument(number: FlowNode = { kind: 'pageNumber', id: 'number', style: 'pageOf' }): TypstDocument {
   const grid: GridNode = {
      kind: 'grid', id: 'footer', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
      cells: [{ id: 'legal', body: [leaf('legal-lines', 'p', { richText: [{ text: 'IBAN' }] })] }, { id: 'number-cell', body: [number] }],
   }
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ footer: [grid] })] })
}

function withData(document: TypstDocument): TypstDocument {
   return { ...document, press }
}

function nodeOf<Kind extends FlowNode>(id: string): Kind {
   return findNode(scene.document, id)?.node as Kind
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
   const [nameFocus, focusName] = useState<string | null>(null)
   const [selectedId, select] = useState<string | null>(scene.selectedId)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions) => {
         commitOptions.push(options)
         return applyCommit(undoKind, operation, setDocument)
      },
      selectedId,
      templateMode: scene.templateMode,
      positionNote: null,
      overlappingItem: scene.overlappingItem,
      deleteRefused: null,
      nameFocus,
      focusName,
      selectedGuide: selectedId === null ? scene.selectedGuide : null,
      selectGuide: () => {},
      guideFieldFocus: null,
      focusGuideField: () => {},
      openEditor: () => {},
      select,
      reveal: select,
      requestPosition: () => {},
      noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   const panel = createElement(TypstBlockPanel)
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: panel }) }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
}

function show(document: TypstDocument, selectedId: string | null, templateMode: string | null = null, lang: Lang = 'en'): void {
   scene.document = document
   scene.selectedId = selectedId
   scene.templateMode = templateMode
   render(lang)
}

function sections(): string[] {
   return Array.from(container.querySelectorAll('[data-panel-section]')).map(element => element.getAttribute('data-panel-section') ?? '')
}

function section(id: string): HTMLElement {
   const element = container.querySelector<HTMLElement>(`[data-panel-section="${id}"]`)
   if (element === null) throw new Error(`no ${id} section`)
   return element
}

function sectionTitles(): string[] {
   return Array.from(container.querySelectorAll('[data-panel-section] > div > button:first-child')).map(element => element.textContent ?? '')
}

function labels(within: Element = container): string[] {
   return Array.from(within.querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

function headerKind(): string {
   return container.querySelector('[data-panel-kind]')?.textContent ?? ''
}

function headerName(): string {
   return container.querySelector('[data-panel-name]')?.textContent ?? ''
}

function button(label: string, within: Element = container): HTMLButtonElement | undefined {
   return Array.from(within.querySelectorAll<HTMLButtonElement>('button')).find(element => element.textContent === label || element.getAttribute('aria-label') === label)
}

function click(element: Element | undefined): void {
   if (element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function resetOf(label: string): HTMLButtonElement | undefined {
   return Array.from(container.querySelectorAll<HTMLButtonElement>('[data-field-reset]')).find(element => element.getAttribute('aria-label')?.startsWith(`${label}: `))
}

function toggle(id: string): void {
   click(section(id).querySelector('button') ?? undefined)
}

function isOpen(id: string): boolean {
   return section(id).querySelector('button')?.getAttribute('aria-expanded') === 'true'
}

function typeInto(field: HTMLInputElement, value: string, commitWith: 'blur' | 'Enter' = 'blur'): void {
   act(() => {
      field.focus()
      field.value = value
      if (commitWith === 'Enter') field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      else field.blur()
   })
}

function renameField(): HTMLInputElement {
   const field = container.querySelector<HTMLInputElement>('input[aria-label="Rename"]')
   if (field === null) throw new Error('no rename field')
   return field
}

/** Adds every optional section still on its plus. */
function addEveryOptional(): void {
   for (;;) {
      const add = container.querySelector<HTMLButtonElement>('button[aria-label^="Add: "]')
      if (add === null) return
      click(add)
   }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commitOptions = []
   commits = []
   scene.overlappingItem = null
   scene.selectedGuide = null
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the section order', () => {
   it('opens a flow paragraph, its text typed on the page, with its slot, layout, placed items and link, then Lives on', () => {
      show(flowDocument([paragraph()]), 'text')
      expect([headerKind(), headerName()]).toEqual(['Paragraph', 'Claire Vasseur'])
      expect(sections()).toEqual(['slot', 'text', 'layout', 'placedItems', 'link'])
      expect(sectionTitles()).toEqual(['Fill-in slot', 'Text', 'Layout', 'Placed items', 'Link'])
      expect(labels(section('layout'))).toEqual(['Width', 'Alignment', 'Space above', 'Space below'])
      expect(isOpen('slot')).toBe(false)
      expect(button('Add: Fill-in slot')).toBeDefined()
      expect(labels().at(-1)).toBe('Lives on')
   })

   it('gives a table its size in the header and its caption in Content', () => {
      show(flowDocument([table()]), 'table')
      expect(headerKind()).toBe('Table')
      expect(container.querySelector('[data-panel-summary]')?.textContent).toBe('2 col \u00d7 1 row + header')
      expect(sections()).toEqual(['content', 'columns', 'rowsLines', 'layout', 'placedItems', 'link'])
      expect(labels(section('columns'))).toEqual(['Column alignment', 'Column widths'])
      expect(labels(section('rowsLines'))).toEqual(['Header row', 'Lines', 'Line color'])
      expect(button('Edit in window')?.disabled).toBe(false)
   })

   it('speaks for a placed item and its lone paragraph in one order, the kind Placed item', () => {
      show(withData(flowDocument([frame(paragraph()), leaf('anchor', 'p')])), 'box')
      expect(headerKind()).toBe('Placed item')
      expect(sections()).toEqual(['slot', 'text', 'layout', 'placement', 'frame', 'frameStyle', 'data', 'link'])
      expect(labels(section('placement'))).toEqual(['Position', 'Anchor', 'Offset X', 'Offset Y', 'Layer'])
      expect(labels(section('frame'))).toEqual(['Width', 'Height', 'Rotation', 'Align content'])
      expect(labels(section('data')).filter(label => label === 'Visibility')).toHaveLength(1)
      expect(container.textContent).toContain('Moves with')
   })

   it('adds Page template to a page item in template mode, and the item and its slot share one name', () => {
      show(pageItemDocument(paragraph({ richText: [], slot: { label: 'Recipient address', placeholder: '', overflow: 'warn' } })), 'box', 'master')
      expect([headerKind(), headerName()]).toEqual(['Page item', 'Recipient address'])
      expect(sections()).toEqual(['slot', 'text', 'layout', 'placement', 'frame', 'frameStyle', 'template', 'link'])
      expect(labels(section('slot'))).toEqual(['Placeholder', 'Overflow'])
      expect(labels(section('template'))).toEqual(['Lock', 'Shows on'])
      expect(container.textContent?.endsWith('Changes apply to every page that uses this template.')).toBe(true)
   })

   it('gives a flow image its picture with Replace and its caption in Content', () => {
      show(flowDocument([imageLeaf('image', 'a.png', { caption: 'Cover proof' })]), 'image')
      expect(sections()).toEqual(['content', 'layout', 'placedItems', 'link'])
      expect(labels(section('content'))).toEqual(['Image', 'Caption', 'Caption style'])
      expect(button('Replace...', section('content'))).toBeDefined()
      expect(labels(section('layout'))).toContain('Height (px)')
   })

   it('puts a grid cell\'s Align content in Frame', () => {
      show(footerDocument(), 'number', 'master')
      expect(sections()).toEqual(['content', 'frame'])
      expect(labels(section('content'))).toEqual(['Number style'])
      expect(labels(section('frame'))).toEqual(['Grid cell: Align content', 'Fill'])
   })

   it('speaks French', () => {
      show(flowDocument([frame(paragraph()), leaf('anchor', 'p')]), 'box', null, 'fr')
      expect(headerKind()).toBe('Élément placé')
      expect(sectionTitles()).toEqual(['Zone à remplir', 'Texte', 'Mise en page', 'Emplacement', 'Cadre', 'Style du cadre', 'Lien'])
   })
})

describe('the Data section', () => {
   it('never shows for a page number, even on a data document', () => {
      show(withData(footerDocument()), 'number', 'master')
      expect(sections()).not.toContain('data')
   })

   it('shows rules a document without fields still holds', () => {
      show(flowDocument([paragraph({ rules: { visibility: shown } })]), 'text')
      expect(sections()).toContain('data')
      expect(section('data').querySelector('[data-section-changed]')).not.toBeNull()
   })

   it('lists a placed item\'s lone paragraph under Inside this block, its own rules one click away', () => {
      show(withData(flowDocument([frame(paragraph({ rules: { visibility: shown } })), leaf('anchor', 'p')])), 'box')
      const lone = section('data').querySelector('[data-inside-lone="text"]')
      expect(lone?.textContent).toContain('Paragraph "Claire Vasseur"')
      expect(lone?.textContent).toContain('Show when')
      expect(labels(section('data')).filter(label => label === 'Visibility')).toHaveLength(1)
      click(lone?.querySelector('button') ?? undefined)
      expect(labels(section('data')).filter(label => label === 'Visibility')).toHaveLength(2)
   })
})

describe('collapsed sections', () => {
   it('stay collapsed for every node and across sessions, and collapse or expand all from More', () => {
      show(flowDocument([paragraph(), leaf('second', 'callout', { style: 'info', richText: [{ text: 'Subject' }] })]), 'text')
      toggle('layout')
      expect(isOpen('layout')).toBe(false)
      expect(labels(section('layout'))).toEqual([])
      expect(JSON.parse(localStorage.getItem('documinter-panel-block-folds') ?? '[]')).toEqual(['layout'])

      show(scene.document, 'second')
      expect(isOpen('layout')).toBe(false)
      expect(isOpen('content')).toBe(true)

      click(button('More actions'))
      click(button('Collapse all sections', document.body))
      expect(sections().filter(id => isOpen(id))).toEqual([])
      click(button('More actions'))
      click(button('Expand all sections', document.body))
      expect(isOpen('layout')).toBe(true)
   })

   it('mark a warning they hide', () => {
      scene.overlappingItem = 'box'
      show(flowDocument([frame(paragraph()), leaf('anchor', 'p')]), 'box')
      expect(section('placement').textContent).toContain('Covers text.')
      expect(section('placement').querySelector('[data-section-warning]')).toBeNull()
      toggle('placement')
      expect(section('placement').querySelector('[data-section-warning]')?.getAttribute('title')).toBe('Holds a warning')
   })

   it('draw the panel header and every section header in the front layer, a hairline under an open one', () => {
      show(flowDocument([paragraph()]), 'text')
      expect(container.querySelector('[data-panel-header]')?.classList.contains('bg-panel-head')).toBe(true)
      const headerOf = (id: string): Element | null => section(id).firstElementChild
      expect(sections().every(id => headerOf(id)?.classList.contains('bg-panel-head'))).toBe(true)
      expect(headerOf('layout')?.classList.contains('border-b')).toBe(true)
      toggle('layout')
      expect(headerOf('layout')?.classList.contains('border-b')).toBe(false)
   })
})

describe('changed values', () => {
   it('mark their section and reset each field to its default in one step', () => {
      show(flowDocument([paragraph({ align: 'right', spaceBelowPt: 13.2 })]), 'text')
      expect(section('layout').querySelector('[data-section-changed]')).not.toBeNull()
      expect(section('placedItems').querySelector('[data-section-changed]')).toBeNull()
      expect(resetOf('Alignment')?.title).toBe('Reset to Align left, Default')
      expect(resetOf('Width')).toBeUndefined()
      click(resetOf('Alignment'))
      expect(nodeOf<BlockNode>('text').align).toBeUndefined()
      click(resetOf('Space below'))
      expect(nodeOf<BlockNode>('text').spaceBelowPt).toBeUndefined()
      expect(commits).toEqual(['typst-prop:text:align', 'typst-prop:text:spaceBelowPt'])
      expect(section('layout').querySelector('[data-section-changed]')).toBeNull()
   })

   it('reset a frame\'s rotation, and its style through the reset or the minus', () => {
      show(flowDocument([frame(paragraph(), { rotation: -10, frame: { stroke: { widthPt: 2, color: '#c0392b' }, radius: { unit: 'mm', value: 2 } } }), leaf('anchor', 'p')]), 'box')
      expect(resetOf('Rotation')?.title).toBe('Reset to 0 deg')
      click(resetOf('Rotation'))
      expect(nodeOf<PlacedNode>('box').rotation).toBeUndefined()
      click(resetOf('Border'))
      expect(nodeOf<PlacedNode>('box').frame).toEqual({ radius: { unit: 'mm', value: 2 } })
      click(button('Remove: Frame style'))
      expect(nodeOf<PlacedNode>('box').frame).toBeUndefined()
      expect(button('Add: Frame style')).toBeDefined()
   })
})

describe('optional sections', () => {
   it('add a link id with the plus and drop it with the minus', () => {
      show(flowDocument([paragraph()]), 'text')
      click(button('Add: Link'))
      const field = container.querySelector<HTMLInputElement>('input[aria-label="Link id"]')
      expect(document.activeElement).toBe(field)
      click(button('Remove: Link'))
      expect(button('Add: Link')).toBeDefined()

      show(flowDocument([paragraph({ handle: 'terms' })]), 'text')
      click(button('Remove: Link'))
      expect('handle' in nodeOf<BlockNode>('text') && nodeOf<BlockNode>('text').handle !== undefined).toBe(false)
   })

   it('turn a block into a slot with the plus, its label taking the focus in the header, and back with the minus', () => {
      show(flowDocument([paragraph({ align: 'right' })]), 'text')
      click(button('Add: Fill-in slot'))
      expect(nodeOf<BlockNode>('text').slot).toEqual({ label: 'Claire Vasseur', placeholder: '' })
      const label = renameField()
      expect(document.activeElement).toBe(label)
      expect([label.selectionStart, label.selectionEnd]).toEqual([0, 'Claire Vasseur'.length])
      typeInto(label, 'Recipient', 'Enter')
      expect(nodeOf<BlockNode>('text').slot?.label).toBe('Recipient')
      expect(headerName()).toBe('Recipient')
      click(button('Remove: Fill-in slot'))
      expect(nodeOf<BlockNode>('text')).not.toHaveProperty('slot')
      expect(nodeOf<BlockNode>('text')).toMatchObject({ align: 'right', richText: [{ text: 'Claire Vasseur' }] })
      expect(commits).toEqual(['typst-prop:text:slot', 'typst-prop:text:slotLabel', 'typst-prop:text:slot'])
   })
})

describe('the header name', () => {
   it('renames a placed item in place, an emptied name going back to the one it goes by', () => {
      show(flowDocument([frame(paragraph()), leaf('anchor', 'p')]), 'box')
      expect(headerName()).toBe('Claire Vasseur')
      click(container.querySelector('button[title="Rename"]') ?? undefined)
      expect(renameField().placeholder).toBe('Claire Vasseur')
      typeInto(renameField(), '  PAID stamp ', 'Enter')
      expect(nodeOf<PlacedNode>('box').label).toBe('PAID stamp')
      expect(headerName()).toBe('PAID stamp')
      click(container.querySelector('button[title="Rename"]') ?? undefined)
      typeInto(renameField(), '   ')
      expect('label' in nodeOf<PlacedNode>('box')).toBe(false)
      expect(headerName()).toBe('Claire Vasseur')
      expect(commits).toEqual(['typst-prop:box:label', 'typst-prop:box:label'])
   })

   it('keeps a slot named: an empty name is refused', () => {
      show(flowDocument([paragraph({ slot: { label: 'Client', placeholder: '' } })]), 'text')
      expect(headerName()).toBe('Client')
      click(container.querySelector('button[title="Rename"]') ?? undefined)
      typeInto(renameField(), '  ')
      expect(nodeOf<BlockNode>('text').slot?.label).toBe('Client')
      expect(commits).toEqual([])
   })

   it('is not renamed on a block that takes no name', () => {
      show(flowDocument([paragraph()]), 'text')
      expect(container.querySelector('button[title="Rename"]')).toBeNull()
   })
})

describe('every field of the panel before its reorganization', () => {
   // Per node kind, the labels the panel showed then; each is reachable now, every optional section added.
   const cases: { name: string; scene: () => [TypstDocument, string, string | null]; labels: string[] }[] = [
      {
         name:   'a paragraph of a data document',
         scene:  () => [withData(flowDocument([paragraph()])), 'text', null],
         labels: ['Style', 'Text color', 'Width', 'Alignment', 'Space above', 'Space below', 'Link id', 'Visibility', 'Style rules'],
      },
      {
         name:   'a slot in a frame of a set height',
         scene:  () => [flowDocument([frame(paragraph({ slot: { label: 'Slot', placeholder: '', overflow: 'shrink' } })), leaf('anchor', 'p')]), 'text', null],
         labels: ['Placeholder', 'Overflow', 'Smallest size', 'Style', 'Text color', 'Width', 'Alignment', 'Link id'],
      },
      {
         name:   'a table repeating a row, with a cell rule',
         scene:  () => [withData(flowDocument([table({ rowBindings: [{ row: 0, repeat: 'status' }], cellRules: [{ row: 0, column: 1, rules: { visibility: shown } }] })])), 'table', null],
         labels: ['Repeats', 'Column alignment', 'Column widths', 'Header row', 'Lines', 'Width', 'Alignment', 'Space above', 'Space below', 'Link id', 'Visibility', 'Style rules', 'Inside this block'],
      },
      {
         name:   'a flow image',
         scene:  () => [flowDocument([imageLeaf('image', 'a.png')]), 'image', null],
         labels: ['Width', 'Alignment', 'Space above', 'Space below', 'Height (px)', 'Caption', 'Link id'],
      },
      {
         name:   'an image alone in a frame',
         scene:  () => [flowDocument([frame(imageLeaf('image', 'a.png')), leaf('anchor', 'p')]), 'image', null],
         labels: ['Fit', 'Caption', 'Link id'],
      },
      {
         name:   'a title of a data document',
         scene:  () => [withData(flowDocument([{ kind: 'title', id: 'title', richText: [{ text: 'Invoice' }] }])), 'title', null],
         labels: ['Style', 'Text color', 'Width', 'Alignment', 'Space above', 'Space below', 'Visibility', 'Style rules'],
      },
      {
         name:   'a grid row',
         scene:  () => [flowDocument([{ kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ id: 'one', body: [] }, { id: 'two', body: [] }] }]), 'grid', null],
         labels: ['Columns', 'Column widths', 'Gap', 'Vertical align'],
      },
      {
         name:   'a page number',
         scene:  () => [footerDocument(), 'number', 'master'],
         labels: ['Number style', 'Grid cell: Align content'],
      },
      {
         name:   'a placed item of a data document',
         scene:  () => [withData(flowDocument([frame(paragraph()), leaf('anchor', 'p')])), 'box', null],
         labels: ['Position', 'Anchor', 'Layer', 'Offset X', 'Offset Y', 'Width', 'Height', 'Rotation', 'Align content', 'Border', 'Corner radius', 'Padding', 'Fill', 'Visibility', 'Style rules', 'Inside this block', 'Style', 'Text color', 'Alignment', 'Space above', 'Link id'],
      },
      {
         name:   'a page item in template mode',
         scene:  () => [pageItemDocument(imageLeaf('logo', 'logo.png')), 'box', 'master'],
         labels: ['Image', 'Position', 'Offset X', 'Offset Y', 'Layer', 'Width', 'Height', 'Rotation', 'Fit', 'Lock', 'Shows on', 'Border', 'Fill'],
      },
   ]

   for (const entry of cases) {
      it(`keeps every field of ${entry.name}`, () => {
         const [document, selectedId, templateMode] = entry.scene()
         show(document, selectedId, templateMode)
         addEveryOptional()
         const shownLabels = labels()
         for (const label of entry.labels) expect(shownLabels, label).toContain(label)
      })
   }

   it('keeps the content of flow text while the page template is edited, and leaves it out of page item text typed on the page', () => {
      show(withData(flowDocument([frame(paragraph()), leaf('anchor', 'p')])), 'box')
      expect(sections()).not.toContain('content')
      show(pageItemDocument(paragraph()), 'box')
      expect(sections()).toEqual([])
      show(flowDocument([paragraph()]), 'text', 'master')
      expect(section('content').querySelector('[data-rich="true"]')).not.toBeNull()
      expect(container.querySelector('button[title="Rename"]')).toBeNull()
   })

   it('leaves out the Content field of text typed on the page, a title\'s included, a callout keeping its color', () => {
      show(pageItemDocument(paragraph({ slot: { label: 'Recipient', placeholder: '' } })), 'box')
      expect(sections()).toEqual([])
      show(flowDocument([leaf('note', 'callout', { style: 'info', richText: [{ text: 'Info' }] })]), 'note')
      expect(section('content').querySelector('[data-rich="true"]')).toBeNull()
      expect(section('content').textContent).not.toBe('')
      show(flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Mot' }], richAttribution: [{ text: 'Auteur' }] })]), 'quote')
      expect(sections()).not.toContain('content')
      show(flowDocument([{ kind: 'title', id: 'title', richText: [{ text: 'Invoice' }] }]), 'title')
      expect(sections()).not.toContain('content')
      show(flowDocument([paragraph()]), 'text', 'master')
      expect(section('content').querySelector('[data-rich="true"]')).not.toBeNull()
   })

   it('keeps the name of a placed item and the size of a table and a grid in the header', () => {
      show(flowDocument([frame(paragraph(), { label: 'Stamp' }), leaf('anchor', 'p')]), 'box')
      expect(headerName()).toBe('Stamp')
      show(flowDocument([{ kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ id: 'one', body: [] }, { id: 'two', body: [] }] }]), 'grid')
      expect(container.querySelector('[data-panel-summary]')?.textContent).toBe('2 cells')
      expect(container.textContent).toContain('Cells share the text flow')
   })
})

describe('a selected guide', () => {
   const guided = flowDocument([paragraph()], {
      masters: [testMaster({ id: 'letter', name: 'Letterhead', guides: [{ id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } }] })],
   })

   it('shows the Guides section of its template alone outside template mode, Paper and Margins left to template mode', () => {
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      show(guided, null)
      expect(sections()).toEqual(['guides'])
      expect(headerName()).toBe('Letterhead')
      expect(container.querySelector('[data-guide-row="totals"] [data-selected]')).not.toBeNull()
   })

   it('shows the whole template settings in template mode, its row marked', () => {
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      show(guided, null, 'letter')
      expect(sections()).toEqual(['paper', 'margins', 'guides'])
      expect(container.querySelector('[data-guide-row="totals"] [data-selected]')).not.toBeNull()
   })

   it('gives way to a selected node', () => {
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      show(guided, 'text')
      expect(sections()).not.toContain('guides')
   })
})

describe('an SVG image', () => {
   const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"><rect width="4" height="2"/></svg>'
   const SVG = `data:image/svg+xml;base64,${btoa(SVG_TEXT)}`
   const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
   const MISLABELED = `data:image/svg+xml;base64,${btoa('not a drawing')}`

   function headerBadge(): Element | null {
      return container.querySelector('[data-panel-header] [data-vector-badge]')
   }

   function pictureBadge(): Element | null {
      return Array.from(container.querySelectorAll('[data-vector-badge]')).find(badge => badge.closest('[data-panel-header]') === null) ?? null
   }

   it('carries the Vector badge in the header and the Picture field, with the fixed-colors note under it', () => {
      show(flowDocument([frame(imageLeaf('image', SVG))]), 'box')
      expect(headerBadge()?.textContent).toBe('Vector')
      expect(pictureBadge()?.textContent).toBe('Vector')
      expect(container.querySelector('[data-vector-note]')?.textContent).toBe('Its colors are fixed in the file. Text in it uses the bundled fonts. Filters are drawn as pixels in the PDF.')
   })

   it('shows the same on the image itself, selected inside its frame', () => {
      show(flowDocument([frame(imageLeaf('image', SVG))]), 'image')
      expect(headerBadge()).not.toBeNull()
      expect(container.querySelector('[data-vector-note]')).not.toBeNull()
   })

   it('says the badge and the note in French', () => {
      show(flowDocument([imageLeaf('image', SVG)]), 'image', null, 'fr')
      expect(headerBadge()?.textContent).toBe('Vectoriel')
      expect(container.querySelector('[data-vector-note]')?.textContent).toBe('Ses couleurs sont fixées dans le fichier. Le texte utilise les polices fournies. Les filtres sont rastérisés dans le PDF.')
   })

   it('leaves a PNG and a mislabeled payload with no badge and no note', () => {
      for (const source of [PNG, MISLABELED]) {
         show(flowDocument([frame(imageLeaf('image', source))]), 'box')
         expect(container.querySelector('[data-vector-badge]')).toBeNull()
         expect(container.querySelector('[data-vector-note]')).toBeNull()
      }
   })
})

describe('a block\'s own look', () => {
   const fieldNamed = (name: string): HTMLElement => container.querySelector<HTMLElement>(`[data-style-field="${name}"]`) as HTMLElement
   const sourceOf = (name: string): string | undefined => fieldNamed(name).querySelector('[data-style-source]')?.textContent ?? undefined
   const inputOf = (name: string): HTMLInputElement => fieldNamed(name).querySelector('input') as HTMLInputElement
   const checkOf = (name: string): HTMLElement => fieldNamed(name).querySelector('[role="checkbox"]') as HTMLElement
   const text = (): BlockNode => nodeOf<BlockNode>('text')
   const enter = (input: HTMLInputElement, value: string): void => {
      act(() => input.focus())
      act(() => {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      act(() => input.blur())
   }
   const justified: TypstDocument['styles'] = { base: 'plain', text: { justify: true, paragraphSpacingPt: 8 } }

   it('names the style and follows its color until one is chosen, each choice one step', () => {
      show(flowDocument([leaf('text', 'quote', { richText: [{ text: 'Mot' }] })], { styles: { base: 'plain', named: { quote: { color: '#44506b' } } } }), 'text')
      expect(section('text').querySelector('[data-text-style]')?.textContent).toBe('Quote')
      expect([fieldNamed('color').querySelector('[data-style-color]')?.textContent, sourceOf('color')]).toEqual(['#44506b', 'Quote'])
      click(fieldNamed('color').querySelector('[data-style-accent-chip]') ?? undefined)
      expect(text().color).toBe('accent')
      expect(commitOptions).toEqual([{ coalesce: false }])
      expect(fieldNamed('color').querySelector('[data-style-own]')?.textContent).toBe('This block only')
      expect(section('text').querySelector('[data-section-changed]')).not.toBeNull()
      expect(resetOf('Text color')?.title).toBe('Reset to #44506b, Quote')
      click(resetOf('Text color'))
      expect(text().color).toBeUndefined()
      expect(commits).toHaveLength(2)
   })

   const own: TypstDocument['styles'] = { base: 'plain', custom: [{ id: 'legal', name: 'Legal note', look: { color: '#44506b', spaceAbovePt: 18 } }] }
   const openPicker = (): HTMLElement[] => {
      click(section('text').querySelector('[data-text-style] [role="combobox"]') ?? undefined)
      return Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
   }

   it('puts a paragraph in a style of the document\'s own and back, each choice one step, its values named by it', () => {
      show(flowDocument([paragraph()], { styles: own }), 'text')
      expect(openPicker().map(option => option.textContent)).toEqual(['Body11 pt', 'Legal note11 pt', 'New style from this paragraph...'])
      click(document.querySelectorAll('[role="option"]')[1])
      expect(text().styleId).toBe('legal')
      expect(section('text').querySelector('[data-text-style]')?.textContent).toBe('Legal note')
      expect([sourceOf('color'), sourceOf('spaceAbovePt'), sourceOf('spaceBelowPt')]).toEqual(['Legal note', 'Legal note', 'Legal note'])
      click(openPicker()[0])
      expect(text().styleId).toBeUndefined()
      expect(commitOptions).toEqual([{ coalesce: false }, { coalesce: false }])
   })

   it('makes a style from the paragraph in one step, which takes its color', () => {
      show(flowDocument([paragraph({ color: '#0e7490' })]), 'text')
      click(openPicker().at(-1))
      expect(scene.document.styles.custom).toEqual([{ id: text().styleId, name: 'New style', look: { color: '#0e7490' } }])
      expect(text().color).toBeUndefined()
      expect(commits).toHaveLength(1)
   })

   it('shows the inherited space as its number, from the style or the default', () => {
      show(flowDocument([paragraph()], { styles: justified }), 'text')
      expect([inputOf('spaceAbovePt').value, sourceOf('spaceAbovePt')]).toEqual(['8', 'Body'])
      enter(inputOf('spaceAbovePt'), '3')
      expect(text().spaceAbovePt).toBe(3)
      expect(sourceOf('spaceAbovePt')).toBeUndefined()
      click(resetOf('Space above'))
      expect(text().spaceAbovePt).toBeUndefined()
      show(flowDocument([leaf('text', 'code')], { styles: justified }), 'text')
      expect([inputOf('spaceBelowPt').value, sourceOf('spaceBelowPt')]).toEqual(['8', 'Default'])
   })

   it('highlights Justify as inherited under a justified Body, but not on a heading', () => {
      const checked = (): string | null | undefined => section('layout').querySelector('[role="radio"][aria-checked="true"]')?.getAttribute('title')
      show(flowDocument([paragraph()], { styles: justified }), 'text')
      expect(checked()).toBe('Justify')
      expect(section('layout').querySelector('[data-style-field="align"][data-follows] [data-style-source]')?.textContent).toBe('Body')
      show(flowDocument([leaf('text', 'h2', { richText: [{ text: 'Titre' }] })], { styles: justified }), 'text')
      expect(checked()).toBe('Align left')
   })

   it('draws an unset width and alignment dashed with where they come from, but an image keeps a plain alignment', () => {
      const field = (name: string): HTMLElement | null => section('layout').querySelector<HTMLElement>(`[data-style-field="${name}"]`)
      show(flowDocument([paragraph()]), 'text')
      for (const name of ['blockWidth', 'align']) {
         expect(field(name)?.hasAttribute('data-follows'), name).toBe(true)
         expect(field(name)?.querySelector('[data-style-source]')?.textContent, name).toBe('Default')
      }
      expect(field('blockWidth')?.querySelector('.style-number [data-style-source]')).not.toBeNull()
      show(flowDocument([paragraph({ blockWidth: 60, align: 'right' })]), 'text')
      for (const name of ['blockWidth', 'align']) {
         expect(field(name)?.hasAttribute('data-follows'), name).toBe(false)
         expect(field(name)?.querySelector('[data-set-dot]'), name).not.toBeNull()
      }
      show(flowDocument([leaf('text', 'image')]), 'text')
      expect(field('align')).toBeNull()
   })

   it('keeps a paragraph with the next or whole, and never lets a heading let go', () => {
      show(flowDocument([paragraph()]), 'text')
      click(checkOf('keepWithNext'))
      click(checkOf('keepTogether'))
      expect([text().keepWithNext, text().keepTogether]).toEqual([true, true])
      click(fieldNamed('keepTogether').querySelector('[data-field-reset]') ?? undefined)
      expect(text().keepTogether).toBeUndefined()
      expect(commitOptions).toEqual([{ coalesce: false }, { coalesce: false }, { coalesce: false }])
      show(flowDocument([leaf('text', 'h3', { richText: [{ text: 'Titre' }] })]), 'text')
      expect([checkOf('keepWithNext').getAttribute('aria-checked'), checkOf('keepWithNext').getAttribute('aria-disabled')]).toEqual(['true', 'true'])
      show(flowDocument([leaf('text', 'hr')]), 'text')
      expect(fieldNamed('keepWithNext')).toBeNull()
   })

   it('gives the title the same Text and Layout fields, stored on the title', () => {
      show(flowDocument([{ kind: 'title', id: 'title', richText: [{ text: 'Invoice' }] }]), 'title')
      expect(section('text').querySelector('[data-text-style]')?.textContent).toBe('Title')
      click(fieldNamed('color').querySelector('[data-style-accent-chip]') ?? undefined)
      click(checkOf('keepWithNext'))
      enter(inputOf('spaceBelowPt'), '12')
      expect(nodeOf('title')).toMatchObject({ color: 'accent', keepWithNext: true, spaceBelowPt: 12 })
   })

   it('speaks French', () => {
      show(flowDocument([paragraph({ color: '#b91c1c' })]), 'text', null, 'fr')
      expect(labels(section('text'))).toEqual(['Style', 'Couleur du texte'])
      expect(section('text').textContent).toContain('Ce bloc seulement')
      expect(section('layout').textContent).toContain('Garder avec le suivant')
      expect(section('layout').textContent).toContain('Garder sur une page')
   })
})
