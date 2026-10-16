// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { RuleBuilderProvider } from '../contexts/RuleBuilderContext'
import { SampleWindowProvider } from '../contexts/SampleWindowContext'
import { useRuleBuilder, type RuleBuilder } from '../contexts/ruleBuilder'
import { ToastProvider, useToast } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'
import { translations } from '../lib/i18n'
import { stopNesting, tableAt, treeRangeOf } from '../lib/typst/model/bindingOperations'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from '../lib/typst/pressGate/invoiceTreeDocument'
import { tableShapeKey } from '../lib/typst/model/tableShape'
import { buildPressFixture } from '../lib/typst/model/fixtures'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { updateNodeById } from '../lib/typst/model/treeUpdate'
import { TypstColumnAlignField } from './TypstColumnAlignField'
import { RowGutter } from './TypstRowGutter'
import { RuleWindow } from './TypstRules/RuleWindow'
import { VisibilityPicker } from './TypstRules/VisibilityPicker'
import type { NodeMenuCommands } from '../lib/typst/nodeMenuEntries'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The row gutter of a table window over a stand-in App that records every commit as one undo step and can undo:
// its menu is the builder's row slice, the arrays sit in the Repeat submenu, every entry is one undo step landing
// where it says, a cell being typed in writes its text before the rows move, and what holds a row by its index (the
// Rule window, the field picker) lets go once a row comes or goes.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const t = translations.en
const TABLE = 'items-table'

let container: HTMLDivElement
let root: Root

interface Stage {
   current:  TypstDocument
   history:  TypstDocument[]
   commits:  string[]
   show:     (document: TypstDocument) => void
   builder:  RuleBuilder | null
   commands: NodeMenuCommands | null
   toasts:   string[]
}
const stage: Stage = { current: buildPressFixture(), history: [], commits: [], show: () => {}, builder: null, commands: null, toasts: [] }

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0) return []
   stage.history.push(stage.current)
   stage.commits.push(undoKind)
   stage.current = result.document
   show(result.document)
   return result.touched
}

/** The press fixture's table with no row repeating. */
function unbound(): TypstDocument {
   return updateNodeById(buildPressFixture(), TABLE, node => {
      if (node.kind !== 'block') return node
      const { rowBindings: _bindings, ...rest } = node
      return rest
   })
}

/** The table's body rows, each with its gutter, as the table window draws them. */
function GutterTable() {
   const { document } = useTypstEditing()
   const rows = tableAt(document, TABLE)?.richRows ?? []
   return createElement('table', null, createElement('tbody', null, rows.map((_row, index) =>
      createElement('tr', { key: index, 'data-row': index }, createElement('td', null, createElement(RowGutter, { row: index, tableId: TABLE }))))))
}

/** The Block panel's column alignment of the table, which follows the cell holding the caret. */
function ColumnAlign() {
   const { document } = useTypstEditing()
   const found = tableAt(document, TABLE)
   return found === null ? null : createElement('div', { 'data-column-align': '' }, createElement(TypstColumnAlignField, { table: found }))
}

function Probe() {
   const builder = useRuleBuilder()
   const commands = useTypstNodeCommands()
   const { toasts } = useToast()
   useEffect(() => { Object.assign(stage, { builder, commands, toasts: toasts.map(toast => toast.message) }) })
   return null
}

function Harness() {
   const [document, setDocument] = useState(stage.current)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      applyView: () => {},
      highlightDataFields: true,
      zoom: { kind: 'fitWidth' } as CanvasZoom,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   useEffect(() => { stage.show = setDocument }, [])
   const surfaces = createElement('div', null, createElement(GutterTable), createElement(RuleWindow), createElement(VisibilityPicker), createElement(ColumnAlign), createElement(Probe))
   return createElement(TypstEditingProvider, { value: editing, children: createElement(RuleBuilderProvider, { children:
      createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children: surfaces }) }) }) })
}

function render(document: TypstDocument): void {
   stage.current = document
   stage.history = []
   stage.commits = []
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
}

function table(): BlockNode {
   const found = tableAt(stage.current, TABLE)
   if (found === null) throw new Error('no table')
   return found
}

function texts(): string[][] {
   return (table().richRows ?? []).map(row => row.map(cell => cell.map(run => run.field ?? run.text).join('')))
}

function undo(): void {
   const previous = stage.history.pop()
   if (previous === undefined) throw new Error('nothing to undo')
   stage.current = previous
   act(() => stage.show(previous))
}

function openGutter(row: number): void {
   const button = container.querySelector<HTMLButtonElement>(`[data-row="${row}"] button[aria-label="${t.typstRepeatRowTitle}"]`)
   if (button === null) throw new Error(`no gutter on row ${row}`)
   act(() => button.click())
}

function menuLevel(level = 0): HTMLElement | null {
   return document.body.querySelector<HTMLElement>(`[data-context-menu][data-menu-level="${level}"]`)
}

function menuLines(level = 0): string[] {
   const box = menuLevel(level)
   if (box === null) return []
   return Array.from(box.children).map(child => {
      if (child.hasAttribute('data-menu-row')) return child.textContent ?? ''
      if (child.classList.contains('h-px')) return '---'
      return `# ${child.textContent}`
   })
}

function row(id: string): HTMLElement {
   const found = document.body.querySelector<HTMLElement>(`[data-menu-row-id="${id}"]`)
   if (found === null) throw new Error(`no ${id} row`)
   return found
}

function choose(id: string): void {
   act(() => row(id).click())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the row gutter', () => {
   it('opens the row slice, the arrays moved into the Repeat submenu', () => {
      render(unbound())
      openGutter(1)
      expect(menuLines()).toEqual([
         '# Row 2', t.insertRowAbove, t.insertRowBelow, t.deleteTableRow, '---', t.typstRepeatForEach, t.typstShowWhenMenu, t.typstHideWhenMenu, t.typstStyleRuleMenu,
      ])
      act(() => row('repeat').click())
      expect(menuLines(1)).toEqual(['items2 items', '---', 'New Array field...'])
   })

   it('inserts a row above and below and deletes this row, each one undo step landing where it says', () => {
      render(unbound())
      const before = texts()
      openGutter(1)
      choose('insertRowAbove')
      expect(texts()).toEqual([before[0], ['', '', ''], before[1]])
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      undo()
      expect(texts()).toEqual(before)

      openGutter(0)
      choose('insertRowBelow')
      expect(texts()).toEqual([before[0], ['', '', ''], before[1]])
      undo()

      openGutter(0)
      choose('deleteRow')
      expect(texts()).toEqual([before[1]])
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND])
   })

   it('keeps the repeated row repeating when a row lands above it, and grows nothing below it', () => {
      render(buildPressFixture())
      openGutter(0)
      choose('insertRowAbove')
      expect(table().rowBindings).toEqual([{ row: 1, repeat: 'items' }])
      openGutter(1)
      choose('insertRowBelow')
      expect(table().rowBindings).toEqual([{ row: 1, repeat: 'items' }])
      expect(texts()[1][1]).toBe('items[].description')
   })

   it('makes a row repeat from the submenu, checks it there, and stops it, one step each', () => {
      render(unbound())
      openGutter(1)
      act(() => row('repeat').click())
      choose('repeat:items')
      expect(table().rowBindings).toEqual([{ row: 1, repeat: 'items' }])
      openGutter(1)
      act(() => row('repeat').click())
      expect(row('repeat:items').getAttribute('aria-checked')).toBe('true')
      choose('stopRepeat')
      expect(table().rowBindings).toBeUndefined()
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND])
   })

   it('switches a repeating row to another array, removing the chips the old one fed in the same step and saying how many', () => {
      const press = buildPressFixture()
      const fields = [...(press.press?.fields ?? []), { key: 'papers', type: 'array' as const, itemType: 'object' as const, fields: [{ key: 'name', type: 'string' as const }] }]
      render({ ...press, press: press.press === undefined ? undefined : { ...press.press, fields } })
      openGutter(0)
      act(() => row('repeat').click())
      choose('repeat:papers')
      expect(table().rowBindings).toEqual([{ row: 0, repeat: 'papers' }])
      expect(texts()[0]).toEqual(['', '', ''])
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(stage.toasts).toEqual(['Row 1 now repeats for each item of papers. 3 item chips were removed.'])
      undo()
      expect(texts()[0]).toEqual(['items[].#', 'items[].description', 'items[].amount'])
      // An array dropped on the row runs the same command.
      act(() => stage.commands?.repeatTableRow(TABLE, 0, 'papers'))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND])
      expect(texts()[0]).toEqual(['', '', ''])
   })

   it('says nothing more when a row starts repeating and no chip goes', () => {
      render(unbound())
      openGutter(0)
      act(() => row('repeat').click())
      choose('repeat:items')
      expect(table().rowBindings).toEqual([{ row: 0, repeat: 'items' }])
      expect(texts()[0]).toEqual(['items[].#', 'items[].description', 'items[].amount'])
      expect(stage.toasts).toEqual([])
   })

   it('refuses Repeat on a row while another row repeats, the reason as its tooltip', () => {
      render(buildPressFixture())
      openGutter(1)
      expect(row('repeat').getAttribute('aria-disabled')).toBe('true')
      expect(row('repeat').getAttribute('title')).toBe(t.typstRepeatOnlyOne)
   })

   it('lets a cell being typed in write its text before the rows move', () => {
      render(unbound())
      const cell = document.createElement('div')
      cell.setAttribute('contenteditable', 'true')
      cell.tabIndex = 0
      container.appendChild(cell)
      const commitsAtBlur: number[] = []
      cell.addEventListener('blur', () => commitsAtBlur.push(stage.commits.length))
      cell.focus()
      expect(document.activeElement).toBe(cell)
      act(() => stage.commands?.insertRow(TABLE, 0))
      expect(commitsAtBlur).toEqual([0])
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
   })

   it('closes the Rule window and the field picker held on a row once a row comes or goes', () => {
      render(unbound())
      const subject = { kind: 'target', target: { kind: 'rows', nodeId: TABLE, row: 1 } } as const
      act(() => stage.builder?.openRule(subject, { kind: 'newStyle' }))
      act(() => stage.builder?.openVisibilityPicker({ subject, mode: 'showWhen', anchorRect: new DOMRect() }))
      expect(stage.builder?.request).not.toBeNull()
      expect(stage.builder?.visibilityPicker).not.toBeNull()
      expect(document.body.textContent).toContain(t.typstRuleWindowStyle)
      openGutter(0)
      choose('insertRowAbove')
      expect(stage.builder?.request).toBeNull()
      expect(stage.builder?.visibilityPicker).toBeNull()
      expect(document.body.textContent).not.toContain(t.typstRuleWindowStyle)
   })

   it('lets the column alignment go back to the first column once a row comes or goes', () => {
      render(unbound())
      const columnName = (): string => container.querySelector('[data-column-align]')?.textContent ?? ''
      act(() => stage.builder?.setFocusedCell({ tableId: TABLE, row: 1, column: 2, shape: tableShapeKey(stage.current, TABLE) }))
      expect(columnName()).toContain(t.typstTableColumnOf.replace('{name}', 'Montant'))
      openGutter(0)
      choose('insertRowBelow')
      expect(columnName()).toContain(t.typstTableColumnOf.replace('{name}', '#'))
   })
})

/** The tree invoice's table under this suite's table id, nesting or flat (the same table byte for byte). */
function treeTable(nested: boolean): TypstDocument {
   const document = nested ? buildTreeInvoiceDocument() : stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document
   return { ...document, flow: document.flow.map(node => (node.id === TREE_TABLE_ID ? { ...node, id: TABLE } : node)) }
}

describe('Nest items from at the row gutter', () => {
   it('lists the recursive field tagged "same as lines" and nests in one undo step, the toast saying what printed', () => {
      render(treeTable(false))
      openGutter(0)
      expect(menuLines()).toContain(t.typstTreeNestMenu)
      act(() => row('nest').click())
      expect(menuLines(1)[1]).toBe('sub_linessame as lines')
      choose('nest:lines[].sub_lines')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(treeRangeOf(table())?.nested).toBe('lines[].sub_lines')
      expect(stage.toasts).toEqual(['The rows now nest: 18 rows print, 3 levels deep.'])
      undo()
      expect(treeRangeOf(table())).toBeNull()
   })

   it('offers Stop nesting once nested, in one undo step, the toast counting the sub-items left in the data', () => {
      render(treeTable(true))
      openGutter(0)
      expect(menuLevel()?.querySelector('[data-menu-row-id="nest"]')).toBeNull()
      choose('stopNesting')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(treeRangeOf(table())).toBeNull()
      expect(stage.toasts).toEqual(['Nesting stopped: the first level prints, 14 sub-items stay in the data.'])
      undo()
      expect(treeRangeOf(table())?.nested).toBe('lines[].sub_lines')
   })

   it('says why nothing can nest, and runs nothing, when the array has no field of its own kind', () => {
      const document = treeTable(false)
      const press = document.press
      if (press === undefined) throw new Error('a Press')
      const fields = press.fields.map(field => field.key !== 'lines' ? field : {
         ...field,
         fields: (field.fields ?? []).map(child => child.key === 'sub_lines' ? { key: 'sub_lines', type: 'array' as const, itemType: 'object' as const, fields: [{ key: 'label', type: 'string' as const }] } : child),
      })
      render({ ...document, press: { ...press, fields } })
      openGutter(0)
      act(() => row('nest').click())
      expect(row('nest:lines[].sub_lines').getAttribute('aria-disabled')).toBe('true')
      expect(menuLevel(1)?.textContent).toContain('No field of lines holds items of its own kind.')
      act(() => row('nest:lines[].sub_lines').click())
      expect(stage.commits).toEqual([])
   })
})
