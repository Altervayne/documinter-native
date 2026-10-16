import { describe, expect, it } from 'vitest'

import { gutterMenuEntries, nodeMenuEntries, type NodeMenuCommands, type NodeMenuInput } from './nodeMenuEntries'
import { stopNesting } from './model/bindingOperations'
import { tableShapeKey } from './model/tableShape'
import { buildPressFixture } from './model/fixtures'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from './pressGate/invoiceTreeDocument'
import { translations, type T } from '../i18n'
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

   it('says why and how when no field of the array holds items of its own kind, listing the arrays it has disabled', () => {
      const { entries } = gutter(withoutRecursion())
      const picker = submenu(entries, 'nest') ?? []
      expect(lines(picker)).toEqual([
         '# Nest items from', 'sub_lines (d)', '---',
         'note No field of lines holds items of its own kind. Set a field\'s items to "Same as lines" in the Data panel.',
      ])
      const row = entryNamed(entries, 'nest')
      expect(row).toMatchObject({ title: 'No field of lines holds items of its own kind. Set a field\'s items to "Same as lines" in the Data panel.' })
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

   it('offers Stop nesting once nested', () => {
      const { entries } = canvas(invoice(true), 1)
      const row = submenu(entries, 'rowData') ?? entries
      expect(row.some(entry => !('type' in entry) && entry.label === 'Stop nesting')).toBe(true)
      expect(row.some(entry => 'type' in entry && entry.type === 'submenu' && entry.id === 'nest')).toBe(false)
   })
})
