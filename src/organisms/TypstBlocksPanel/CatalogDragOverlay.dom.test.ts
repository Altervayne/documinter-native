// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { CatalogDragOverlay } from './CatalogDragOverlay'
import type { CatalogCardDrag } from './useCatalogCardDrag'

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
   const drag: CatalogCardDrag = { kind: 'paragraph', pointerX: 300, pointerY: 200, cardWidth: 180, catalogWidth: 220, isOverCanvas, target: null }
   act(() => root.render(createElement(LangProvider, { lang: 'fr', setLang: () => {}, children: createElement(CatalogDragOverlay, { drag }) })))
}

function ghost(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('.drag-funnel')
   if (element === null) throw new Error('no card ghost')
   return element
}

describe('a catalog card dragged toward the page', () => {
   it('hangs as the card over the panel, the puck faded out', () => {
      renderDrag(false)
      expect(ghost().style.opacity).toBe('0.86')
      expect(ghost().style.transform).toBe('rotate(-2deg) scale(1.02)')
      expect(document.body.querySelector<HTMLElement>('[data-drag-puck]')?.dataset.shown).toBe('false')
   })

   it('collapses into the puck toward the pointer over the canvas, its pill the kind alone', async () => {
      renderDrag(false)
      renderDrag(true)
      await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 60)) })
      expect(ghost().style.opacity).toBe('0')
      expect(ghost().style.transform).toBe('rotate(-2deg) scale(0.04)')
      expect(ghost().style.transformOrigin).toBe('24px -12px')
      const puck = document.body.querySelector<HTMLElement>('[data-drag-puck]')
      expect(puck?.dataset.shown).toBe('true')
      expect(puck?.dataset.place).toBe('beside')
      expect(puck?.textContent).toBe('Paragraphe')
   })
})
