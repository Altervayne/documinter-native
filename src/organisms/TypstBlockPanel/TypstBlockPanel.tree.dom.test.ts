// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider, useToast } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstBlockPanel } from '.'
import { emitTypstDocument, previewEmitOptions } from '../../lib/typst/emitDocument'
import { stopNesting, tableAt } from '../../lib/typst/model/bindingOperations'
import { TYPST_STRUCTURE_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { buildTreeInvoiceDocument, TREE_TABLE_ID, treeInvoiceEnvelope } from '../../lib/typst/pressGate/invoiceTreeDocument'
import type { Lang } from '../../lib/i18n'
import type { DataField, OperationResult, TableRowBinding, TypstDocument } from '../../lib/typst/model/types'

// The Block panel's Data section for a repeating table: Nested items (the Nest items from... button listing the
// recursive fields, or the chip with its Stop cross and the sample's counts), and for a tree Indent per level,
// Numbering, Page breaks, Items with the note that totals come from the data. Each control is one commit that changes
// the emitted source; Nest and Stop nesting are one structural step each with their toast.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
// What the harness reports: the document as the last commit left it, and the toasts showing.
const state: { current: TypstDocument; toasts: string[] } = { current: null as unknown as TypstDocument, toasts: [] }

function rangeOf(document: TypstDocument = state.current): TableRowBinding {
   const binding = tableAt(document, TREE_TABLE_ID)?.rowBindings?.[0]
   if (binding === undefined) throw new Error('a range')
   return binding
}

function mainOf(document: TypstDocument = state.current): string {
   return emitTypstDocument(document, treeInvoiceEnvelope(), previewEmitOptions(() => null)).main
}

function Toasts() {
   const { toasts } = useToast()
   useEffect(() => { state.toasts = toasts.map(toast => toast.message) })
   return null
}

/** Runs an operation on the document as the last commit left it and records it as one undo step. */
function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(state.current)
   if (result.touched.length === 0) return []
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
      selectedId: TREE_TABLE_ID,
      templateMode: null,
      positionNote: null,
      overlappingItem: null,
      deleteRefused: null,
      nameFocus: null,
      focusName: () => {},
      selectedGuide: null,
      selectGuide: () => {},
      guideFieldFocus: null,
      focusGuideField: () => {},
      openEditor: () => {},
      select: () => {},
      reveal: () => {},
      requestPosition: () => {},
      noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement('div', null, createElement(TypstBlockPanel), createElement(Toasts)) }) }) })
}

function show(document: TypstDocument, lang: Lang = 'en'): void {
   state.current = document
   commits = []
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
   const data = container.querySelector('[data-panel-section="data"]')
   if (data !== null && data.querySelector('button')?.getAttribute('aria-expanded') !== 'true') act(() => data.querySelector('button')?.click())
}

function dataSection(): HTMLElement {
   const element = container.querySelector<HTMLElement>('[data-panel-section="data"]')
   if (element === null) throw new Error('no Data section')
   return element
}

function labels(): string[] {
   return Array.from(dataSection().querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function buttonNamed(label: string, within: ParentNode = dataSection()): HTMLButtonElement | undefined {
   return Array.from(within.querySelectorAll<HTMLButtonElement>('button, [role="radio"]')).find(element => element.textContent === label || element.getAttribute('aria-label') === label)
}

function checkbox(label: string): HTMLElement {
   const found = Array.from(dataSection().querySelectorAll<HTMLElement>('[role="checkbox"]')).find(element => element.textContent === label)
   if (found === undefined) throw new Error(`no ${label} checkbox`)
   return found
}

function menuItem(label: string): HTMLElement {
   const found = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(element => element.textContent?.startsWith(label))
   if (found === undefined) throw new Error(`no ${label} menu item`)
   return found
}

function withoutRecursion(document: TypstDocument): TypstDocument {
   const press = document.press
   if (press === undefined) throw new Error('a Press')
   const fields = press.fields.map((field): DataField => field.key !== 'lines' ? field : {
      ...field,
      fields: (field.fields ?? []).map((child): DataField => child.key === 'sub_lines' ? { key: 'sub_lines', type: 'array', itemType: 'object', fields: [{ key: 'label', type: 'string' }] } : child),
   })
   return { ...document, press: { ...press, fields } }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   state.toasts = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('a table that nests', () => {
   it('lists its Data in the fixed order, the summary naming both arrays and the chip carrying the sample\'s counts', () => {
      show(buildTreeInvoiceDocument())
      expect(labels().slice(0, 8)).toEqual(['Repeats', 'Nested items', 'Indent per level', 'Numbering', 'Page breaks', 'Items', 'Item style rules', 'Visibility'])
      expect(dataSection().textContent).toContain('Row 1 repeats for each item of lines, and for the items of sub_lines under each (18 in this sample).')
      expect(dataSection().querySelector('[data-nested-chip]')?.textContent).toBe('sub_lines')
      expect(dataSection().querySelector('[data-nested-summary]')?.textContent).toBe('3 levels in this sample. 18 items in the data, 18 print.')
      expect(checkbox('Keep a row with its first sub-row').getAttribute('aria-checked')).toBe('true')
      expect(checkbox('Repeat the open rows at the top of the next page').getAttribute('aria-checked')).toBe('false')
      expect(dataSection().textContent).toContain('The indent stops growing at level 6; no row is ever left out.')
   })

   it('sets the numbering in one step that changes the source, and shows its reset only while off the default', () => {
      show(buildTreeInvoiceDocument())
      const before = mainOf()
      expect(dataSection().querySelector('[data-field-reset][aria-label^="Numbering"]')).toBeNull()
      click(buttonNamed('1.a.i'))
      expect(rangeOf().numbering).toBe('letters')
      expect(mainOf()).not.toBe(before)
      expect(commits).toHaveLength(1)
      click(dataSection().querySelector('[data-field-reset][aria-label^="Numbering"]'))
      expect(rangeOf().numbering).toBeUndefined()
      expect(mainOf()).toBe(before)
   })

   it('sets each page-break keep on its own, the second changing what is emitted', () => {
      show(buildTreeInvoiceDocument())
      const before = mainOf()
      click(checkbox('Repeat the open rows at the top of the next page'))
      expect(rangeOf().keeps).toEqual({ repeatOpen: true })
      expect(mainOf()).not.toBe(before)
      click(checkbox('Keep a row with its first sub-row'))
      expect(rangeOf().keeps).toEqual({ repeatOpen: true, withFirstChild: false })
      expect(commits).toHaveLength(2)
   })

   it('sets the indent from the length field, stored in millimetres and emitted', () => {
      show(buildTreeInvoiceDocument())
      const before = mainOf()
      const field = dataSection().querySelector<HTMLInputElement>('input[aria-label="Indent per level"]')
      if (field === null) throw new Error('no indent field')
      act(() => {
         field.focus()
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, '9')
         field.dispatchEvent(new Event('input', { bubbles: true }))
         field.blur()
      })
      expect(rangeOf().indent).toEqual({ unit: 'mm', value: 9 })
      expect(mainOf()).not.toBe(before)
   })

   it('stops nesting in one structural step that keeps every chip and says how many sub-items stay in the data', () => {
      show(buildTreeInvoiceDocument())
      click(dataSection().querySelector('[data-stop-nesting]'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(state.current).toEqual(stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document)
      expect(state.toasts).toEqual(['Nesting stopped: the first level prints, 14 sub-items stay in the data.'])
      expect(dataSection().querySelector('[data-nested-chip]')).toBeNull()
      expect(buttonNamed('Nest items from...')).toBeDefined()
   })

   it('says it in French, accents kept', () => {
      show(buildTreeInvoiceDocument(), 'fr')
      expect(labels().slice(0, 6)).toEqual(['Répétition', 'Éléments imbriqués', 'Retrait par niveau', 'Numérotation', 'Sauts de page', 'Éléments'])
      expect(dataSection().querySelector('[data-nested-summary]')?.textContent).toBe('3 niveaux dans cet exemple. 18 éléments dans les données, 18 s\'impriment.')
   })
})

describe('a table that repeats and does not nest yet', () => {
   it('offers Nest items from..., listing the recursive field, and nests in one structural step with its toast', () => {
      show(stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document)
      expect(labels().slice(0, 3)).toEqual(['Repeats', 'Nested items', 'Visibility'])
      expect(dataSection().textContent).toContain('Array fields whose items are the same as an item of lines.')
      click(buttonNamed('Nest items from...'))
      expect(menuItem('sub_lines').textContent).toContain('same as lines')
      click(menuItem('sub_lines'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(rangeOf().nested).toBe('lines[].sub_lines')
      expect(state.toasts).toEqual(['The rows now nest: 18 rows print, 3 levels deep.'])
      expect(labels().slice(0, 5)).toEqual(['Repeats', 'Nested items', 'Indent per level', 'Numbering', 'Page breaks'])
   })

   it('says why nothing can nest when no field of the array holds items of its own kind', () => {
      show(withoutRecursion(stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document))
      expect(dataSection().textContent).toContain('No field of lines holds items of its own kind. Set a field\'s items to "Same as lines" in the Data panel.')
      click(buttonNamed('Nest items from...'))
      const disabled = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(element => element.textContent?.startsWith('sub_lines'))
      expect(disabled?.getAttribute('aria-disabled')).toBe('true')
      expect(commits).toEqual([])
   })
})

describe('the range\'s Items, the note that totals come from the data, and the Item style rules', () => {
   it('says nothing of totals while the range filters nothing, and offers All items, Only items where and Hide when', () => {
      show(buildTreeInvoiceDocument())
      expect(dataSection().querySelector('[data-totals-note]')).toBeNull()
      expect(dataSection().textContent).toContain('Tested on each item before numbering: an item number counts the rows that print.')
      const options = Array.from(dataSection().querySelectorAll('[role="radiogroup"][aria-label="Items"] [role="radio"]')).map(option => option.textContent)
      expect(options).toEqual(['All items', 'Only items where', 'Hide when'])
   })

   it('reads Row rules with the totals note and the hidden-rows line once a hide rule is the range\'s visibility, and lists the item style rule', () => {
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(labels()).toContain('Row rules')
      expect(labels()).not.toContain('Items')
      expect(dataSection().querySelector('[data-totals-note]')?.textContent).toBe(
         'Totals come from the data. A total still includes the rows this filter hides, so a printed total can exceed the rows printed under it.')
      expect(dataSection().textContent).toContain('A row hidden by a rule hides its sub-rows too. Hidden rows leave no gap: the numbers run on, as under a filter.')
      expect(dataSection().textContent).toContain('level')
      expect(dataSection().textContent).not.toContain('#level')
   })

   it('returns to All items when the rule is reset, in one step', () => {
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      const before = rangeOf().rules?.visibility
      expect(before?.mode).toBe('hideWhen')
      click(dataSection().querySelector('[data-field-reset][aria-label^="Row rules"]'))
      expect(rangeOf().rules?.visibility).toBeUndefined()
      expect(commits).toHaveLength(1)
      expect(dataSection().querySelector('[data-totals-note]')).toBeNull()
   })
})
