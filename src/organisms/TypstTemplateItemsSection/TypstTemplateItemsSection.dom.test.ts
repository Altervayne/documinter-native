// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { useBlockPanelFolds } from '../../hooks/useBlockPanelFolds'
import { flowDocument, imageLeaf, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import { masterList } from '../../lib/typst/model/nodeIndex'
import { templateItemMove, templateItemRows } from '../../lib/typst/templateItemRows'
import { TypstTemplateItemsSection } from './index'
import type { Lang } from '../../lib/i18n'
import type { NodeId, OperationResult, PlacedNode, TypstDocument } from '../../lib/typst/model/types'

// The Template items section over a stand-in editing seam that applies each commit: the layer groups and their order
// (front to back, scoped lists after the every-page one), a click that selects, the ring following the pointer, the
// fixed row of a flow item with its reason, the chips, a drag that commits once, and a drag refused across layers or
// page scopes.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let selections: Array<NodeId | null>
let rings: Array<NodeId | null>
let current: TypstDocument

const SIZE = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 }, width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 25 } } as const

function shape(id: string, extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', ...SIZE, layer: 'background', frame: { fill: '#e8eef6' }, shape: { kind: 'rectangle' }, body: [], ...extra }
}

function text(id: string, extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', ...SIZE, body: [leaf(`${id}-text`, 'p')], ...extra }
}

/** Page items in list order (back to front): rule, band, halo behind the text; seal and logo in front. A first-page
 *  ribbon and a following-pages stamp sit in their own lists, and a flow item sits in the header. */
function letterhead(): TypstDocument {
   const master = testMaster({
      id:        'letter',
      items:     [
         shape('rule', { shape: { kind: 'line' }, frame: { stroke: { widthPt: 1, color: '#7d8a9c' } } }),
         shape('band', { lock: 'locked', frame: { fill: '#1b365d' } }),
         shape('halo', { shape: { kind: 'ellipse' }, lock: 'position' }),
         shape('seal', { layer: 'foreground', shape: { kind: 'star', points: 5, innerRatio: 0.5 }, frame: { fill: { kind: 'gradient', type: 'linear', stops: [{ color: '#c9a227', at: 0 }, { color: '#f4e08c', at: 1 }] } } }),
         text('logo', { label: 'Logo', layer: 'foreground' }),
      ],
      first:     { items: [shape('ribbon')] },
      following: { items: [shape('stamp', { lock: 'position' })] },
      header:    [text('flowitem', { label: 'Reference ribbon' }), leaf('header-text', 'p')],
   })
   return flowDocument([leaf('flow', 'p')], { masters: [master] })
}

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(current)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   current = result.document
   show(result.document)
   return result.touched
}

function Harness({ lang }: { lang: Lang }) {
   const [document, setDocument] = useState(current)
   const [selectedId, setSelectedId] = useState<NodeId | null>(null)
   const [previewRingId, setPreviewRingId] = useState<NodeId | null>(null)
   const folds = useBlockPanelFolds()
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      selectedId,
      select: (nodeId: NodeId | null) => { selections.push(nodeId); setSelectedId(nodeId) },
      previewRingId,
      previewRing: (nodeId: NodeId | null) => { rings.push(nodeId); setPreviewRingId(nodeId) },
   } as unknown as TypstEditing
   const section = createElement(TypstTemplateItemsSection, { master: document.masters[0], folds })
   return createElement(LangProvider, { lang, setLang: () => {}, children: createElement(TypstEditingProvider, { value: editing, children: section }) })
}

function show(document: TypstDocument, lang: Lang = 'en'): void {
   current = document
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(Harness, { lang })))
}

function rowIds(): string[] {
   return Array.from(container.querySelectorAll('[data-template-item]')).map(row => row.getAttribute('data-template-item') ?? '')
}

function row(id: string): HTMLElement {
   const element = container.querySelector<HTMLElement>(`[data-template-item="${id}"]`)
   if (element === null) throw new Error(`no row ${id}`)
   return element
}

function chips(id: string): string[] {
   return Array.from(row(id).querySelectorAll('button > span.rounded-full:not([data-shape-dot])')).map(chip => chip.textContent ?? '')
}

function nameOf(id: string): string {
   return row(id).querySelector('button > span.truncate')?.textContent ?? ''
}

function orderOf(listName: 'items' | 'first' | 'following'): string[] {
   const list = listName === 'items' ? masterList(current.masters[0], 'items', null) : masterList(current.masters[0], 'items', listName)
   return (list ?? []).map(node => node.id)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   commits = []
   selections = []
   rings = []
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Template items section', () => {
   it('lists the front group, then Behind text, front to back, the scoped lists after the every-page one', () => {
      show(letterhead())
      expect(rowIds()).toEqual(['logo', 'seal', 'flowitem', 'halo', 'band', 'rule', 'ribbon', 'stamp'])
      const heads = Array.from(container.querySelectorAll('[data-template-items-group]')).map(head => head.textContent)
      expect(heads).toEqual(['In front of text', 'Behind text'])
      expect(container.querySelector('[data-panel-section="templateItems"]')?.textContent).toContain('Template items')
      expect(container.textContent).toContain('8 items on this template.')
   })

   it('names a row by its label, what it holds alone, or its kind', () => {
      show(letterhead())
      expect(nameOf('logo')).toBe('Logo')
      expect(nameOf('seal')).toBe('Star')
      expect(nameOf('stamp')).toBe('Rectangle')
   })

   it('draws a dot in a shape\'s paint and none on an item that holds content', () => {
      show(letterhead())
      expect(row('band').querySelector<HTMLElement>('[data-shape-dot]')?.style.background).toBe('rgb(27, 54, 93)')
      expect(row('seal').querySelector<HTMLElement>('[data-shape-dot]')?.style.background).toBe('rgb(201, 162, 39)')
      expect(row('logo').querySelector('[data-shape-dot]')).toBeNull()
   })

   it('shows the lock and page scope chips, and none on a free item of every page', () => {
      show(letterhead())
      expect(chips('band')).toEqual(['Locked'])
      expect(chips('halo')).toEqual(['Position locked'])
      expect(chips('rule')).toEqual([])
      expect(chips('ribbon')).toEqual(['First page'])
      expect(chips('stamp')).toEqual(['Following pages', 'Position locked'])
      expect(chips('flowitem')).toEqual(['Moves with text'])
   })

   it('badges an item that holds an SVG image as Vector, and none that holds a PNG or a mislabeled payload', () => {
      const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"></svg>')}`
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
      const mislabeled = `data:image/svg+xml;base64,${btoa('not a drawing')}`
      const master = testMaster({
         id:    'letter',
         items: [
            text('compass', { body: [imageLeaf('compass-image', svg)] }),
            text('photo', { body: [imageLeaf('photo-image', png)] }),
            text('broken', { body: [imageLeaf('broken-image', mislabeled)] }),
         ],
      })
      show(flowDocument([leaf('flow', 'p')], { masters: [master] }))
      expect(row('compass').querySelector('[data-vector-badge]')?.textContent).toBe('Vector')
      expect(row('photo').querySelector('[data-vector-badge]')).toBeNull()
      expect(row('broken').querySelector('[data-vector-badge]')).toBeNull()
      show(flowDocument([leaf('flow', 'p')], { masters: [master] }), 'fr')
      expect(row('compass').querySelector('[data-vector-badge]')?.textContent).toBe('Vectoriel')
   })

   it('selects an item on a click and clears the ring', () => {
      show(letterhead())
      act(() => row('halo').querySelector('button')?.click())
      expect(selections).toEqual(['halo'])
      expect(rings[rings.length - 1]).toBeNull()
      expect(row('halo').hasAttribute('data-current')).toBe(true)
      expect(row('band').hasAttribute('data-current')).toBe(false)
   })

   it('rings the item under the pointer and drops the ring when the pointer leaves', () => {
      show(letterhead())
      act(() => { row('band').dispatchEvent(new MouseEvent('pointerover', { bubbles: true })) })
      expect(rings).toEqual(['band'])
      expect(row('band').className).toContain('bg-hover')
      act(() => { row('band').dispatchEvent(new MouseEvent('pointerout', { bubbles: true })) })
      expect(rings).toEqual(['band', null])
      expect(row('band').className).not.toContain('bg-hover ')
   })

   it('fixes the row of a flow item and gives its reason as a tooltip and a line', () => {
      show(letterhead())
      const flow = row('flowitem')
      expect(flow.hasAttribute('data-fixed')).toBe(true)
      expect(flow.querySelector('[aria-label="Drag to reorder"]')).toBeNull()
      expect(flow.title).toContain('Set Position to Stay on page')
      expect(container.querySelector('[data-template-item-reason]')?.textContent).toContain('Set Position to Stay on page')
      expect(row('halo').querySelector('[aria-label="Drag to reorder"]')).not.toBeNull()
      act(() => flow.querySelector('button')?.click())
      expect(selections).toEqual(['flowitem'])
   })

   it('hides itself on a template with no item and speaks of one item in the singular', () => {
      show(flowDocument([leaf('flow', 'p')], { masters: [testMaster({ id: 'letter' })] }))
      expect(container.querySelector('[data-panel-section="templateItems"]')).toBeNull()
      show(flowDocument([leaf('flow', 'p')], { masters: [testMaster({ id: 'letter', items: [shape('only')] })] }))
      expect(container.textContent).toContain('1 item on this template.')
   })

   it('speaks French with its accents', () => {
      show(letterhead(), 'fr')
      expect(container.textContent).toContain('Éléments du modèle')
      expect(container.textContent).toContain('Devant le texte')
      expect(container.textContent).toContain('Derrière le texte')
      expect(container.textContent).toContain('Suit le texte')
      expect(chips('ribbon')).toEqual(['Première page'])
   })
})

describe('a drag in the Template items list', () => {
   // Rows laid out one under another, so the collision reads the pointer against them. The copy that follows the
   // pointer wraps a row of the same id and takes its place.
   const realRect = Element.prototype.getBoundingClientRect

   beforeEach(() => {
      Element.prototype.getBoundingClientRect = function (this: Element) {
         const id = this.getAttribute('data-template-item') ?? this.firstElementChild?.getAttribute('data-template-item')
         if (id === null || id === undefined) return realRect.call(this)
         const top = rowIds().indexOf(id) * 30
         return { x: 0, y: top, left: 0, top, width: 200, height: 28, right: 200, bottom: top + 28, toJSON: () => ({}) }
      }
   })

   afterEach(() => {
      Element.prototype.getBoundingClientRect = realRect
   })

   function pointer(target: EventTarget, type: string, clientY: number): void {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 20, clientY })
      Object.defineProperty(event, 'isPrimary', { value: true })
      target.dispatchEvent(event)
   }

   async function drag(id: string, toId: string): Promise<void> {
      const ids = rowIds()
      const grip = row(id).querySelector('[aria-label="Drag to reorder"]')
      if (grip === null) throw new Error(`no grip on ${id}`)
      const from = ids.indexOf(id) * 30 + 14
      const to = ids.indexOf(toId) * 30 + 14
      await act(async () => { pointer(grip, 'pointerdown', from) })
      await act(async () => { pointer(document, 'pointermove', from + Math.sign(to - from) * 8) })
      await act(async () => { pointer(document, 'pointermove', to) })
      await act(async () => { pointer(document, 'pointermove', to) })
      await act(async () => { pointer(document, 'pointerup', to) })
   }

   it('moves a page item to the place of the row it is dropped on, in one undo step', async () => {
      show(letterhead())
      await drag('halo', 'rule')
      expect(commits).toEqual(['typst-prop:halo:restack'])
      expect(orderOf('items')).toEqual(['halo', 'rule', 'band', 'seal', 'logo'])
      expect(rowIds().slice(3, 6)).toEqual(['band', 'rule', 'halo'])
   })

   it('rings the item for the length of the drag and clears the ring on release', async () => {
      show(letterhead())
      await drag('band', 'rule')
      expect(rings).toContain('band')
      expect(rings[rings.length - 1]).toBeNull()
   })

   it('refuses a drop on the other layer', async () => {
      show(letterhead())
      await drag('halo', 'seal')
      expect(commits).toEqual([])
      expect(orderOf('items')).toEqual(['rule', 'band', 'halo', 'seal', 'logo'])
   })

   it('refuses a drop in another page scope', async () => {
      show(letterhead())
      await drag('band', 'ribbon')
      expect(commits).toEqual([])
      expect(orderOf('first')).toEqual(['ribbon'])
   })

   it('leaves a flow item\'s row undraggable and unmoved', async () => {
      show(letterhead())
      expect(templateItemMove(templateItemRows(current.masters[0]), 'seal', 'flowitem')).toBeNull()
      expect(templateItemMove(templateItemRows(current.masters[0]), 'flowitem', 'seal')).toBeNull()
   })
})

describe('templateItemMove', () => {
   it('takes a page item to the list index of the row it lands on, within its own layer and scope', () => {
      const rows = templateItemRows(letterhead().masters[0])
      expect(templateItemMove(rows, 'halo', 'rule')).toEqual({ id: 'halo', index: 0 })
      expect(templateItemMove(rows, 'rule', 'halo')).toEqual({ id: 'rule', index: 2 })
      expect(templateItemMove(rows, 'logo', 'seal')).toEqual({ id: 'logo', index: 3 })
      expect(templateItemMove(rows, 'halo', 'halo')).toBeNull()
      expect(templateItemMove(rows, 'halo', 'seal')).toBeNull()
      expect(templateItemMove(rows, 'halo', 'ribbon')).toBeNull()
      expect(templateItemMove(rows, 'ribbon', 'stamp')).toBeNull()
   })
})
