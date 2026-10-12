// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { DragPuck, type DragPuckPill } from './DragPuck'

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

const LABEL: DragPuckPill = { look: 'label', icon: null, kind: 'Paragraph', detail: '- The reserve for major works...' }

function renderPuck(isShown: boolean, pill: DragPuckPill = LABEL, isRing = false): void {
   act(() => root.render(createElement(DragPuck, { tone: 'accent', placement: 'beside', isShown, isRing, startX: 200, startY: 300, pill })))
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

describe('the drag puck', () => {
   it('mounts on the body at the pointer, at rest, then springs in a frame later', async () => {
      renderPuck(true)
      expect(puck().parentElement).toBe(document.body)
      expect([puck().style.left, puck().style.top]).toEqual(['200px', '300px'])
      expect(puck().dataset.shown).toBe('false')
      await frames()
      expect(puck().dataset.shown).toBe('true')
      expect(puck().textContent).toBe('Paragraph- The reserve for major works...')
      expect(puck().dataset.place).toBe('beside')
   })

   it('follows the pointer by itself and turns its pill left near the window edge', () => {
      renderPuck(true)
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 420, clientY: 90 })) })
      expect([puck().style.left, puck().style.top]).toEqual(['420px', '90px'])
      expect(puck().dataset.flipped).toBe('false')
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: window.innerWidth - 4, clientY: 90 })) })
      expect(puck().dataset.flipped).toBe('true')
   })

   it('fades out rather than leaving, and hollows its dot over a caret', async () => {
      renderPuck(true)
      await frames()
      renderPuck(false)
      expect(puck().dataset.shown).toBe('false')
      renderPuck(true, { look: 'chip', prefix: 'invoice.', name: 'due_date' }, true)
      expect(puck().dataset.shown).toBe('true')
      expect(puck().dataset.dot).toBe('ring')
      expect(puck().querySelector('[data-look="chip"]')?.textContent).toBe('invoice.due_date')
   })
})
