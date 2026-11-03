// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstFooterBar } from './index'
import { LangProvider } from '../../contexts/LangContext'
import { LengthUnitContext } from '../../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { canvasReadoutOf, createCanvasReadoutStore, type CanvasReadoutStore } from '../../lib/typst/canvasReadout'
import { buildTypstFixture } from '../../lib/typst/model/fixtures'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { lengthToPt, PT_PER_MM } from '../../lib/typst/pageContentArea'
import { translations, type Lang } from '../../lib/i18n'
import type { ClickRegion } from '../../lib/typst/compilePreview'
import type { BlockNode, FlowNode, NodeId, OperationResult, PlacedNode, TypstDocument } from '../../lib/typst/model/types'
import type { TypstPenMode } from '../../contexts/TypstEditingContext'

// The position footer over a stand-in editing seam whose commits land in a local document, each one drawn again at
// once as a compile landing would: the paper, page and zoom on the left; the selection's fields on the right, typed,
// stepped, refused and restored as length fields are; flow blocks read-only but for a width they have; a locked item
// read-only; an edit typed while the page settles waiting for it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const A4 = { widthPt: 210 * PT_PER_MM, heightPt: 297 * PT_PER_MM }

// The page item 'placed' is drawn 30 mm from the left edge and 100 mm from the top, plus its offsets.
const ORIGIN = { x: 30 * PT_PER_MM, y: 100 * PT_PER_MM }

let container: HTMLDivElement
let root: Root

interface Stage {
   document: TypstDocument
   commits:  { undoKind: string; document: TypstDocument }[]
   store:    CanvasReadoutStore
   select:   NodeId | null
   settling: boolean
}

let stage: Stage

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

// #############
// # THE STAGE #
// #############

function fixture(): TypstDocument {
   const document = buildTypstFixture()
   const flow: FlowNode[] = document.flow.map(node => (node.id === 'table' ? { ...(node as BlockNode), blockWidth: 50 } : node))
   return { ...document, flow }
}

function regionsOf(document: TypstDocument): ClickRegion[] {
   const placed = findNode(document, 'placed')?.node as PlacedNode
   const table = findNode(document, 'table')?.node as BlockNode
   const columnPt = 160 * PT_PER_MM
   return [
      { id: 'placed', page: 0, x: ORIGIN.x + lengthToPt(placed.dx), y: ORIGIN.y + lengthToPt(placed.dy), width: 60 * PT_PER_MM, height: 40 * PT_PER_MM },
      { id: 'paragraph', page: 0, x: 20 * PT_PER_MM, y: 164 * PT_PER_MM, width: 170 * PT_PER_MM, height: 18 * PT_PER_MM, containerWidth: 170 * PT_PER_MM },
      { id: 'table', page: 0, x: 20 * PT_PER_MM, y: 205 * PT_PER_MM, width: columnPt * (table.blockWidth ?? 100) / 100, height: 38 * PT_PER_MM, containerWidth: columnPt },
      { id: 'stamp', page: 0, x: 140 * PT_PER_MM, y: 10 * PT_PER_MM, width: 50 * PT_PER_MM, height: 20 * PT_PER_MM },
   ]
}

/** What the page would publish for the stage's document, as drawn. */
function publish(): void {
   stage.store.set(canvasReadoutOf({
      document:      stage.document,
      drawnDocument: stage.document,
      pages:         [A4, A4],
      regions:       regionsOf(stage.document),
      pageMasters:   [stage.document.masters[0], stage.document.masters[0]],
      mode:          'content',
      selectedId:    stage.select,
      selectedPage:  null,
      selectedCopy:  null,
      movingFrames:  new Map(),
      pageInView:    0,
      zoomPercent:   53,
      isSettling:    stage.settling,
   }, translations.en))
}

function renderFooter(select: NodeId | null, options: { lang?: Lang; settling?: boolean; pen?: TypstPenMode } = {}): void {
   stage = { document: fixture(), commits: [], store: createCanvasReadoutStore(), select, settling: options.settling ?? false }
   const editing = {
      get document() { return stage.document },
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => {
         const result = operation(stage.document)
         if (result.touched.length === 0) return []
         stage.document = result.document
         stage.commits.push({ undoKind, document: result.document })
         publish()
         return result.touched
      },
      readout: stage.store,
      pen:     options.pen ?? 'off',
   } as unknown as TypstEditing
   publish()
   const footer = createElement(TypstEditingProvider, { value: editing, children: createElement(TypstFooterBar) })
   const withUnit = createElement(LengthUnitContext.Provider, { value: { unit: 'mm', setUnit: () => {} } }, footer)
   act(() => root.render(createElement(LangProvider, { lang: options.lang ?? 'en', setLang: () => {}, children: withUnit })))
}

// ###########
// # HELPERS #
// ###########

const t = translations.en

function field(label: string): HTMLInputElement {
   const element = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
   if (element === null) throw new Error(`no field ${label}`)
   return element
}

function type(element: HTMLInputElement, text: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => { element.dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
   act(() => {
      setter?.call(element, text)
      element.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function key(element: Element, name: string, shiftKey = false): void {
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true })) })
}

function blur(element: HTMLInputElement): void {
   act(() => { element.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
}

function placedNode(): PlacedNode {
   return findNode(stage.document, 'placed')?.node as PlacedNode
}

function text(selector: string): string | null {
   return container.querySelector(selector)?.textContent ?? null
}

// #########
// # TESTS #
// #########

describe('TypstFooterBar', () => {
   it('shows the paper, the page and the zoom, and no slots with nothing selected', () => {
      renderFooter(null)
      expect(text('[data-footer-paper]')).toBe('A4, 210 x 297 mm')
      expect(container.querySelector('[data-footer-paper]')?.getAttribute('title')).toBe(t.typstFooterPaperTitle)
      expect(text('[data-footer-page]')).toBe('Page 1 of 2')
      expect(text('[data-footer-zoom]')).toBe('53%')
      expect(container.querySelector('[data-footer-selection]')).toBeNull()
      expect(container.querySelectorAll('input')).toHaveLength(0)
   })

   it('edits a placed item\'s X and Y as page positions, written back as its stored offsets on Enter', () => {
      renderFooter('placed')
      expect(field(t.typstFooterXTitle).value).toBe('35')
      type(field(t.typstFooterXTitle), '40')
      key(field(t.typstFooterXTitle), 'Enter')
      expect(stage.commits.map(commit => commit.undoKind)).toEqual(['typst-prop:placed:dx'])
      expect(placedNode().dx).toEqual({ unit: 'mm', value: 10 })
      expect(field(t.typstFooterXTitle).value).toBe('40')
      type(field(t.typstFooterYTitle), '120')
      key(field(t.typstFooterYTitle), 'Enter')
      expect(placedNode().dy.unit).toBe('pt')
      expect(lengthToPt(placedNode().dy) / PT_PER_MM).toBeCloseTo(20, 1)
   })

   it('puts the shown value back on Escape, steps half a millimetre on the arrows, and commits on blur', () => {
      renderFooter('placed')
      const x = field(t.typstFooterXTitle)
      type(x, '50')
      key(x, 'Escape')
      expect(x.value).toBe('35')
      expect(stage.commits).toHaveLength(0)
      key(x, 'ArrowUp')
      expect(placedNode().dx).toEqual({ unit: 'mm', value: 5.5 })
      key(x, 'ArrowUp', true)
      expect(placedNode().dx).toEqual({ unit: 'mm', value: 10.5 })
      type(x, '42')
      blur(x)
      expect(placedNode().dx).toEqual({ unit: 'mm', value: 12 })
      expect(stage.commits).toHaveLength(3)
   })

   it('opens the help line above the field: a unit converted, a value refused and Escape restoring it', () => {
      renderFooter('placed')
      const x = field(t.typstFooterXTitle)
      type(x, '1.5in')
      key(x, 'Enter')
      expect(placedNode().dx).toEqual({ unit: 'mm', value: 8.1 })
      expect(text('.length-field-help.is-above')).toBe('1.5 in = 38.1 mm')
      const y = field(t.typstFooterYTitle)
      type(y, '400')
      key(y, 'Enter')
      expect(y.getAttribute('aria-invalid')).toBe('true')
      expect(container.querySelector('.length-field-help.is-above.is-invalid')?.textContent).toBe('From 0 mm to 297 mm.')
      expect(stage.commits).toHaveLength(1)
      key(y, 'Escape')
      expect(y.value).toBe('101.1')
      expect(y.getAttribute('aria-invalid')).toBeNull()
      expect(container.querySelector('.length-field-help.is-invalid')).toBeNull()
   })

   it('shows a paragraph where the flow put it, read-only, with an auto width', () => {
      renderFooter('paragraph')
      expect(container.querySelector('[data-footer-selection="flow"]')).not.toBeNull()
      expect(container.querySelectorAll('input')).toHaveLength(0)
      const slots = Array.from(container.querySelectorAll('.typst-footer-slot'), slot => slot.textContent)
      expect(slots).toEqual(['X20mm', 'Y164mm', 'Wauto', 'H18mm'])
      expect(container.querySelector('.typst-footer-slot')?.getAttribute('title')).toBe(t.typstFooterFlowTitle)
      expect(container.querySelectorAll('.typst-footer-slot')[2].getAttribute('title')).toBe(t.typstFooterAutoTitle)
   })

   it('edits a table\'s set width in millimetres, written as its column percent', () => {
      renderFooter('table')
      expect(container.querySelectorAll('input')).toHaveLength(1)
      const width = field(t.typstPlacedWidth)
      expect(width.value).toBe('80')
      expect(text('.typst-footer-note')).toBe('50% of the column')
      type(width, '120')
      key(width, 'Enter')
      expect(stage.commits.map(commit => commit.undoKind)).toEqual(['typst-prop:table:blockWidth'])
      expect((findNode(stage.document, 'table')?.node as BlockNode).blockWidth).toBe(75)
      expect(text('.typst-footer-note')).toBe('75% of the column')
   })

   it('keeps a locked item\'s fields read-only', () => {
      renderFooter('stamp')
      const inputs = Array.from(container.querySelectorAll('input'))
      expect(inputs).toHaveLength(4)
      expect(inputs.every(input => input.disabled)).toBe(true)
   })

   it('holds an edit typed while the page settles until it has', () => {
      renderFooter('placed', { settling: true })
      type(field(t.typstFooterXTitle), '40')
      key(field(t.typstFooterXTitle), 'Enter')
      expect(stage.commits).toHaveLength(0)
      stage.settling = false
      act(() => publish())
      expect(stage.commits).toHaveLength(1)
      expect(placedNode().dx).toEqual({ unit: 'mm', value: 10 })
   })

   it('shows no pen hint with the pen off', () => {
      renderFooter(null)
      expect(container.querySelector('[data-footer-pen-hint]')).toBeNull()
   })

   it('shows what the armed pen does, its keys drawn as keys, beside the zoom', () => {
      renderFooter('placed', { pen: 'armed' })
      expect(text('[data-footer-pen-hint]')).toBe(t.typstPenHintArmed.replace(/[[\]]/g, ''))
      expect(Array.from(container.querySelectorAll('[data-footer-pen-hint] kbd'), key => key.textContent)).toEqual(['Esc'])
      // The selection's fields stay on the right.
      expect(field(t.typstFooterXTitle).value).toBe('35')
   })

   it('shows the drawing keys while a path is drawn, in French too', () => {
      renderFooter(null, { pen: 'drawing' })
      expect(Array.from(container.querySelectorAll('[data-footer-pen-hint] kbd'), key => key.textContent)).toEqual(['Enter', 'Ctrl+Z', 'Esc', 'Shift'])
      act(() => root.unmount())
      root = createRoot(container)
      renderFooter(null, { pen: 'drawing', lang: 'fr' })
      expect(text('[data-footer-pen-hint]')).toBe(translations.fr.typstPenHintDrawing.replace(/[[\]]/g, ''))
      expect(Array.from(container.querySelectorAll('[data-footer-pen-hint] kbd'), key => key.textContent)).toEqual(['Entrée', 'Ctrl+Z', 'Échap', 'Maj'])
   })

   it('reads in French, W as L', () => {
      renderFooter('placed', { lang: 'fr' })
      const fr = translations.fr
      expect(Array.from(container.querySelectorAll('.typst-footer-label'), label => label.textContent)).toEqual(['X', 'Y', 'L', 'H'])
      expect(text('[data-footer-page]')).toBe('Page 1 sur 2')
      expect(text('[data-footer-zoom]')).toBe('53\u00a0%')
      expect(field(fr.typstFooterXTitle).value).toBe('35')
   })
})
