// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider } from '../../contexts/SampleWindowContext'
import { ToastProvider, useToast } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { stopNesting, tableAt, treeRangeOf } from '../../lib/typst/model/bindingOperations'
import { fieldAt } from '../../lib/typst/model/dataPath'
import { TYPST_STRUCTURE_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from '../../lib/typst/pressGate/invoiceTreeDocument'
import { TypstDataPanel } from './index'
import type { Lang } from '../../lib/i18n'
import type { DataField, OperationResult, TypstDocument } from '../../lib/typst/model/types'

// Declaring "Same as lines" in the Data panel: the tag on the field's row with nothing under it, the field editor's
// Its own type / Same as choice, the offer the samples suggest, the confirm before fields of its own go, and what
// deleting or retyping the field says about the table nesting through it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SUB_LINES = 'lines[].sub_lines'

let container: HTMLDivElement
let root: Root
let commits: string[]
// What the harness reports: the document as the last commit left it, and the toasts showing.
const state: { current: TypstDocument; toasts: string[] } = { current: null as unknown as TypstDocument, toasts: [] }

function Toasts() {
   const { toasts } = useToast()
   useEffect(() => { state.toasts = toasts.map(toast => toast.message) })
   return null
}

/** Runs an operation on the document as the last commit left it and records it as one undo step. */
function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(state.current)
   if (result.document === state.current) return []
   commits.push(undoKind)
   state.current = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(state.current)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      applyView: () => {},
      reveal: () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children:
      createElement(SampleWindowProvider, { children: createElement('div', null, createElement(TypstDataPanel), createElement(Toasts)) }) })
}

function mount(document: TypstDocument, lang: Lang = 'en'): void {
   state.current = document
   commits = []
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
}

/** The tree invoice with `sub_lines` an array of objects of its own: `fields` are what it holds. */
function ownType(fields: DataField[] | undefined): TypstDocument {
   const flat = stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document
   const press = flat.press
   if (press === undefined) throw new Error('a Press')
   const own: DataField = fields === undefined
      ? { key: 'sub_lines', type: 'array', itemType: 'object', fields: [] }
      : { key: 'sub_lines', type: 'array', itemType: 'object', fields }
   const next = press.fields.map((field): DataField => field.key !== 'lines' ? field : { ...field, fields: (field.fields ?? []).map(child => child.key === 'sub_lines' ? own : child) })
   return { ...flat, press: { ...press, fields: next } }
}

function row(path: string): HTMLElement {
   const found = container.querySelector<HTMLElement>(`[data-field-row="${path}"]`)
   if (found === null) throw new Error(`no ${path} row`)
   return found
}

function openEditor(path: string): void {
   act(() => row(path).click())
}

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function option(group: string, label: string): HTMLElement {
   const found = Array.from(container.querySelectorAll<HTMLElement>(`[role="radiogroup"][aria-label="${group}"] [role="radio"]`)).find(element => element.textContent === label)
   if (found === undefined) throw new Error(`no ${label} option`)
   return found
}

function dialog(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('[role="dialog"]')
}

function dialogButton(label: string): HTMLElement {
   const found = Array.from(dialog()?.querySelectorAll<HTMLElement>('button') ?? []).find(element => element.textContent === label)
   if (found === undefined) throw new Error(`no ${label} in the dialog`)
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   state.toasts = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('a field declared the same as its enclosing array', () => {
   it('is one row with the "same as lines" tag, no fold arrow and nothing listed under it', () => {
      mount(buildTreeInvoiceDocument())
      const tagged = row(SUB_LINES)
      expect(tagged.querySelector('[data-same-as]')?.textContent).toBe('same as lines')
      expect(tagged.querySelector('[aria-expanded]')).toBeNull()
      expect(container.querySelectorAll('[data-field-row^="lines[].sub_lines"]')).toHaveLength(1)
      expect(row('lines[].label').querySelector('[data-same-as]')).toBeNull()
   })

   it('opens with Same as lines chosen, the types gone, the fields that repeat named and the table that nests from it', () => {
      mount(buildTreeInvoiceDocument())
      openEditor(SUB_LINES)
      expect(option('Each item is', 'Same as lines').getAttribute('aria-checked')).toBe('true')
      expect(option('Each item is', 'Its own type').getAttribute('aria-checked')).toBe('false')
      expect(container.querySelector('[role="radiogroup"][aria-label="Type"] [aria-checked="true"]')?.textContent).toBe('Array')
      expect(container.textContent).toContain('Each item has the fields of an item of lines, at any depth: label, qty, total, billed, sub_lines. The data can nest as deep as it likes.')
      expect(container.querySelector('[data-nested-use]')?.textContent).toContain('nests items from this field.')
   })

   it('turns back to its own type in one structural step, the table stops nesting and the toast says so', () => {
      mount(buildTreeInvoiceDocument())
      openEditor(SUB_LINES)
      click(option('Each item is', 'Its own type'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(fieldAt(state.current.press?.fields ?? [], SUB_LINES)?.recursive).toBeUndefined()
      const table = tableAt(state.current, TREE_TABLE_ID)
      expect(table !== null && treeRangeOf(table)).toBeFalsy()
      expect(state.toasts).toEqual(['The table no longer nests its items.'])
      expect(row(SUB_LINES).querySelector('[data-same-as]')).toBeNull()
   })

   it('says it in French', () => {
      mount(buildTreeInvoiceDocument(), 'fr')
      expect(row(SUB_LINES).querySelector('[data-same-as]')?.textContent).toBe('comme lines')
      openEditor(SUB_LINES)
      expect(option('Chaque élément est', 'Comme lines').getAttribute('aria-checked')).toBe('true')
      expect(option('Chaque élément est', 'Son propre type')).toBeDefined()
   })
})

describe('declaring the items the same as the enclosing array', () => {
   it('is offered only on an array inside an array of objects', () => {
      mount(ownType([]))
      openEditor('lines')
      expect(container.querySelector('[role="radiogroup"][aria-label="Each item is"]')).not.toBeNull()
      expect(Array.from(container.querySelectorAll('[role="radio"]')).some(element => element.textContent === 'Same as lines')).toBe(false)
   })

   it('sets the flag in one step with no ask when the array holds no fields of its own', () => {
      mount(ownType([]))
      openEditor(SUB_LINES)
      click(option('Each item is', 'Same as lines'))
      expect(dialog()).toBeNull()
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(fieldAt(state.current.press?.fields ?? [], SUB_LINES)).toEqual({ key: 'sub_lines', type: 'array', itemType: 'object', recursive: true })
      expect(state.toasts).toEqual([])
   })

   it('asks first when fields of its own would go, naming how many, and keeps them on Cancel', () => {
      mount(ownType([{ key: 'label', type: 'string' }, { key: 'qty', type: 'number' }]))
      openEditor(SUB_LINES)
      click(option('Each item is', 'Same as lines'))
      expect(dialog()?.textContent).toContain('Changing sub_lines to Same as lines removes its 2 fields.')
      click(dialogButton('Cancel'))
      expect(commits).toEqual([])
      expect(fieldAt(state.current.press?.fields ?? [], SUB_LINES)?.fields).toHaveLength(2)
      click(option('Each item is', 'Same as lines'))
      click(dialogButton('Change type'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(fieldAt(state.current.press?.fields ?? [], SUB_LINES)?.recursive).toBe(true)
   })

   it('offers it when the samples show sub-lines holding sub-lines, as one sentence and a button doing the same step', () => {
      mount(ownType([]))
      openEditor(SUB_LINES)
      expect(container.querySelector('[data-recursion-proposal]')?.textContent).toContain('sub_lines looks like lines. Same items?')
      click(container.querySelector('[data-recursion-proposal] button'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(fieldAt(state.current.press?.fields ?? [], SUB_LINES)?.recursive).toBe(true)
      expect(container.querySelector('[data-recursion-proposal]')).toBeNull()
   })

   it('makes no offer on a flagged field', () => {
      mount(buildTreeInvoiceDocument())
      openEditor(SUB_LINES)
      expect(container.querySelector('[data-recursion-proposal]')).toBeNull()
   })
})

describe('what deleting or retyping the field a table nests through says', () => {
   it('asks before a change of type, naming the table that stops and the setting cleared', () => {
      mount(buildTreeInvoiceDocument())
      openEditor(SUB_LINES)
      click(Array.from(container.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="Type"] [role="radio"]')).find(element => element.textContent === 'String'))
      expect(dialog()?.textContent).toContain('The table nesting through it stops nesting its items.')
      expect(dialog()?.textContent).toContain('A "Same as" setting is cleared.')
      expect(commits).toEqual([])
      click(dialogButton('Change type'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(state.toasts).toEqual(['The table no longer nests its items. A "Same as" setting was cleared.'])
   })

   it('says the table stopped nesting after a delete, never silently', () => {
      mount(buildTreeInvoiceDocument())
      openEditor(SUB_LINES)
      const remove = Array.from(container.querySelectorAll<HTMLElement>('button')).find(element => element.textContent === 'Delete field')
      click(remove)
      click(dialogButton('Delete field'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(fieldAt(state.current.press?.fields ?? [], SUB_LINES)).toBeNull()
      expect(state.toasts).toEqual(['The table no longer nests its items.'])
    })
})
