// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FIELD_DROP_EVENT } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider, useToast } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { fieldAt } from '../../lib/typst/model/dataPath'
import { buildPressFixture } from '../../lib/typst/model/fixtures'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { dataFieldRows } from '../../lib/typst/press/dataPanelRows'
import { FieldEditor } from './FieldEditor'
import { FieldList } from './FieldList'
import type { FieldDropDetail } from '../../contexts/FieldChipContext'
import type { BlockNode, DataPath, OperationResult, TypstDocument } from '../../lib/typst/model/types'

// The invoice fixture's fields in the Data panel, every row 28 px tall from the top of a 300 px wide panel, over a
// stand-in editing seam that applies each commit. The rows, in order: invoice 0, number 1, issueDate 2,
// purchaseOrder 3, client 4, name 5, city 6, vatNumber 7, items 8, description 9, quantity 10, unitPrice 11,
// amount 12, total 13, payment 14, date 15, amount 16.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const ROW_HEIGHT = 28
const PANEL_WIDTH = 300

let container: HTMLDivElement
let root: Root
let commits: { undoKind: string; coalesce: boolean | undefined }[]
const scene: { document: TypstDocument; toasts: string[] } = { document: buildPressFixture(), toasts: [] }

function applyCommit(
   undoKind:  string,
   operation: (current: TypstDocument) => OperationResult,
   options:   { coalesce?: boolean } | undefined,
   show:      (document: TypstDocument) => void,
): string[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push({ undoKind, coalesce: options?.coalesce })
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Toasts() {
   const { toasts } = useToast()
   useEffect(() => { scene.toasts = toasts.map(toast => toast.message) })
   return null
}

// The panel's scrolling body, built by the harness.
const scrollRef: RefObject<HTMLDivElement | null> = { current: null }

function Panel({ document }: { document: TypstDocument }) {
   const [expanded, setExpanded] = useState<DataPath | null>(null)
   const [collapsed, setCollapsed] = useState<ReadonlySet<DataPath>>(new Set())
   const rows = dataFieldRows(document.press?.fields ?? [], collapsed, '')
   return createElement('div', { ref: scrollRef, 'data-test-panel': '' }, createElement(FieldList, {
      rows,
      required:     new Map(),
      added:        new Set<string>(),
      expanded,
      setExpanded,
      collapsed,
      setCollapsed,
      isSearching:  false,
      scrollRef,
      onToggleCollapse: () => {},
      onRequestDelete:  () => {},
   }))
}

function Harness({ child }: { child: (document: TypstDocument) => ReturnType<typeof createElement> }) {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      commit:    (undoKind: string, operation: (current: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) =>
         applyCommit(undoKind, operation, options, setDocument),
      applyView: () => {},
      reveal:    () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: [createElement(Toasts, { key: 'toasts' }), createElement('div', { key: 'child' }, child(document))] })
}

function mount(child: (document: TypstDocument) => ReturnType<typeof createElement>): void {
   const harness = createElement(ToastProvider, { children: createElement(Harness, { child }) })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: harness })))
}

function box(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Element.prototype.getBoundingClientRect = function (this: Element) {
      const row = this.hasAttribute('data-field-row') ? this : this.hasAttribute('data-field-block') ? this.querySelector('[data-field-row]') : null
      if (row !== null) {
         const index = Array.from(document.querySelectorAll('[data-field-row]')).indexOf(row)
         return box(0, index * ROW_HEIGHT, PANEL_WIDTH, ROW_HEIGHT)
      }
      return box(0, 0, PANEL_WIDTH, 1000)
   }
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   scene.document = buildPressFixture()
   scene.toasts = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function row(path: string): HTMLElement {
   const element = container.querySelector<HTMLElement>(`[data-field-row="${path}"]`)
   if (element === null) throw new Error(`no row ${path}`)
   return element
}

function rowMiddle(index: number): number {
   return index * ROW_HEIGHT + ROW_HEIGHT / 2
}

function press(path: string, clientX: number, clientY: number): void {
   act(() => { row(path).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX, clientY })) })
}

function pointer(type: string, clientX: number, clientY: number): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX, clientY })) })
}

function keysOf(parentPath: string): string[] {
   return fieldAt(scene.document.press!.fields, parentPath)?.fields?.map(field => field.key) ?? []
}

// ########
// # DRAG #
// ########

describe('dragging a field row in the Data panel', () => {
   it('marks the expanded field with the selected tint and the accent icon, no bar', () => {
      mount(document => createElement(Panel, { document }))
      act(() => row('client.vatNumber').click())
      const on = row('client.vatNumber')
      expect(on.classList.contains('bg-selected')).toBe(true)
      expect(on.classList.contains('bg-hover')).toBe(false)
      expect(on.className).not.toContain('before:')
      expect(on.className).not.toContain('bg-data')
      expect(on.querySelector('svg.text-accent-fill')).not.toBeNull()
      const off = row('client.name')
      expect(off.classList.contains('bg-selected')).toBe(false)
      expect(off.classList.contains('hover:bg-hover')).toBe(true)
   })


   it('reorders among its siblings in one step, with no pill and no toast', () => {
      mount(document => createElement(Panel, { document }))
      press('client.vatNumber', 150, rowMiddle(7))
      pointer('pointermove', 150, 5 * ROW_HEIGHT + 2)
      expect(container.querySelector('.field-drop-line')).not.toBeNull()
      expect(container.querySelector('[role="status"]')).toBeNull()
      pointer('pointerup', 150, 5 * ROW_HEIGHT + 2)
      expect(keysOf('client')).toEqual(['vatNumber', 'name', 'city'])
      expect(commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      expect(scene.toasts).toEqual([])
   })

   it('moves into an object held over the middle of its row, showing the new path in the row', () => {
      mount(document => createElement(Panel, { document }))
      press('total', 150, rowMiddle(13))
      pointer('pointermove', 150, rowMiddle(14))
      expect(row('payment').textContent).toContain('payment.total')
      pointer('pointerup', 150, rowMiddle(14))
      expect(keysOf('payment')).toEqual(['date', 'amount', 'total'])
      const table = findNode(scene.document, 'items-table')!.node as BlockNode
      expect(table.richRows?.[1][2][0].field).toBe('payment.total')
      expect(scene.toasts).toEqual(['Moved to payment.total. 1 chip follows it, with its sample values.'])
   })

   it('pulls a field out of an object at the level the pointer\'s left edge asks for, naming the new path', () => {
      mount(document => createElement(Panel, { document }))
      press('payment.date', 150, rowMiddle(15))
      pointer('pointermove', 5, 16 * ROW_HEIGHT + 22)
      expect(container.querySelector('[role="status"]')?.textContent).toBe('New path: date')
      pointer('pointerup', 5, 16 * ROW_HEIGHT + 22)
      expect(scene.document.press!.fields.map(field => field.key)).toEqual(['invoice', 'client', 'items', 'total', 'payment', 'date'])
   })

   it('refuses a crossing into an array\'s items while the field is read, saying why, and moves nothing', () => {
      mount(document => createElement(Panel, { document }))
      press('total', 150, rowMiddle(13))
      pointer('pointermove', 150, rowMiddle(8))
      const reason = 'Can\'t move into items while total is in use (1 chip): each item there has its own value.'
      expect(container.querySelector('[role="status"]')?.textContent).toBe(reason)
      expect(document.body.classList.contains('field-move-refused')).toBe(true)
      pointer('pointerup', 150, rowMiddle(8))
      expect(commits).toEqual([])
      expect(scene.toasts).toEqual([reason])
   })

   it('cancels on Escape, and a press below the activation distance stays a click', () => {
      mount(document => createElement(Panel, { document }))
      press('total', 150, rowMiddle(13))
      pointer('pointermove', 150, rowMiddle(14))
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(container.querySelector('.field-drop-line, [role="status"]')).toBeNull()
      pointer('pointerup', 150, rowMiddle(14))
      expect(commits).toEqual([])
      press('client.city', 150, rowMiddle(6))
      pointer('pointermove', 152, rowMiddle(6))
      pointer('pointerup', 152, rowMiddle(6))
      expect(commits).toEqual([])
      expect(document.body.classList.contains('field-moving')).toBe(false)
   })

   it('drops a field that prints a value onto a text outside the panel as a chip', () => {
      mount(document => createElement(Panel, { document }))
      const text = document.createElement('p')
      text.setAttribute('data-rich', 'true')
      document.body.appendChild(text)
      const received: FieldDropDetail[] = []
      text.addEventListener(FIELD_DROP_EVENT, event => received.push((event as CustomEvent<FieldDropDetail>).detail))
      document.elementFromPoint = () => text
      press('client.name', 150, rowMiddle(5))
      pointer('pointermove', 500, 40)
      expect(document.body.classList.contains('field-move-refused')).toBe(false)
      pointer('pointerup', 500, 40)
      expect(received).toEqual([{ path: 'client.name', clientX: 500, clientY: 40 }])
      expect(commits).toEqual([])
      text.remove()
   })
})

// ############
// # MENU     #
// ############

describe('the row menu', () => {
   it('lists every destination, the ones it cannot take off with their reason', () => {
      mount(document => createElement(Panel, { document }))
      act(() => { row('total').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })) })
      const items = Array.from(document.body.querySelectorAll<HTMLButtonElement>('.fixed button'))
      const labels = items.map(item => [item.textContent, item.getAttribute('aria-disabled') === 'true'])
      const up = String.fromCodePoint(0x2191)
      const down = String.fromCodePoint(0x2193)
      expect(labels).toEqual([
         [`Move upAlt+${up}`, false], [`Move downAlt+${down}`, false], ['Top levelhere now', true], ['invoice', false], ['client', false],
         ['items (each item)in use', true], ['payment', false], ['Delete field', false],
      ])
      expect(items[5].title).toBe('Can\'t move into items while total is in use (1 chip): each item there has its own value.')
      act(() => items[6].click())
      expect(keysOf('payment')).toEqual(['date', 'amount', 'total'])
   })
})

// ##########
// # RETYPE #
// ##########

describe('changing the type of a field that has fields and chips', () => {
   function editor(document: TypstDocument) {
      const client = fieldAt(document.press!.fields, 'client')!
      return createElement(FieldEditor, { path: 'client', field: client, isRequired: true, example: '', onRenamed: () => {}, onDelete: () => {} })
   }

   function typeOption(label: string): HTMLButtonElement {
      const option = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(button => button.textContent === label)
      if (option === undefined) throw new Error(`no option ${label}`)
      return option
   }

   it('says the options that would remove something ask first', () => {
      mount(editor)
      expect(typeOption('String').title).toBe('String (asks first)')
      expect(typeOption('Array').title).toBe('Array (asks first)')
      expect(typeOption('Object').title).toBe('Object')
   })

   it('asks first, keeping the type until confirmed, then applies it in one step', () => {
      mount(editor)
      act(() => typeOption('String').click())
      expect(commits).toEqual([])
      expect(typeOption('Object').getAttribute('aria-checked')).toBe('true')
      expect(document.body.textContent).toContain('Change "client" to String?')
      expect(document.body.textContent).toContain(
         'Changing client to String removes its 3 fields and the 2 chips that read them (Client : {client.name}, {cli). Its sample values are cleared. Ctrl+Z brings everything back.',
      )
      const confirm = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === 'Change type')!
      act(() => confirm.click())
      expect(commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      expect(fieldAt(scene.document.press!.fields, 'client')).toEqual({ key: 'client', type: 'string' })
   })

   it('changes nothing when the confirm is cancelled', () => {
      mount(editor)
      act(() => typeOption('String').click())
      const cancel = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === 'Cancel')!
      act(() => cancel.click())
      expect(commits).toEqual([])
      expect(document.body.textContent).not.toContain('Change type')
   })
})
