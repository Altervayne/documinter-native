// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, Fragment, useLayoutEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { createTextCaretStore, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { priorityPage, setPriorityPage } from '../lib/typst/priorityPage'
import { createPageHostStore, type PageHostStore } from '../lib/typst/pageHosts'
import { TypstCaret } from './TypstCaret'
import { TypstTextSelection } from './TypstTextSelection'
import type { FieldGeometry } from '../lib/typst/compilePreview'
import type { EchoCaret, EchoCaretSource } from '../lib/typst/echoSpike/echoPlan'
import type { TypstDocument } from '../lib/typst/model/types'

// The caret and the selection of text typed on the page, over a paragraph printed on two lines of page 0: "Bonjour "
// from x 60 in steps of 10 pt, then "monde" on the line below.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const TEXT = 'Bonjour monde'

const GEOMETRY: FieldGeometry[] = [{
   page:  0,
   node:  'paragraph',
   field: 'body',
   lines: [
      { top: 60, baseline: 70, height: 12, clusters: [...'Bonjour '].map((_, index) => [index, index + 1, 60 + index * 10, 10]) },
      { top: 74, baseline: 84, height: 12, clusters: [...'monde'].map((_, index) => [8 + index, 9 + index, 60 + index * 10, 10]) },
   ],
}]

// The document the field is read from; the layers only compare it.
const FIELD_DOCUMENT = {} as TypstDocument

function fieldOf(modelText = TEXT, shownText: string | null = TEXT): EditedField {
   return { target: { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }, key: 'body', modelText, shownText, fields: GEOMETRY, defaultPage: 0, document: FIELD_DOCUMENT }
}

let container: HTMLDivElement
let root: Root
let store: TextCaretStore
let hosts: PageHostStore
let echo: EchoCaretSource & { set: (next: EchoCaret | null) => void }

/** An echo layer's caret, set by hand. */
function createEchoSource(): EchoCaretSource & { set: (next: EchoCaret | null) => void } {
   let current: EchoCaret | null = null
   const listeners = new Set<() => void>()
   return {
      caret:     () => current,
      subscribe: listener => {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
      set: next => {
         current = next
         listeners.forEach(listener => listener())
      },
   }
}

/** One drawn page, offered to the layers at its scale as the canvas page offers itself. */
function Page({ pageIndex, scale }: { pageIndex: number; scale: number }) {
   const [element, setElement] = useState<HTMLDivElement | null>(null)
   useLayoutEffect(() => {
      if (element === null) return
      hosts.set(pageIndex, { element, scale })
      return () => hosts.remove(pageIndex, element)
   }, [element, pageIndex, scale])
   return createElement('div', { ref: setElement, 'data-page-index': pageIndex, 'data-page-width-pt': 600, 'data-page-height-pt': 800, 'data-page-density-width': 600 })
}

function render(field: EditedField, scale: number, pageIndex = 0): void {
   act(() => root.render(createElement(Fragment, null,
      createElement(Page, { pageIndex, scale }),
      createElement(TypstTextSelection, { store, field, hosts }),
      createElement(TypstCaret, { store, field, hosts, echo }))))
}

function place(offset: number, anchor = offset): void {
   act(() => store.set({
      target:    { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null },
      selection: { anchor, caret: { offset, prefersEnd: false, goalX: null } },
      page:      0,
      serial:    (store.get()?.serial ?? 0) + 1,
   }))
}

function caret(): HTMLElement | null {
   return container.querySelector<HTMLElement>('[data-typst-caret]')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Object.assign(window, { devicePixelRatio: 1 })
   store = createTextCaretStore()
   hosts = createPageHostStore()
   echo = createEchoSource()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   setPriorityPage(null)
})

describe('the caret', () => {
   it('blinks at rest at the end of its field when the keys started the typing, its height its line\'s', () => {
      render(fieldOf(), 1)
      expect(caret()?.dataset.caretLook).toBe('blink')
      expect(caret()?.className).toContain('animate-[typst-caret-blink_1060ms_step-end_infinite]')
      expect(caret()?.style.left).toBe('110px')
      expect([caret()?.style.top, caret()?.style.height]).toEqual(['74px', '12px'])
   })

   it('restarts its blink on every move: a fresh element, shown first', () => {
      render(fieldOf(), 1)
      place(3)
      const first = caret()
      expect(first?.style.left).toBe('90px')
      place(4)
      expect(caret()).not.toBe(first)
      expect(caret()?.dataset.caretLook).toBe('blink')
      expect(caret()?.style.left).toBe('100px')
   })

   it('stays solid while the model holds text the shown page does not print yet, where the page has the caret', () => {
      render(fieldOf('BonjourXX monde', TEXT), 1)
      place(9)
      expect(caret()?.dataset.caretLook).toBe('solid')
      expect(caret()?.className).not.toContain('animate-')
      // The caret holds where the shown page has it: after "Bonjour", before the text it lacks.
      expect(caret()?.style.left).toBe('130px')
   })

   it('follows the zoom: the same caret at twice the scale stands twice as far', () => {
      render(fieldOf(), 1)
      place(3)
      render(fieldOf(), 2)
      expect([caret()?.style.left, caret()?.style.top, caret()?.style.height]).toEqual(['180px', '120px', '24px'])
   })

   it('is drawn on its own page only, and makes that page the priority page while it is there', () => {
      render(fieldOf(), 1, 1)
      expect(caret()).toBeNull()
      expect(priorityPage()).toBeNull()
      render(fieldOf(), 1, 0)
      expect(priorityPage()).toEqual({ page: 0, milli: 1000 })
      act(() => root.render(null))
      expect(priorityPage()).toBeNull()
   })

   it('hides under a selection, which is drawn per line in the accent', () => {
      render(fieldOf(), 1)
      place(10, 3)
      expect(caret()?.dataset.caretLook).toBe('hidden')
      const rects = [...container.querySelectorAll<HTMLElement>('[data-text-selection="text"]')]
      expect(rects.map(rect => [rect.style.left, rect.style.top, rect.style.width])).toEqual([['90px', '60px', '50px'], ['60px', '74px', '20px']])
      expect(rects[0].className).toContain('bg-accent-fill/25')
   })
})

describe('the caret over an echo', () => {
   // "Bonjour" typed into "Bonjour monde" as "BonjourXYZ monde": the echo drew "XYZ" after x 130, 24 pt wide.
   const TYPED = 'BonjourXYZ monde'
   const echoed = (keys: number): EchoCaret => ({
      key: 'paragraph|body', modelText: TEXT.slice(0, 7) + 'XYZ'.slice(0, keys) + TEXT.slice(7), offset: 7 + keys,
      rect: { page: 0, x: 130 + keys * 8, top: 60, height: 12 },
   })

   it('stands after one echoed key, on the echo line, in the frame the echo is drawn', () => {
      render(fieldOf('BonjourX monde', TEXT), 1)
      place(8)
      act(() => echo.set(echoed(1)))
      expect([caret()?.style.left, caret()?.style.top, caret()?.style.height]).toEqual(['138px', '60px', '12px'])
      expect(caret()?.dataset.caretLook).toBe('solid')
   })

   it('rides three echoed keys, a fresh element on each, so the blink restarts', () => {
      render(fieldOf(TYPED, TEXT), 1)
      place(10)
      act(() => echo.set(echoed(3)))
      const first = caret()
      expect(first?.style.left).toBe('154px')
      place(10)
      expect(caret()).not.toBe(first)
      expect(caret()?.style.left).toBe('154px')
   })

   it('hands back to the page\'s geometry when the true page lands, at the same place when they agree', () => {
      render(fieldOf(TYPED, TEXT), 1)
      place(10)
      act(() => echo.set(echoed(3)))
      const landed: FieldGeometry[] = [{ ...GEOMETRY[0], lines: [{ ...GEOMETRY[0].lines[0], clusters: [...'BonjourXYZ '].map((_, index) => [index, index + 1, 60 + index * 10 - (index >= 7 ? (index - 7) * 2 : 0), index >= 7 ? 8 : 10]) }, GEOMETRY[0].lines[1]] }]
      const settled: EditedField = { ...fieldOf(TYPED, TYPED), fields: landed }
      render(settled, 1)
      act(() => echo.set(null))
      expect([caret()?.style.left, caret()?.dataset.caretLook]).toEqual(['154px', 'blink'])
   })

   it('lets go on a Backspace and on an arrow, back to the page\'s geometry', () => {
      render(fieldOf(TYPED, TEXT), 1)
      place(10)
      act(() => echo.set(echoed(3)))
      // An arrow: the caret leaves the echo's end.
      place(9)
      expect(caret()?.style.left).toBe('130px')
      // A Backspace: the field's text is no longer the one echoed.
      render(fieldOf('BonjourXY monde', TEXT), 1)
      place(9)
      expect(caret()?.style.left).toBe('130px')
   })

   it('ignores an echo of another field', () => {
      render(fieldOf(TYPED, TEXT), 1)
      place(10)
      act(() => echo.set({ ...echoed(3), key: 'other|body' }))
      expect(caret()?.style.left).toBe('130px')
   })
})
