// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldDragOverlay } from './FieldDragOverlay'
import type { FieldRowDrag } from './useFieldRowDrag'
import type { DataFieldType } from '../../lib/typst/model/types'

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

function renderDrag(change: Partial<FieldRowDrag>, type: DataFieldType = 'date'): void {
   const drag: FieldRowDrag = {
      path: 'invoice.due_date', isContainer: false, pointerX: 400, pointerY: 240, isOverPanel: true,
      mark: null, pill: null, textTarget: null, isRefused: false, ...change,
   }
   act(() => root.render(createElement(FieldDragOverlay, { drag, name: drag.path.split('.').at(-1) ?? '', type })))
}

function ghost(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('[data-field-ghost]')
   if (element === null) throw new Error('no lifted row')
   return element
}

function puck(): HTMLElement {
   const element = document.body.querySelector<HTMLElement>('[data-drag-puck]')
   if (element === null) throw new Error('no puck')
   return element
}

describe('a field row dragged out of the Data panel', () => {
   it('keeps the lifted row over the panel, the puck faded out', () => {
      renderDrag({})
      expect(ghost().style.opacity).toBe('1')
      expect(ghost().textContent).toBe('due_date')
      expect(puck().dataset.shown).toBe('false')
   })

   it('collapses the row into the data puck outside it, the pill the chip it inserts, a ring over a caret', async () => {
      renderDrag({})
      renderDrag({ isOverPanel: false })
      await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 60)) })
      expect(ghost().style.opacity).toBe('0')
      expect(ghost().style.transform).toBe('rotate(-1deg) scale(0.04)')
      expect(puck().dataset.shown).toBe('true')
      expect(puck().dataset.tone).toBe('data')
      expect(puck().dataset.place).toBe('above')
      expect(puck().dataset.dot).toBe('solid')
      expect(puck().querySelector('[data-look="chip"]')?.textContent).toBe('invoice.due_date')
      renderDrag({ isOverPanel: false, textTarget: { isAccepted: true, caret: { left: 380, top: 230, height: 16 } } })
      expect(puck().dataset.dot).toBe('ring')
   })

   it('gives an object the muted puck with its name where it cannot drop', () => {
      renderDrag({ path: 'customer', isContainer: true, isOverPanel: false, isRefused: true }, 'object')
      expect(puck().dataset.tone).toBe('refused')
      expect(puck().querySelector('[data-look="row"]')?.textContent).toBe('customer')
   })
})
