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
import { PRESET_RULES } from '../../lib/typst/model/treeNumbering'
import { TYPST_STRUCTURE_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { buildTreeInvoiceDocument, LARGE_ORDERS_TABLE_ID, TREE_TABLE_ID, treeInvoiceEnvelope } from '../../lib/typst/pressGate/invoiceTreeDocument'
import type { Lang } from '../../lib/i18n'
import type { CopyTrail } from '../../lib/typst/copyRegions'
import type { DataField, NumberingRules, OperationResult, TableRowBinding, TypstDocument } from '../../lib/typst/model/types'

// The Block panel's Data section for a repeating table: Nested items (the Nest items from... button listing the
// recursive fields, or the chip with its Stop cross and the sample's counts), and for a tree Indent per level,
// Numbering (1.2.3, 1.a.i or rules per level), Page breaks, Items with the note that totals come from the data. Each
// control is one commit that changes the emitted source; Nest and Stop nesting are one structural step each with their toast.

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
      expect(labels().slice(0, 10)).toEqual(['Repeats', 'Row text color', 'Nested items', 'Indent per level', 'Numbering', 'Page breaks', 'Items', 'Item style rules', 'Row rules', 'Visibility'])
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
      expect(labels().slice(0, 7)).toEqual(['Répétition', 'Couleur du texte de la ligne', 'Éléments imbriqués', 'Retrait par niveau', 'Numérotation', 'Sauts de page', 'Éléments'])
      expect(dataSection().querySelector('[data-nested-summary]')?.textContent).toBe('3 niveaux dans cet exemple. 18 éléments dans les données, 18 s\'impriment.')
   })
})

describe('a table that repeats and does not nest yet', () => {
   it('offers Nest items from..., listing the recursive field, and nests in one structural step with its toast', () => {
      show(stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document)
      expect(labels().slice(0, 4)).toEqual(['Repeats', 'Row text color', 'Nested items', 'Items'])
      expect(dataSection().textContent).toContain('Array fields whose items are the same as an item of lines.')
      click(buttonNamed('Nest items from...'))
      expect(menuItem('sub_lines').textContent).toContain('same as lines')
      click(menuItem('sub_lines'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(rangeOf().nested).toBe('lines[].sub_lines')
      expect(state.toasts).toEqual(['The rows now nest: 18 rows print, 3 levels deep.'])
      expect(state.actions).toEqual(['Undo'])
      expect(labels().slice(0, 6)).toEqual(['Repeats', 'Row text color', 'Nested items', 'Indent per level', 'Numbering', 'Page breaks'])
      act(() => state.pressUndo())
      expect(rangeOf().nested).toBeUndefined()
      expect(buttonNamed('Nest items from...')).toBeDefined()
   })

   it('shows the range Items, Item style rules and Row rules, worded for a flat table, with no tree layout and no totals note', () => {
      const flat = stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document
      show(flat)
      expect(labels().slice(0, 6)).toEqual(['Repeats', 'Row text color', 'Nested items', 'Items', 'Item style rules', 'Row rules'])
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

describe('the numbering rules of a tree table', () => {
   const OUTLINE_FORM: NumberingRules = { levels: [{ style: 'upperRoman', after: '.' }, { style: 'upperAlpha', after: ')' }, { style: 'decimal', after: '.' }] }

   function numberingGroup(): HTMLElement {
      const group = dataSection().querySelector<HTMLElement>('[role="radiogroup"][aria-label="Numbering"], [role="radiogroup"][aria-label="Numérotation"]')
      if (group === null) throw new Error('no Numbering toggle')
      return group
   }

   function segments(): string[] {
      return Array.from(numberingGroup().querySelectorAll('[role="radio"]')).map(option => option.textContent ?? '')
   }

   function selectedSegment(): string | null {
      return numberingGroup().querySelector('[role="radio"][aria-checked="true"]')?.textContent ?? null
   }

   function previewTexts(): string[] {
      return Array.from(dataSection().querySelectorAll('[data-preview-line]')).map(line => line.textContent ?? '')
   }

   function card(level: number): HTMLElement {
      const found = dataSection().querySelector<HTMLElement>(`[data-level-card="${level}"]`)
      if (found === null) throw new Error(`no level ${level} card`)
      return found
   }

   function cardCount(): number {
      return dataSection().querySelectorAll('[data-level-card]').length
   }

   function deeperCard(): HTMLElement {
      const found = dataSection().querySelector<HTMLElement>('[data-deeper]')
      if (found === null) throw new Error('no deeper card')
      return found
   }

   function pickStyle(level: number, title: string): void {
      click(Array.from(card(level).querySelectorAll<HTMLElement>('[role="radio"]')).find(radio => radio.title === title))
   }

   function field(within: ParentNode, label: string): HTMLInputElement {
      const input = within.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
      if (input === null) throw new Error(`no ${label} field`)
      return input
   }

   function typeInto(input: HTMLInputElement, value: string): void {
      act(() => {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
   }

   function parentsBox(level: number): HTMLElement {
      const box = card(level).querySelector<HTMLElement>('[role="checkbox"]')
      if (box === null) throw new Error(`no With parents box on level ${level}`)
      return box
   }

   function joinField(): HTMLInputElement {
      const join = dataSection().querySelector<HTMLElement>('[data-join]')
      if (join === null) throw new Error('no Join levels with field')
      return field(join, 'Separator between levels')
   }

   function customRules(): NumberingRules {
      const numbering = rangeOf().numbering
      if (typeof numbering !== 'object') throw new Error('custom rules')
      return numbering
   }

   function openCustom(): void {
      show(buildTreeInvoiceDocument())
      click(buttonNamed('Custom'))
   }

   it('offers 1.2.3, 1.a.i and Custom with a preview of every level on any of them', () => {
      show(buildTreeInvoiceDocument())
      expect(segments()).toEqual(['1.2.3', '1.a.i', 'Custom'])
      expect(selectedSegment()).toBe('1.2.3')
      expect(previewTexts()).toEqual(['Level 11, 2, ...', 'Level 21.1, 1.2, ...', 'Level 31.1.1, 1.1.2, ...', 'Level 4+1.1.1.1, 1.1.1.2, ...'])
      expect(dataSection().textContent).toContain('The outline number joins the levels.')
      expect(dataSection().querySelector('[data-numbering-editor]')).toBeNull()
      click(buttonNamed('1.a.i'))
      expect(selectedSegment()).toBe('1.a.i')
      expect(previewTexts()[1]).toBe('Level 21.a, 1.b, ...')
      expect(dataSection().querySelector('[data-numbering-editor]')).toBeNull()
   })

   it('opens the preset\'s own rules on Custom and prints the same', () => {
      show(buildTreeInvoiceDocument())
      const before = previewTexts()
      click(buttonNamed('Custom'))
      expect(selectedSegment()).toBe('Custom')
      expect(rangeOf().numbering).toEqual(PRESET_RULES.numbers)
      expect(previewTexts()).toEqual(before)
      expect(cardCount()).toBe(3)
      expect(deeperCard().textContent).toContain('Level 4 and deeper')
      expect(dataSection().textContent).toContain('Each level prints as set below.')
      expect(dataSection().textContent).not.toContain('The outline number joins the levels.')
      expect(commits).toHaveLength(1)
   })

   it('brings the last custom rules back on Custom after a preset, and says so in the tooltip', () => {
      openCustom()
      pickStyle(1, 'I, II, III')
      pickStyle(2, 'A, B, C')
      const edited = customRules()
      expect(edited.levels.map(level => level.style)).toEqual(['upperRoman', 'upperAlpha', 'decimal'])
      click(buttonNamed('1.2.3'))
      expect(rangeOf().numbering).toBeUndefined()
      expect(buttonNamed('Custom')?.title).toBe('Back to your custom rules')
      click(buttonNamed('Custom'))
      expect(rangeOf().numbering).toEqual(edited)
      click(buttonNamed('1.a.i'))
      click(buttonNamed('Custom'))
      expect(rangeOf().numbering).toEqual(edited)
   })

   it('forgets the earlier custom rules once the field is mounted afresh', () => {
      openCustom()
      pickStyle(1, 'I, II, III')
      click(buttonNamed('1.2.3'))
      show(state.current)
      expect(buttonNamed('Custom')?.title).toBe('Custom')
      click(buttonNamed('1.a.i'))
      click(buttonNamed('Custom'))
      expect(rangeOf().numbering).toEqual(PRESET_RULES.letters)
   })

   it('copies the level above on Add a level and rings the new card until the next edit', () => {
      openCustom()
      pickStyle(3, 'a, b, c')
      expect(cardCount()).toBe(3)
      click(dataSection().querySelector('[data-add-level]'))
      expect(cardCount()).toBe(4)
      const rules = customRules()
      expect(rules.levels[3]).toEqual(rules.levels[2])
      expect(card(4).classList.contains('is-added')).toBe(true)
      expect(card(3).classList.contains('is-added')).toBe(false)
      expect(deeperCard().textContent).toContain('Level 5 and deeper')
      expect(deeperCard().textContent).toContain('Same as level 4')
      expect(previewTexts()).toHaveLength(5)
      pickStyle(4, 'I, II, III')
      expect(card(4).classList.contains('is-added')).toBe(false)
   })

   it('removes a level with an Undo in the toast, the levels below moving up, and offers no cross on level 1', () => {
      openCustom()
      click(dataSection().querySelector('[data-add-level]'))
      pickStyle(3, 'a, b, c')
      expect(card(1).querySelector('[data-remove-level]')).toBeNull()
      const before = customRules()
      click(card(3).querySelector('[data-remove-level]'))
      expect(cardCount()).toBe(3)
      expect(customRules().levels).toEqual([before.levels[0], before.levels[1], before.levels[3]])
      expect(state.toasts).toEqual(['Level 3 removed. The levels below moved up.'])
      expect(state.actions).toEqual(['Undo'])
      act(() => state.pressUndo())
      expect(cardCount()).toBe(4)
      expect(customRules()).toEqual(before)
      expect(state.toasts).toEqual([])
   })

   it('dims a level set to None, disables its fields and says its rows still count', () => {
      openCustom()
      pickStyle(3, 'No number at this level')
      expect(card(3).querySelector('[data-level-result]')?.textContent).toBe('no number')
      expect(field(card(3), 'Text before the number').disabled).toBe(true)
      expect(field(card(3), 'Text after the number').disabled).toBe(true)
      expect(parentsBox(3).getAttribute('aria-disabled')).toBe('true')
      expect(card(3).querySelector('[data-level-note]')?.textContent).toBe('This level prints no number. Its rows still count.')
      expect(previewTexts()[2]).toBe('Level 3no number')
      expect(previewTexts()[3]).toBe('Level 4+no number')
      expect(field(card(2), 'Text before the number').disabled).toBe(false)
   })

   it('disables With parents, unchecked and with the reason, while every level above prints no number', () => {
      openCustom()
      expect(parentsBox(2).getAttribute('aria-checked')).toBe('true')
      pickStyle(1, 'No number at this level')
      expect(parentsBox(2).getAttribute('aria-disabled')).toBe('true')
      expect(parentsBox(2).getAttribute('aria-checked')).toBe('false')
      expect(card(2).querySelector('[data-level-note]')?.textContent).toBe('Level 1 prints no number, so With parents has nothing to add.')
      expect(parentsBox(3).getAttribute('aria-disabled')).toBeNull()
      expect(customRules().levels[1].parents).toBe(true)
      pickStyle(2, 'No number at this level')
      expect(card(3).querySelector('[data-level-note]')?.textContent).toBe('Levels 1 and 2 print no number, so With parents has nothing to add.')
      expect(card(1).querySelector('[role="checkbox"]')).toBeNull()
   })

   it('keeps Join levels with live only while some level prints its parents\' numbers', () => {
      openCustom()
      expect(joinField().disabled).toBe(false)
      expect(dataSection().querySelector('[data-join]')?.textContent).toContain('Printed between a level\'s number and its parents\' numbers.')
      click(parentsBox(2))
      click(parentsBox(3))
      expect(joinField().disabled).toBe(true)
      expect(dataSection().querySelector('[data-join]')?.textContent).toContain('No level prints its parents\' numbers.')
      expect(dataSection().querySelector('[data-join-limit]')?.textContent).toBe('Parents print as bare counters in their own style, so a form such as 3(a)(ii) is not possible.')
      click(parentsBox(3))
      expect(joinField().disabled).toBe(false)
      typeInto(joinField(), '-')
      expect(customRules().join).toBe('-')
      expect(previewTexts()[2]).toBe('Level 31-1-1, 1-1-2, ...')
      typeInto(joinField(), '')
      expect(customRules().join).toBe('')
   })

   it('marks the spaces typed at the edge of Before and After with dots, and records typing under its own undo key', () => {
      openCustom()
      typeInto(field(card(1), 'Text before the number'), 'Art. ')
      expect(customRules().levels[0].before).toBe('Art. ')
      expect(card(1).querySelector('[data-space-dots]')?.textContent).toBe('Art.\u00B7')
      expect(card(1).querySelector('[data-level-result]')?.textContent).toBe('Art. 1')
      typeInto(field(card(1), 'Text after the number'), '  ')
      expect(Array.from(card(1).querySelectorAll('[data-space-dots]')).map(dots => dots.textContent)).toEqual(['Art.\u00B7', '\u00B7\u00B7'])
      expect(card(2).querySelector('[data-space-dots]')).toBeNull()
      expect(commits).toEqual([
         `typst-prop:${TREE_TABLE_ID}:treeNumbering`, `typst-prop:${TREE_TABLE_ID}:treeNumberingText`, `typst-prop:${TREE_TABLE_ID}:treeNumberingText`,
      ])
   })

   it('stores the deeper choice, and the reset puts the table back on 1.2.3', () => {
      openCustom()
      click(buttonNamed('No number', deeperCard()))
      expect(customRules().deeper).toBe('none')
      expect(deeperCard().querySelector('[data-level-result]')?.textContent).toBe('no number')
      expect(previewTexts()[3]).toBe('Level 4+no number')
      click(buttonNamed('Same as level 3', deeperCard()))
      expect(customRules().deeper).toBeUndefined()
      click(dataSection().querySelector('[data-field-reset][aria-label^="Numbering"]'))
      expect(rangeOf().numbering).toBeUndefined()
      expect(selectedSegment()).toBe('1.2.3')
      expect(dataSection().querySelector('[data-numbering-editor]')).toBeNull()
   })

   it('builds I. / A) / 1. from the controls, stored without defaults, and changes the emitted source', () => {
      show(buildTreeInvoiceDocument())
      const before = mainOf()
      click(buttonNamed('Custom'))
      pickStyle(1, 'I, II, III')
      pickStyle(2, 'A, B, C')
      click(parentsBox(2))
      click(parentsBox(3))
      typeInto(field(card(1), 'Text after the number'), '.')
      typeInto(field(card(2), 'Text after the number'), ')')
      typeInto(field(card(3), 'Text after the number'), '.')
      expect(customRules()).toEqual(OUTLINE_FORM)
      expect(previewTexts()).toEqual(['Level 1I., II., ...', 'Level 2A), B), ...', 'Level 31., 2., ...', 'Level 4+1., 2., ...'])
      expect(mainOf()).not.toBe(before)
   })

   it('says it in French, accents kept', () => {
      show(buildTreeInvoiceDocument(), 'fr')
      expect(segments()).toEqual(['1.2.3', '1.a.i', 'Personnalisée'])
      expect(previewTexts()[0]).toBe('Niveau 11, 2, ...')
      expect(dataSection().textContent).toContain('Aperçu')
      click(buttonNamed('Personnalisée'))
      expect(dataSection().textContent).toContain('Ajouter un niveau')
      expect(deeperCard().textContent).toContain('Niveau 4 et au-delà')
      expect(deeperCard().textContent).toContain('Comme le niveau 3')
      expect(card(2).textContent).toContain('Avec les parents')
      expect(card(2).textContent).toContain('Avant')
      expect(card(2).textContent).toContain('Après')
      expect(card(1).querySelector('[role="radio"]:last-child')?.textContent).toBe('Aucun')
      expect(dataSection().querySelector('[data-join]')?.textContent).toContain('Relier les niveaux par')
      pickStyle(1, 'Pas de numéro à ce niveau')
      expect(card(2).querySelector('[data-level-note]')?.textContent).toBe('Le niveau 1 n\'imprime pas de numéro : Avec les parents n\'a rien à ajouter.')
      click(card(2).querySelector('[data-remove-level]'))
      expect(state.toasts).toEqual(['Niveau 2 retiré. Les niveaux suivants ont remonté.'])
      expect(state.actions).toEqual(['Annuler'])
   })
})
