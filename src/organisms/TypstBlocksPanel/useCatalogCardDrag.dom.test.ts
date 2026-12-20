// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { PointerEvent as ReactPointerEvent } from 'react'

import { useCatalogCardDrag, type CatalogCardDragApi } from './useCatalogCardDrag'
import { flowDocument, leaf } from '../../lib/typst/emitTestDocuments'

// The Typst catalog card drag on the shared drag core: a press stays a click under the activation distance, a drag
// tracks the card with text selection off, a release off the page drops nothing, the click the release fires belongs
// to the drag, and Escape leaves the drag alone as it always has.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const DOCUMENT = flowDocument([leaf('intro', 'p', { richText: [{ text: 'The first paragraph.' }] })])

let host: HTMLDivElement
let root: Root
// The hook's latest result, handed out by the harness after each render.
const latest: { api: CatalogCardDragApi | null } = { api: null }
const api = (): CatalogCardDragApi => latest.api!
const onDrop = vi.fn()
const onRefused = vi.fn()

function Harness() {
   const cardDrag = useCatalogCardDrag(() => DOCUMENT, null, onDrop, onRefused)
   useEffect(() => { latest.api = cardDrag })
   return null
}

function press(): void {
   const card = document.createElement('button')
   const event = { button: 0, clientX: 100, clientY: 100, currentTarget: card } as unknown as ReactPointerEvent<HTMLElement>
   act(() => api().beginDrag('paragraph', event))
}

function pointer(type: 'pointermove' | 'pointerup', clientX: number, clientY: number): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX, clientY })) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   act(() => root.render(createElement(Harness)))
   onDrop.mockClear()
   onRefused.mockClear()
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

describe('a Typst catalog card drag', () => {
   it('stays a click under the activation distance', () => {
      press()
      pointer('pointermove', 103, 102)
      expect(api().drag).toBeNull()
      pointer('pointerup', 103, 102)
      expect(api().takeDragClick()).toBe(false)
   })

   it('tracks the card past it, with text selection off, and drops nothing off the page', () => {
      press()
      pointer('pointermove', 140, 100)
      expect(api().drag).toMatchObject({ kind: 'paragraph', pointerX: 140, pointerY: 100, isOverCanvas: false, target: null, isRefused: false })
      expect(document.body.style.userSelect).toBe('none')
      pointer('pointerup', 140, 100)
      expect(api().drag).toBeNull()
      expect(document.body.style.userSelect).toBe('')
      expect(onDrop).not.toHaveBeenCalled()
      expect(onRefused).not.toHaveBeenCalled()
   })

   it('gives the click a release fires to the drag, once', () => {
      press()
      pointer('pointermove', 140, 100)
      pointer('pointerup', 140, 100)
      expect(api().takeDragClick()).toBe(true)
      expect(api().takeDragClick()).toBe(false)
   })

   it('leaves Escape alone during the drag', () => {
      press()
      pointer('pointermove', 140, 100)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(api().drag).not.toBeNull()
      pointer('pointerup', 140, 100)
   })
})
