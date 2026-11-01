import { describe, expect, it } from 'vitest'

import { gutterMenuEntries, nodeMenuEntries, type NodeMenuCommands, type NodeMenuInput } from './nodeMenuEntries'
import { subTargetsAt, type DrawnBoxes } from './menuHitTest'
import { treePrintedLines } from './press/repeatChrome'
import { stopNesting } from './model/bindingOperations'
import { tableShapeKey } from './model/tableShape'
import { buildPressFixture } from './model/fixtures'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from './pressGate/invoiceTreeDocument'
import { translations, type T } from '../i18n'
import type { AtomBox } from './atomBoxes'
import type { ClickRegion } from './compilePreview'
import type { RuleActions } from '../../hooks/useRuleActions'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { DataField, TypstDocument } from './model/types'

// "Nest items from" at the three doors that list it (the page's right-click, the row gutter; the Block panel's button
// is in TypstBlockPanel.tree.dom.test.ts): which fields it lists, the reason it gives when it has none, Stop nesting
// as its opposite, and the command each entry runs.

const t: T = translations.en
const french: T = translations.fr
const ANCHOR = { x: 10, y: 20, width: 30, height: 40 } as DOMRect

interface Call { name: string; args: unknown[] }

function recorder(): { commands: NodeMenuCommands; calls: Call[] } {
   const calls: Call[] = []
   const commands = new Proxy({}, {
      get: (_target, name) => (...args: unknown[]) => { calls.push({ name: String(name), args }) },
   }) as NodeMenuCommands
   return { commands, calls }
}

const rules = { visibilityModeOf: () => null, startVisibility: () => {}, startStyleRule: () => {} } as unknown as RuleActions

function submenu(entries: readonly ContextMenuEntry[], id: string): ContextMenuEntry[] | null {
   const found = entries.find(entry => 'type' in entry && entry.type === 'submenu' && entry.id === id)
   return found === undefined || !('type' in found) || found.type !== 'submenu' ? null : found.entries
}

function entryNamed(entries: readonly ContextMenuEntry[], id: string): ContextMenuEntry | undefined {
   return entries.find(entry => ('id' in entry && entry.id === id))
}

function lines(entries: readonly ContextMenuEntry[]): string[] {
   return entries.map(entry => {
      if (!('type' in entry)) return `${entry.label}${entry.disabled === true ? ' (d)' : ''}${entry.hint === undefined ? '' : ` [${entry.hint}]`}`
      switch (entry.type) {
         case 'submenu':   return `${entry.label} >`
         case 'separator': return '---'
         case 'header':    return `# ${entry.label}`
         case 'note':      return `note ${entry.label}`
         default:          return entry.type
      }
   })
}

/** The tree invoice with its rows repeating over `lines`, nesting or not. */
function invoice(nested: boolean): TypstDocument {
   const document = buildTreeInvoiceDocument()
   return nested ? document : stopNesting(document, TREE_TABLE_ID).document
}

/** The same invoice where `sub_lines` is an array of objects of its own, so nothing can nest. */
function withoutRecursion(): TypstDocument {
   const document = invoice(false)
   const press = document.press
   if (press === undefined) throw new Error('a Press')
   const fields = press.fields.map((field): DataField => field.key !== 'lines' ? field : {
      ...field,
      fields: (field.fields ?? []).map((child): DataField => child.key === 'sub_lines' ? { key: 'sub_lines', type: 'array', itemType: 'object', fields: [{ key: 'label', type: 'string' }] } : child),
   })
   return { ...document, press: { ...press, fields } }
}

function gutter(document: TypstDocument, lang: T = t): { entries: ContextMenuEntry[]; calls: Call[] } {
   const { commands, calls } = recorder()
   return { entries: gutterMenuEntries({ t: lang, document, tableId: TREE_TABLE_ID, row: 0, itemCount: () => 18, anchorRect: ANCHOR, commands, rules }), calls }
}

function canvas(document: TypstDocument, column: number): { entries: ContextMenuEntry[]; calls: Call[] } {
   const { commands, calls } = recorder()
   const input: NodeMenuInput = {
      t, document, nodeId: TREE_TABLE_ID, mode: 'content', surface: 'canvas',
      sub: { cell: { row: 0, column, shape: tableShapeKey(document, TREE_TABLE_ID) ?? '' } },
      hasFields: true, itemCount: () => 18, anchorRect: ANCHOR, commands, rules,
   }
   return { entries: nodeMenuEntries(input), calls }
}

describe('Nest items from at the row gutter', () => {
   it('sits after Repeat for each item of, lists the recursive fields tagged "same as lines", and nests in one command', () => {
      const { entries, calls } = gutter(invoice(false))
      const rows = lines(entries)
      expect(rows.indexOf('Nest items from >')).toBe(rows.indexOf('Repeat for each item of >') + 1)
      const picker = submenu(entries, 'nest')
      expect(picker).not.toBeNull()
      expect(lines(picker ?? [])).toEqual(['# Nest items from', 'sub_lines [same as lines]', '---', 'note Array fields whose items are the same as an item of lines.'])
      const choice = (picker ?? []).find(entry => !('type' in entry)) as ContextMenuItem
      choice.onSelect()
      expect(calls).toEqual([{ name: 'nestTableItems', args: [TREE_TABLE_ID, 0, SUB_LINES, undefined] }])
   })

   it('disables the row when no field of the array holds items of its own kind, giving the reason as its note and nothing to open', () => {
      const { entries } = gutter(withoutRecursion())
      const reason = 'No field of lines holds items of its own kind. Set a field\'s items to "Same as lines" in the Data panel.'
      expect(entryNamed(entries, 'nest')).toMatchObject({ type: 'submenu', disabled: true, hint: reason, title: reason, entries: [] })
      expect(lines(entries)).toContain('Nest items from >')
      expect(submenu(entries, 'nest')).toEqual([])
   })

   it('offers Stop nesting in its place once the range nests, and the command runs on the table', () => {
      const { entries, calls } = gutter(invoice(true))
      expect(submenu(entries, 'nest')).toBeNull()
      const stop = entries.find(entry => !('type' in entry) && entry.label === 'Stop nesting') as ContextMenuItem
      expect(stop.title).toBe('Prints the first level only. The sub-items stay in the data.')
      stop.onSelect()
      expect(calls).toEqual([{ name: 'stopTableNesting', args: [TREE_TABLE_ID] }])
   })

   it('is left out for a row that does not repeat, and speaks French', () => {
      expect(lines(gutter(buildPressFixture()).entries)).not.toContain('Nest items from >')
      const rows = lines(gutter(invoice(false), french).entries)
      expect(rows).toContain('Imbriquer les éléments de >')
      expect(lines(submenu(gutter(invoice(false), french).entries, 'nest') ?? [])[1]).toBe('sub_lines [comme lines]')
   })
})

const SUB_LINES = 'lines[].sub_lines'

describe('Nest items from on the page\'s right-click', () => {
   it('carries the column under the pointer, so the description steps in when the menu was opened on it', () => {
      const { entries, calls } = canvas(invoice(false), 1)
      const row = submenu(entries, 'rowData') ?? entries
      const picker = submenu(row, 'nest') ?? submenu(entries, 'nest')
      expect(picker).not.toBeNull()
      const choice = (picker ?? []).find(entry => !('type' in entry)) as ContextMenuItem
      choice.onSelect()
      expect(calls).toEqual([{ name: 'nestTableItems', args: [TREE_TABLE_ID, 0, SUB_LINES, 1] }])
   })

   it('disables the row the same way when nothing can nest', () => {
      const { entries } = canvas(withoutRecursion(), 1)
      const row = submenu(entries, 'rowData') ?? entries
      expect(entryNamed(row, 'nest')).toMatchObject({ type: 'submenu', disabled: true, entries: [] })
   })

   it('offers Stop nesting once nested', () => {
      const { entries } = canvas(invoice(true), 1)
      const row = submenu(entries, 'rowData') ?? entries
      expect(row.some(entry => !('type' in entry) && entry.label === 'Stop nesting')).toBe(true)
      expect(row.some(entry => 'type' in entry && entry.type === 'submenu' && entry.id === 'nest')).toBe(false)
   })
})

// A right-click on a printed line of a nested table: the page boxes the last compile gave (the table once with its column
// and row lines, each line as a copy, its description text indented), read through the same hit test the canvas uses.

const COLUMNS = [50, 100, 380, 450, 540]
const TABLE_TOP = 100
const ROW_HEIGHT = 20

function drawnTree(document: TypstDocument): DrawnBoxes {
   const printed = treePrintedLines(document, TREE_TABLE_ID) ?? []
   const whole: ClickRegion = {
      id: TREE_TABLE_ID, page: 0, x: COLUMNS[0], y: TABLE_TOP, width: COLUMNS[4] - COLUMNS[0], height: ROW_HEIGHT * (printed.length + 1),
      columnLines: COLUMNS, rowLines: Array.from({ length: printed.length + 2 }, (_unused, index) => TABLE_TOP + index * ROW_HEIGHT),
   }
   const lineRegions = printed.map((line, index): ClickRegion => ({
      id: TREE_TABLE_ID, page: 0, x: COLUMNS[0] + 4, y: TABLE_TOP + ROW_HEIGHT * (index + 1) + 5, width: COLUMNS[4] - COLUMNS[0] - 8, height: 10, copy: [...line.trail],
   }))
   const atomBoxes = printed.map((line, index): AtomBox => ({
      nodeId: TREE_TABLE_ID, field: { kind: 'cell', row: 0, column: 1, header: false }, offset: 0, page: 0,
      x: COLUMNS[1] + 4, y: TABLE_TOP + ROW_HEIGHT * (index + 1) + 5, width: 90, height: 10, copy: [...line.trail],
   }))
   return { document, clickMap: [whole, ...lineRegions], atomBoxes }
}

describe('the cell under a right-click on a line of a nested table', () => {
   const document = invoice(true)
   const drawn = drawnTree(document)
   const lineOne = (treePrintedLines(document, TREE_TABLE_ID) ?? [])[1]

   it('is found from the lines of the whole table, the clicked line copy carried', () => {
      const point = { x: 200, y: TABLE_TOP + ROW_HEIGHT * 2 + 10 }
      const hit = subTargetsAt(document, drawn, TREE_TABLE_ID, 0, point, () => 18, lineOne.trail)
      expect(hit.sub.cell).toMatchObject({ row: 0, column: 1 })
      expect(hit.marks.map(mark => mark.look)).toContain('cell')
   })

   it('offers Stop nesting in the Data group of the row from that cell, and not Nest items from', () => {
      const point = { x: 200, y: TABLE_TOP + ROW_HEIGHT * 2 + 10 }
      const hit = subTargetsAt(document, drawn, TREE_TABLE_ID, 0, point, () => 18, lineOne.trail)
      const { commands } = recorder()
      const entries = nodeMenuEntries({
         t, document, nodeId: TREE_TABLE_ID, mode: 'content', surface: 'canvas', sub: hit.sub,
         hasFields: true, itemCount: () => 18, anchorRect: ANCHOR, commands, rules,
      })
      const row = submenu(entries, 'rowData') ?? entries
      expect(row.some(entry => !('type' in entry) && entry.label === 'Stop nesting')).toBe(true)
      expect(row.some(entry => 'type' in entry && entry.type === 'submenu' && entry.id === 'nest')).toBe(false)
   })
})
