// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider, useLang } from '../contexts/LangContext'
import { RuleBuilderProvider } from '../contexts/RuleBuilderContext'
import { SampleWindowProvider } from '../contexts/SampleWindowContext'
import { ToastProvider, useToast } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { nodeOperationsOf } from '../hooks/useTypstNodeOperations'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { translations } from '../lib/i18n'
import { buildPressFixture } from '../lib/typst/model/fixtures'
import { findNode } from '../lib/typst/model/nodeIndex'
import { tableShapeKey } from '../lib/typst/model/tableShape'
import { stopRepeating } from '../lib/typst/model/repeatOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { BADGE_ID, buildEmptyCellDocument, buildExhibitorDocument, CARDS_ID, PAPERS_ID } from '../lib/typst/pressGate/exhibitorDocument'
import { buildTreeInvoiceDocument, SUMMARY_TABLE_ID, TREE_TABLE_ID } from '../lib/typst/pressGate/invoiceTreeDocument'
import { fieldPickerModel } from '../lib/typst/press/fieldPicker'
import { FieldPickerMenu } from '../molecules/FieldPickerMenu'
import { TypstBlockPanel } from './TypstBlockPanel'
import { TypstNodeMenu, type NodeMenuRequest } from './TypstNodeMenu'
import { TypstStructurePanel } from './TypstStructurePanel'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { OperationResult, RepeatNode, TypstDocument } from '../lib/typst/model/types'

// Repeating what exists and the Repeat's panel, over a stand-in App that records every commit as one undo step: the
// node menu's Repeat for each item of wraps a block, repeats a grid row in place, or asks This block / This row in a
// grid cell; the Repeat's and the repeated row's Block panel (the header, Columns, Layout, Data with its counts, the
// items filter, the item style rules, Stop repeating and its toast); Structure's tags; a move out of a template
// counting the item chips it drops; and the field picker's This item.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const t = translations.en
const ANCHOR = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect

let container: HTMLDivElement
let root: Root

interface Stage {
   current: TypstDocument
   commits: string[]
   editing: TypstEditing | null
   toasts:  string[]
   menu:    (request: NodeMenuRequest | null) => void
   moveOut: (nodeId: string) => void
}
const stage: Stage = { current: buildExhibitorDocument(), commits: [], editing: null, toasts: [], menu: () => {}, moveOut: () => {} }

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0 && result.document === stage.current) return []
   stage.commits.push(undoKind)
   stage.current = result.document
   show(result.document)
   return result.touched
}

function Probe() {
   const editing = useTypstEditing()
   const lang = useLang()
   const toast = useToast()
   const [request, setRequest] = useState<NodeMenuRequest | null>(null)
   useEffect(() => {
      Object.assign(stage, {
         editing,
         toasts:  toast.toasts.map(shown => shown.message),
         moveOut: (nodeId: string) => nodeOperationsOf(editing, lang, toast, nodeId)?.moveInto({ kind: 'flow' }, 0, null),
      })
   })
   useEffect(() => { stage.menu = setRequest }, [])
   return request === null ? null : createElement(TypstNodeMenu, { request, onClose: () => setRequest(null) })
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
   const surfaces = createElement('div', null,
      createElement('div', { 'data-test-block-panel': '' }, createElement(TypstBlockPanel)),
      createElement('div', { 'data-test-structure': '' }, createElement(TypstStructurePanel)),
      createElement(Probe))
   return createElement(TypstEditingProvider, { value: editing, children: createElement(RuleBuilderProvider, { children:
      createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children: surfaces }) }) }) })
}

function render(document: TypstDocument): void {
   stage.current = document
   stage.commits = []
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, children: createElement(Harness) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

function select(nodeId: string): void {
   act(() => editing().select(nodeId))
}

function find(selector: string, scope: ParentNode = document.body): HTMLElement {
   const element = scope.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

function text(selector: string): string {
   return find(selector).textContent ?? ''
}

function panel(): HTMLElement {
   return find('[data-test-block-panel]')
}

function section(id: string): HTMLElement {
   return find(`[data-panel-section="${id}"]`, panel())
}

function buttonIn(scope: HTMLElement, label: string): HTMLButtonElement {
   const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent === label || button.title === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

function click(element: HTMLElement): void {
   act(() => element.click())
}

function openMenu(nodeId: string): void {
   act(() => stage.menu({ nodeId, surface: 'structure', sub: {}, point: { x: 10, y: 10 }, anchorRect: ANCHOR }))
}

function menuLevel(level: number): HTMLElement {
   return find(`[data-context-menu][data-menu-level="${level}"]`)
}

/** Chooses the row of `id` in the menu at `level`: an item acts, a submenu opens one level deeper. */
function choose(level: number, id: string): void {
   click(find(`[data-menu-row-id="${CSS.escape(id)}"]`, menuLevel(level)))
}

function structureRow(nodeId: string): HTMLElement {
   return find(`[data-structure-row="${nodeId}"]`)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   localStorage.clear()
   stage.editing = null
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// #########
// # TESTS #
// #########

describe('Repeat for each item of, from the node menu', () => {
   it('wraps a block in a Repeat in one step, selects it, and Stop repeating gives the document back in one step', () => {
      const before = buildExhibitorDocument()
      render(before)
      openMenu('exhibitors-heading')
      choose(0, 'repeat')
      expect(find('[data-menu-row]', menuLevel(1)).parentElement?.textContent).toContain(t.typstWrapBlockHeader)
      choose(1, 'repeat:exhibitors')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const location = findNode(stage.current, 'exhibitors-heading')
      const repeat = location === null ? undefined : findNode(stage.current, location.ancestors[0])?.node
      expect(repeat).toMatchObject({ kind: 'repeat', array: 'exhibitors', body: [{ id: 'exhibitors-heading' }] })
      expect(editing().selectedId).toBe(repeat?.id)
      expect(text('[data-panel-name]')).toBe('For each:exhibitors')
      expect(text('[data-repeat-count]')).toBe('6 items in this sample.')

      click(buttonIn(section('data'), t.typstRepeatStop))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND])
      expect(stage.current).toEqual(before)
      expect(editing().selectedId).toBe('exhibitors-heading')
      expect(stage.toasts).toEqual([t.typstRepeatStoppedBlocksClean])
   })

   it('removes the item chips of a stopped Repeat in that same step and counts them in the toast', () => {
      const before = buildExhibitorDocument()
      const pruned = stopRepeating(before, CARDS_ID).pruned ?? 0
      expect(pruned).toBeGreaterThan(0)
      render(before)
      openMenu(CARDS_ID)
      choose(0, 'stopRepeat')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(findNode(stage.current, CARDS_ID)).toBeNull()
      expect(stage.toasts).toEqual([t.typstRepeatStoppedBlocks.replace('{count}', String(pruned))])
   })

   it('repeats a grid row from a block in its cell (This row), its columns shared', () => {
      render(buildEmptyCellDocument())
      openMenu('legend-weights-text')
      choose(0, 'repeat')
      expect(menuLevel(1).textContent).toContain(t.typstWrapCellHint)
      choose(1, 'repeatRow')
      expect(menuLevel(2).textContent).toContain(t.typstWrapRowHeader)
      choose(2, 'repeat:papers')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(findNode(stage.current, 'papers-legend')?.node).toMatchObject({ kind: 'grid', repeat: { array: 'papers' } })
   })

   it('wraps a block inside its grid cell (This block), the row left as it was', () => {
      render(buildEmptyCellDocument())
      openMenu('legend-number-text')
      choose(0, 'repeat')
      choose(1, 'repeatBlock')
      choose(2, 'repeat:papers')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const cell = findNode(stage.current, 'legend-number-text')
      expect(findNode(stage.current, cell?.ancestors.at(-1) ?? '')?.node).toMatchObject({ kind: 'repeat', array: 'papers' })
      expect(findNode(stage.current, 'papers-legend')?.node).not.toHaveProperty('repeat')
   })

   it('makes a new Array field and repeats over it in the same step', () => {
      render(buildExhibitorDocument())
      openMenu('intro')
      choose(0, 'repeat')
      choose(1, 'newArray')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const repeat = findNode(stage.current, findNode(stage.current, 'intro')?.ancestors[0] ?? '')?.node
      expect(repeat).toMatchObject({ kind: 'repeat', array: 'items' })
      expect(stage.current.press?.fields.find(field => field.key === 'items')).toMatchObject({ type: 'array', fields: [{ key: 'name', type: 'string' }] })
   })

   it('repeats a table body row over a new Array field in one step', () => {
      const press = buildPressFixture()
      const unbound: TypstDocument = { ...press, flow: press.flow.map(node => (node.id === 'items-table' && node.kind === 'block' ? { ...node, rowBindings: [] } : node)) }
      render(unbound)
      const shape = tableShapeKey(unbound, 'items-table') ?? ''
      act(() => stage.menu({ nodeId: 'items-table', surface: 'canvas', sub: { cell: { row: 1, column: 0, shape } }, point: { x: 10, y: 10 }, anchorRect: ANCHOR }))
      choose(0, 'repeat')
      choose(1, 'newArray')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(findNode(stage.current, 'items-table')?.node).toMatchObject({ rowBindings: [{ row: 1, repeat: 'items_2' }] })
      expect(stage.current.press?.fields.find(field => field.key === 'items_2')).toMatchObject({ type: 'array' })
   })

   it('sets Copies per line from the Repeat\'s menu, one step, the menu staying open', () => {
      render(buildExhibitorDocument())
      openMenu(CARDS_ID)
      click(buttonIn(menuLevel(0), '3'))
      expect(stage.commits).toEqual([typstPropertyUndoKind(CARDS_ID, 'columns')])
      expect((findNode(stage.current, CARDS_ID)?.node as RepeatNode).columns).toBe(3)
      expect(menuLevel(0)).toBeDefined()
   })
})

describe('the Repeat\'s Block panel', () => {
   it('names it by its array and says how its copies sit, with Columns, Layout and its Data', () => {
      render(buildExhibitorDocument())
      select(CARDS_ID)
      expect(text('[data-panel-kind]')).toBe('Repeat')
      expect(text('[data-panel-name]')).toBe('For each:exhibitors')
      expect(text('[data-panel-summary]')).toBe('6 copies in this sample, 2 per line')
      expect(section('columns').textContent).toContain(t.typstCopiesPerLine)
      expect(section('columns').textContent).toContain(t.typstCopiesPerLineHint)
      expect(section('columns').textContent).toContain(t.typstCopiesGap)
      expect(section('layout').textContent).toContain(t.typstCanvasSpaceAbove)
      const data = section('data')
      expect(text('[data-repeat-count]')).toBe('6 items in this sample.')
      expect(data.textContent).toContain(t.typstRepeatDragHint)
      expect(data.textContent).toContain(t.typstItemsHint)
      expect(data.textContent).toContain(t.typstItemStyles)
      expect(data.textContent).toContain(t.typstGroupVisibilityHint)
      expect(data.textContent).toContain(t.typstStopRepeatingHint)
      expect(data.querySelectorAll('.rule-card')).toHaveLength(1)
      expect(data.textContent).toContain(t.typstRulesInside)
   })

   it('changes the copies per line and the page summary follows, one step a click', () => {
      render(buildExhibitorDocument())
      select(CARDS_ID)
      click(buttonIn(section('columns'), '1'))
      expect(stage.commits).toEqual([typstPropertyUndoKind(CARDS_ID, 'columns')])
      expect((findNode(stage.current, CARDS_ID)?.node as RepeatNode).columns).toBeUndefined()
      expect(text('[data-panel-summary]')).toBe('6 copies in this sample, one under the other')
      click(buttonIn(section('columns'), '3'))
      expect(stage.commits).toHaveLength(2)
      expect(text('[data-panel-summary]')).toBe('6 copies in this sample, 3 per line')
   })

   it('counts the items its filter lets print, numbered after the filter', () => {
      render(buildExhibitorDocument({ filtered: true }))
      select(CARDS_ID)
      expect(text('[data-repeat-count]')).toBe('3 of 6 items print in this sample.')
      expect(text('[data-panel-summary]')).toBe('3 copies in this sample, 2 per line')
      expect(section('data').querySelectorAll('.rule-card')).toHaveLength(2)
   })

   it('gives a repeated grid row its columns and the row\'s sentence, the header hint and Stop repeating', () => {
      render(buildExhibitorDocument())
      select(PAPERS_ID)
      expect(text('[data-panel-kind]')).toBe('Grid row')
      expect(text('[data-panel-name]')).toBe('For each:papers')
      expect(text('[data-panel-summary]')).toBe('4 cells, 8 items')
      expect(text('[data-repeat-count]')).toBe(t.typstRepeatCountRow.replace('{array}', 'papers').replace('{count}', '8'))
      expect(section('data').textContent).toContain(t.typstRowHeaderHint)
      expect(section('data').textContent).toContain(t.typstStopRepeatingRow)
      click(buttonIn(section('data'), t.typstRepeatStop))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(findNode(stage.current, PAPERS_ID)?.node).not.toHaveProperty('repeat')
      expect(editing().selectedId).toBe(PAPERS_ID)
   })

   it('sets the space between a repeated grid row\'s rows and keeps each row on one page by default, one step each', () => {
      render(buildExhibitorDocument())
      select(PAPERS_ID)
      const columns = section('columns')
      const rowGap = find(`input[aria-label="${t.typstGridRowGap}"]`, columns) as HTMLInputElement
      expect(rowGap.value).toBe('2')
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      act(() => { rowGap.dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
      act(() => {
         setter?.call(rowGap, '5')
         rowGap.dispatchEvent(new Event('input', { bubbles: true }))
      })
      act(() => { rowGap.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(stage.commits).toEqual([typstPropertyUndoKind(PAPERS_ID, 'rowGap')])
      expect(findNode(stage.current, PAPERS_ID)?.node).toMatchObject({ rowGap: { unit: 'mm', value: 5 } })

      const keep = find('[role="checkbox"]', section('columns'))
      expect([keep.textContent, keep.getAttribute('aria-checked')]).toEqual([t.typstGridKeepRows, 'true'])
      expect(section('columns').textContent).toContain(t.typstGridKeepRowsHint)
      click(keep)
      expect(stage.commits).toEqual([typstPropertyUndoKind(PAPERS_ID, 'rowGap'), typstPropertyUndoKind(PAPERS_ID, 'splitRows')])
      expect(findNode(stage.current, PAPERS_ID)?.node).toMatchObject({ splitRows: true })
      expect(find('[role="checkbox"]', section('columns')).getAttribute('aria-checked')).toBe('false')
      click(find('[role="checkbox"]', section('columns')))
      expect(findNode(stage.current, PAPERS_ID)?.node).toMatchObject({ splitRows: undefined })

      select(CARDS_ID)
      expect(section('columns').textContent).not.toContain(t.typstGridRowGap)
      expect(section('columns').querySelector('[role="checkbox"]')).toBeNull()
   })

   it('says in how many copies a node of the template is hidden, in its Data', () => {
      render(buildExhibitorDocument())
      select('card-offer')
      expect(section('data').textContent).toContain('Hidden in 4 of 6 items')
   })
})

describe('Structure', () => {
   it('names a Repeat by its array with its count, and tags what the items hide and the rows a grid prints', () => {
      render(buildExhibitorDocument({ filtered: true }))
      expect(structureRow(CARDS_ID).textContent).toContain('For each: exhibitors')
      expect(text(`[data-structure-row="${CARDS_ID}"] [data-structure-tag]`)).toBe('3/6')
      expect(text(`[data-structure-row="card-offer"] [data-structure-tag]`)).toMatch(/^Hidden in \d of 3 items$/)
      expect(text(`[data-structure-row="${PAPERS_ID}"] [data-structure-tag]`)).toBe('Repeats 8')
   })

   it('says Nested with the rows the twin prints for a table printing a tree', () => {
      render(buildTreeInvoiceDocument({ sceneRules: true }))
      expect(text(`[data-structure-row="${TREE_TABLE_ID}"] [data-structure-tag]`)).toBe('Nested 14')
   })

   it('keeps Repeats for a table that repeats without nesting', () => {
      render(buildTreeInvoiceDocument({ builtInRules: true }))
      expect(text(`[data-structure-row="${SUMMARY_TABLE_ID}"] [data-structure-tag]`)).toMatch(/^Repeats/)
   })
})

describe('a move out of a Repeat', () => {
   it('drops the item chips the block can no longer read in the same step and counts them', () => {
      render(buildExhibitorDocument())
      act(() => stage.moveOut('card-name'))
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(stage.current.flow[0].id).toBe('card-name')
      expect(stage.toasts).toEqual([t.typstMovePruned.replace('{count}', '2')])
   })
})

describe('the field picker in a template', () => {
   it('marks the Content field of a template block with its array and This item', () => {
      render(buildExhibitorDocument({ badge: true }))
      // A paragraph of the template is typed on the page, in any copy: its Content field goes.
      select('card-description')
      expect(panel().querySelector('.typst-content-field')).toBeNull()
      select('card-badge-text')
      const host = find('.typst-content-field', panel())
      expect(host.getAttribute('data-field-scope')).toBe('exhibitors')
      expect(host.getAttribute('data-field-scope-kind')).toBe('item')
      select('paper-weights-text')
      expect(find('.typst-content-field', panel()).getAttribute('data-field-scope-kind')).toBe('grid')
   })

   it('lists This item first, with the item number, the item\'s fields by their own key', () => {
      const fields = buildExhibitorDocument().press?.fields ?? []
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(FieldPickerMenu, {
         model:       fieldPickerModel(fields, '', 'exhibitors', true, 'item'),
         query:       '',
         activeIndex: 0,
         anchorRect:  ANCHOR,
         valueOf:     () => '',
         itemCount:   () => 6,
         onChoose:    () => {},
         onChooseNew: () => {},
      }) })))
      const listbox = find('[role="listbox"]')
      expect(listbox.textContent?.startsWith(`${t.typstPickerThisItem}name`)).toBe(true)
      expect(listbox.textContent).toContain(t.typstItemNumber)
      expect(listbox.textContent).not.toContain(t.typstFieldRowNumber)
   })
})

describe('a placed item in a template', () => {
   it('is placed from a block of the template, joining it', () => {
      render(buildExhibitorDocument())
      openMenu('card-stand')
      choose(0, 'placeItem')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const repeat = findNode(stage.current, CARDS_ID)?.node
      const placed = repeat?.kind === 'repeat' ? repeat.body.find(node => node.kind === 'placed') : undefined
      expect(placed).toBeDefined()
      expect(repeat?.kind === 'repeat' ? repeat.body.map(node => node.kind) : []).toEqual(['block', 'placed', 'block', 'block', 'block'])
   })

   it('says in its panel that it moves in every copy', () => {
      render(buildExhibitorDocument({ badge: true }))
      select(BADGE_ID)
      expect(text('[data-template-item-note]')).toBe('Inside the template of exhibitors: it moves in every copy.')
      select('card-stand')
      expect(document.querySelector('[data-template-item-note]')).toBeNull()
   })
})
