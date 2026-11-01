// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider, useToast } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { useUndoOffers } from '../../hooks/useUndoOffers'
import { TypstBlockPanel } from '.'
import { emitTypstDocument, previewEmitOptions } from '../../lib/typst/emitDocument'
import { stopNesting, tableAt } from '../../lib/typst/model/bindingOperations'
import { TYPST_STRUCTURE_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { buildTreeInvoiceDocument, LARGE_ORDERS_TABLE_ID, TREE_TABLE_ID, treeInvoiceEnvelope } from '../../lib/typst/pressGate/invoiceTreeDocument'
import type { Lang } from '../../lib/i18n'
import type { CopyTrail } from '../../lib/typst/copyRegions'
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
const state: { current: TypstDocument; selected: string; toasts: string[]; actions: (string | undefined)[]; copy: CopyTrail | null; undoable: boolean; pressUndo: () => void } = {
   current: null as unknown as TypstDocument, selected: TREE_TABLE_ID, toasts: [], actions: [], copy: null, undoable: true, pressUndo: () => {},
}
// The documents before each commit, newest last: what the harness's undo steps back through.
let history: TypstDocument[] = []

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
   useEffect(() => {
      state.toasts = toasts.filter(toast => !toast.exiting).map(toast => toast.message)
      state.actions = toasts.filter(toast => !toast.exiting).map(toast => toast.action?.label)
      state.pressUndo = () => toasts.find(toast => !toast.exiting)?.action?.onClick()
   })
   return null
}

/** Runs an operation on the document as the last commit left it and records it as one undo step. */
function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(state.current)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   history.push(state.current)
   state.current = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(state.current)
   const tab = useRef('tab')
   const offers = useUndoOffers(tab)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => {
         const touched = applyCommit(undoKind, operation, setDocument)
         if (touched.length > 0) offers.historyChanged()
         return touched
      },
      ...(state.undoable ? {
         offerUndo: (label: string, edit: () => void, shown: Parameters<NonNullable<TypstEditing['offerUndo']>>[2]) => offers.offer(label, edit, shown, () => {
            const previous = history.pop()
            if (previous === undefined) return
            state.current = previous
            setDocument(previous)
            offers.historyChanged()
         }),
      } : {}),
      selectedId: state.selected,
      selectedCopy: state.copy,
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
   history = []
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
   state.actions = []
   state.copy = null
   state.undoable = true
   state.selected = TREE_TABLE_ID
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('a table that nests', () => {
   it('lists its Data in the fixed order, the summary naming both arrays and the chip carrying the sample\'s counts', () => {
      show(buildTreeInvoiceDocument())
      expect(labels().slice(0, 9)).toEqual(['Repeats', 'Nested items', 'Indent per level', 'Numbering', 'Page breaks', 'Items', 'Item style rules', 'Row rules', 'Visibility'])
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

   it('shows a reset on Page breaks only while a keep is off its default, and one step puts both back', () => {
      show(buildTreeInvoiceDocument())
      const reset = () => dataSection().querySelector('[data-field-reset][aria-label^="Page breaks"]')
      expect(reset()).toBeNull()
      click(checkbox('Repeat the open rows at the top of the next page'))
      click(checkbox('Keep a row with its first sub-row'))
      expect(rangeOf().keeps).toEqual({ repeatOpen: true, withFirstChild: false })
      click(reset())
      expect(rangeOf().keeps).toBeUndefined()
      expect(checkbox('Keep a row with its first sub-row').getAttribute('aria-checked')).toBe('true')
      expect(checkbox('Repeat the open rows at the top of the next page').getAttribute('aria-checked')).toBe('false')
      expect(reset()).toBeNull()
      expect(commits).toHaveLength(3)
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

   it('carries an Undo on the Stop nesting toast that puts the tree back, the toast going with it', () => {
      show(buildTreeInvoiceDocument())
      click(dataSection().querySelector('[data-stop-nesting]'))
      expect(state.actions).toEqual(['Undo'])
      act(() => state.pressUndo())
      expect(state.current).toEqual(buildTreeInvoiceDocument())
      expect(dataSection().querySelector('[data-nested-chip]')).not.toBeNull()
      expect(state.toasts).toEqual([])
   })

   it('drops the Undo once another edit lands, so it can never undo something else', () => {
      show(buildTreeInvoiceDocument())
      click(dataSection().querySelector('[data-stop-nesting]'))
      expect(state.actions).toEqual(['Undo'])
      click(buttonNamed('Nest items from...'))
      click(menuItem('sub_lines'))
      expect(state.toasts).toEqual(['The rows now nest: 18 rows print, 3 levels deep.'])
      expect(state.actions).toEqual(['Undo'])
      click(buttonNamed('1.a.i'))
      expect(state.toasts).toEqual([])
   })

   it('shows the toast without a button where the surface offers no undo', () => {
      state.undoable = false
      show(buildTreeInvoiceDocument())
      click(dataSection().querySelector('[data-stop-nesting]'))
      expect(state.toasts).toHaveLength(1)
      expect(state.actions).toEqual([undefined])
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
      expect(labels().slice(0, 3)).toEqual(['Repeats', 'Nested items', 'Items'])
      expect(dataSection().textContent).toContain('Array fields whose items are the same as an item of lines.')
      click(buttonNamed('Nest items from...'))
      expect(menuItem('sub_lines').textContent).toContain('same as lines')
      click(menuItem('sub_lines'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(rangeOf().nested).toBe('lines[].sub_lines')
      expect(state.toasts).toEqual(['The rows now nest: 18 rows print, 3 levels deep.'])
      expect(state.actions).toEqual(['Undo'])
      expect(labels().slice(0, 5)).toEqual(['Repeats', 'Nested items', 'Indent per level', 'Numbering', 'Page breaks'])
      act(() => state.pressUndo())
      expect(rangeOf().nested).toBeUndefined()
      expect(buttonNamed('Nest items from...')).toBeDefined()
   })

   it('shows the range Items, Item style rules and Row rules, worded for a flat table, with no tree layout and no totals note', () => {
      const flat = stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document
      show(flat)
      expect(labels().slice(0, 5)).toEqual(['Repeats', 'Nested items', 'Items', 'Item style rules', 'Row rules'])
      expect(labels()).not.toContain('Indent per level')
      expect(labels()).not.toContain('Numbering')
      expect(dataSection().textContent).toContain('Tested on each item before numbering')
      expect(dataSection().textContent).toContain('Hidden rows leave no gap: the numbers run on, as under a filter.')
      expect(dataSection().textContent).not.toContain('sub-rows too')
   })

   it('shows the filter of a flat range under Items with no totals note, where a tree shows it', () => {
      const large = buildTreeInvoiceDocument({ filterAndRule: true })
      state.selected = LARGE_ORDERS_TABLE_ID
      show(large)
      expect(labels()).toContain('Items')
      expect(labels()).toContain('Row rules')
      expect(labels()).not.toContain('Indent per level')
      expect(dataSection().querySelector('[data-totals-note]')).toBeNull()
      state.selected = TREE_TABLE_ID
      show(large)
      expect(dataSection().querySelector('[data-totals-note]')).not.toBeNull()
   })

   it('disables Nest items from... and says why when no field of the array holds items of its own kind', () => {
      show(withoutRecursion(stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document))
      expect(dataSection().textContent).toContain('No field of lines holds items of its own kind. Set a field\'s items to "Same as lines" in the Data panel.')
      const button = buttonNamed('Nest items from...')
      expect(button?.disabled).toBe(true)
      click(button)
      expect(document.body.querySelector('[role="menu"]')).toBeNull()
      expect(commits).toEqual([])
   })
})

describe('the range\'s Items and Row rules, the note that totals come from the data, and the Item style rules', () => {
   function options(label: string): (string | null)[] {
      return Array.from(dataSection().querySelectorAll(`[role="radiogroup"][aria-label="${label}"] [role="radio"]`)).map(option => option.textContent)
   }
   function chosen(label: string): string | null {
      return dataSection().querySelector(`[role="radiogroup"][aria-label="${label}"] [role="radio"][aria-checked="true"]`)?.textContent ?? null
   }
   function reset(label: string): Element | null {
      return dataSection().querySelector(`[data-field-reset][aria-label^="${label}"]`)
   }

   it('offers All items or Only items where under Items, and Always, Show when or Hide when under Row rules, with no note while nothing filters', () => {
      show(buildTreeInvoiceDocument())
      expect(options('Items')).toEqual(['All items', 'Only items where'])
      expect(options('Row rules')).toEqual(['Always', 'Show when', 'Hide when'])
      expect(chosen('Items')).toBe('All items')
      expect(chosen('Row rules')).toBe('Always')
      expect(dataSection().querySelector('[data-totals-note]')).toBeNull()
      expect(dataSection().textContent).toContain('Tested on each item before numbering: an item number counts the rows that print.')
      expect(dataSection().textContent).toContain('A row hidden by a rule hides its sub-rows too. Hidden rows leave no gap: the numbers run on, as under a filter.')
   })

   it('keeps Items at All items while a hide rule is the row rule, with no totals note and the item style rule listed', () => {
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(labels()).toContain('Row rules')
      expect(labels()).toContain('Items')
      expect(chosen('Items')).toBe('All items')
      expect(chosen('Row rules')).toBe('Hide when')
      expect(dataSection().querySelector('[data-totals-note]')).toBeNull()
      expect(dataSection().textContent).toContain('level')
      expect(dataSection().textContent).not.toContain('#level')
   })

   it('holds the filter and the hide rule together, the totals note showing for the filter', () => {
      show(buildTreeInvoiceDocument({ filterAndRule: true }))
      expect(chosen('Items')).toBe('Only items where')
      expect(chosen('Row rules')).toBe('Hide when')
      expect(dataSection().querySelector('[data-totals-note]')?.textContent).toBe(
         'Totals come from the data. A total still includes the rows this filter hides, so a printed total can exceed the rows printed under it.')
      expect(rangeOf().filter?.mode).toBe('showWhen')
      expect(rangeOf().rules?.visibility?.mode).toBe('hideWhen')
   })

   it('resets the filter without touching the rule, in one step, and the note goes with the filter', () => {
      show(buildTreeInvoiceDocument({ filterAndRule: true }))
      click(reset('Items'))
      expect(rangeOf().filter).toBeUndefined()
      expect(rangeOf().rules?.visibility?.mode).toBe('hideWhen')
      expect(commits).toHaveLength(1)
      expect(dataSection().querySelector('[data-totals-note]')).toBeNull()
      expect(chosen('Row rules')).toBe('Hide when')
   })

   it('resets the row rule without touching the filter, in one step', () => {
      show(buildTreeInvoiceDocument({ filterAndRule: true }))
      click(reset('Row rules'))
      expect(rangeOf().rules?.visibility).toBeUndefined()
      expect(rangeOf().filter?.mode).toBe('showWhen')
      expect(commits).toHaveLength(1)
      expect(dataSection().querySelector('[data-totals-note]')).not.toBeNull()
   })

   it('counts the filter in the Stop repeating toast, never silently', () => {
      show(buildTreeInvoiceDocument({ filterAndRule: true }))
      click(buttonNamed('Stop repeating'))
      expect(rangeOf().filter).toBeUndefined()
      expect(rangeOf().repeat).toBeUndefined()
      expect(state.toasts).toHaveLength(1)
      expect(state.toasts[0]).toContain('no longer repeats.')
      expect(state.toasts[0]).toContain('Its items filter was removed.')
   })

   it('says nothing of a filter in the Stop repeating toast when the range had none', () => {
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      click(buttonNamed('Stop repeating'))
      expect(state.toasts).toHaveLength(1)
      expect(state.toasts[0]).not.toContain('filter')
   })

   it('says Items and Row rules in French, accents kept', () => {
      show(buildTreeInvoiceDocument({ filterAndRule: true }), 'fr')
      expect(labels()).toContain('Éléments')
      expect(labels()).toContain('Règles de la ligne')
      expect(dataSection().querySelector('[data-totals-note]')?.textContent).toContain('Les totaux viennent des données.')
   })
})

describe('the header and the line under it for a table that nests', () => {
   function status(): string | null {
      return container.querySelector('[data-copy-status]')?.textContent ?? null
   }
   function summary(): string {
      return container.querySelector('[data-panel-header]')?.textContent ?? ''
   }

   it('says how many columns it has and how many rows print, read from the twin', () => {
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(summary()).toContain('4 columns, 14 rows print')
      show(buildTreeInvoiceDocument())
      expect(summary()).toContain('4 columns, 18 rows print')
   })

   it('says nothing under the header while no line is picked', () => {
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(status()).toBeNull()
   })

   it('says the edit applies to every row at every level, and which row was clicked, with its outline and level', () => {
      state.copy = [0, 1]
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(status()).toBe('Edits apply to all 14 rows, at every level. This row: Sewn text block, 1.2, level 2.')
      state.copy = [1, 1, 1]
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(status()).toBe('Edits apply to all 14 rows, at every level. This row: Stamping run, 2.2.1, level 3.')
   })

   it('says it in French with the accents', () => {
      state.copy = [0, 1]
      show(buildTreeInvoiceDocument({ sceneRules: true, language: 'fr' }), 'fr')
      expect(status()).toBe("Les modifications s'appliquent aux 14 lignes, à tous les niveaux. Cette ligne : Sewn text block, 1.2, niveau 2.")
      expect(summary()).toContain("4 colonnes, 14 lignes s'impriment")
   })

   it('says nothing for a line that no longer prints', () => {
      state.copy = [1, 1, 0]
      show(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(status()).toBeNull()
   })
})
