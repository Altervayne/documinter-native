// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { blankTypstDocument } from '../../lib/typst/model/blank'
import { sequentialIds } from '../../lib/typst/model/fixtures'
import { flowDocument, leaf } from '../../lib/typst/emitTestDocuments'
import { CatalogDragOverlay } from './CatalogDragOverlay'
import { isRefusedCardDrop } from './useCatalogCardDrag'
import type { CatalogCardDrag } from './useCatalogCardDrag'
import type { ShapeCardDrop } from '../../lib/typst/catalogDropTarget'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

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

function renderDrag(isOverCanvas: boolean): void {
   const drag: CatalogCardDrag = { kind: 'paragraph', pointerX: 300, pointerY: 200, cardWidth: 180, catalogWidth: 220, isOverCanvas, target: null, isRefused: false }
   act(() => root.render(createElement(LangProvider, { lang: 'fr', setLang: () => {}, children: createElement(CatalogDragOverlay, { drag }) })))
}

function ghost(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('.drag-funnel')
   if (element === null) throw new Error('no card ghost')
   return element
}

function puck(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('[data-drag-puck]')
   if (element === null) throw new Error('no puck on the page')
   return element
}

/** Lets the frames the puck waits for before it springs in go by. Polls rather than waiting a fixed time, so a
 *  loaded test run that delays jsdom's frames does not fail it. */
async function frames(): Promise<void> {
   for (let attempt = 0; attempt < 50 && puck().dataset.shown !== 'true'; attempt++) {
      await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 20)) })
   }
}

describe('a catalog card dragged toward the page', () => {
   it('hangs as the card over the panel, the puck faded out', () => {
      renderDrag(false)
      expect(ghost().style.opacity).toBe('0.86')
      expect(ghost().style.transform).toBe('rotate(-2deg) scale(1.02)')
      expect(puck().dataset.shown).toBe('false')
   })

   it('collapses into the puck toward the pointer over the canvas, its pill the kind alone', async () => {
      renderDrag(false)
      renderDrag(true)
      await frames()
      expect(ghost().style.opacity).toBe('0')
      expect(ghost().style.transform).toBe('rotate(-2deg) scale(0.04)')
      expect(ghost().style.transformOrigin).toBe('24px -12px')
      expect(puck().dataset.shown).toBe('true')
      expect(puck().dataset.place).toBe('beside')
      expect(puck().textContent).toBe('Paragraphe')
   })
})

describe('a Placed item card over a document with no block to anchor to', () => {
   it('refuses the drop only when the flow holds no block a placed item can move with', () => {
      const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
      const empty = { ...blank, flow: [] }
      expect(isRefusedCardDrop(empty, 'placed', null, true)).toBe(true)
      expect(isRefusedCardDrop(empty, 'placed', null, false)).toBe(false)
      expect(isRefusedCardDrop(empty, 'placed', 'master', true)).toBe(false)
      expect(isRefusedCardDrop(empty, 'paragraph', null, true)).toBe(false)
      expect(isRefusedCardDrop(blank, 'placed', null, true)).toBe(false)
   })

   it('turns the puck to its refused tone with the reason on its pill', async () => {
      const drag: CatalogCardDrag = { kind: 'placed', pointerX: 300, pointerY: 200, cardWidth: 180, catalogWidth: 220, isOverCanvas: true, target: null, isRefused: true }
      const editing = { document: blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') }) } as unknown as TypstEditing
      const overlay = createElement(TypstEditingProvider, { value: editing, children: createElement(CatalogDragOverlay, { drag }) })
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: overlay })))
      await frames()
      expect(puck().dataset.shown).toBe('true')
      expect(puck().dataset.tone).toBe('refused')
      expect(puck().textContent).toContain('Add a block first')
   })
})

describe('a Shapes card held over the page', () => {
   it('shows the frame it lands as and, under it, the template it becomes an item of', () => {
      const blank = blankTypstDocument({ masterName: 'Letterhead', newId: sequentialIds('n') })
      const drop = {
         kind: 'page' as const, page: 0, frame: { left: 100, top: 50, right: 200, bottom: 140 }, framePt: { x: 0, y: 0, width: 100, height: 90 }, guides: [],
         masterId: blank.masters[0].id, pages: 'first' as const, dx: { unit: 'mm' as const, value: 0 }, dy: { unit: 'mm' as const, value: 0 }, lock: null, bands: null,
      }
      const drag: CatalogCardDrag = { kind: 'paragraph', pointerX: 150, pointerY: 95, cardWidth: 180, catalogWidth: 220, isOverCanvas: true, target: { kind: 'shape', drop }, isRefused: false }
      const editing = { document: blank } as unknown as TypstEditing
      const overlay = createElement(TypstEditingProvider, { value: editing, children: createElement(CatalogDragOverlay, { drag }) })
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: overlay })))
      const chip = document.body.querySelector<HTMLElement>('[data-shape-drop-chip]')
      expect(chip?.textContent).toBe('Page item on Letterhead')
      expect([chip?.style.left, chip?.style.top]).toEqual(['100px', '146px'])
      const frame = Array.from(document.body.querySelectorAll<HTMLElement>('.border-dashed')).find(element => element.style.width === '100px')
      expect(frame?.style.height).toBe('90px')
      expect(document.body.textContent).not.toContain('Anchor:')
   })

   it('is pinned to the block it will move with, named as for a Placed item card, with no template chip', () => {
      const flow = [leaf('intro', 'p', { richText: [{ text: 'The first paragraph' }] })]
      const drop: ShapeCardDrop = {
         kind: 'anchored', page: 0, frame: { left: 100, top: 50, right: 200, bottom: 140 }, framePt: { x: 0, y: 0, width: 100, height: 90 }, guides: [], bands: null,
         anchorId: 'intro', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, anchorBox: { left: 80, top: 40, right: 600, bottom: 60 }, anchorPoint: { x: 80, y: 42 },
      }
      const drag: CatalogCardDrag = { kind: 'star', pointerX: 150, pointerY: 95, cardWidth: 180, catalogWidth: 220, isOverCanvas: true, target: { kind: 'shape', drop }, isRefused: false }
      const editing = { document: flowDocument(flow) } as unknown as TypstEditing
      for (const [lang, label] of [['en', 'Anchor: The first paragraph'], ['fr', 'Ancre : The first paragraph']] as const) {
         const overlay = createElement(TypstEditingProvider, { value: editing, children: createElement(CatalogDragOverlay, { drag }) })
         act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: overlay })))
         expect(document.body.textContent).toContain(label)
         expect(document.body.querySelector('[data-shape-drop-chip]')).toBeNull()
      }
   })
})
