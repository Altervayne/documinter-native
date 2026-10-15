import { describe, expect, it } from 'vitest'

import { nodeMenuEntries, type NodeMenuCommands, type NodeMenuInput } from './nodeMenuEntries'
import { buildRepeatFixture } from './model/fixtures'
import { translations, type T } from '../i18n'
import type { RuleActions } from '../../hooks/useRuleActions'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { CanvasMode } from './editPermissions'
import type { FlowNode, GridNode, TypstDocument } from './model/types'

// The repeating group's entries in the node menu, against scene 13 (K2, K4) and scene 14's table: Repeat for each
// item of where a repeat can start (a block wrapped, a grid row repeated in place, This block / This row in a grid
// cell), disabled with its reason where it cannot, a Repeat's and a repeated row's own Data, For each from inside a
// template, Copies per line, and the copy note under the title. Every entry acts on the node it was built for.

const t: T = translations.en
const french: T = translations.fr
const ANCHOR = { x: 10, y: 20, width: 30, height: 40 } as DOMRect

function paragraph(id: string, text: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text }] }
}

const pair: GridNode = {
   kind: 'grid', id: 'pair', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
   cells: [{ id: 'pairA', body: [paragraph('pairText', 'Vallis Coton')] }, { id: 'pairB', body: [] }],
}
const twoRows: GridNode = {
   kind: 'grid', id: 'twoRows', columns: [{ kind: 'fr', value: 1 }],
   cells: [{ id: 'rowA', body: [paragraph('rowText', 'First')] }, { id: 'rowB', body: [] }],
}

/** The repeat fixture (a Repeat of cards over the items and a repeated grid row) with a static grid row, a grid of
 *  two rows and a placed item after them. */
function guide(): TypstDocument {
   const fixture = buildRepeatFixture()
   const sticker: FlowNode = {
      kind: 'placed', id: 'sticker', label: 'New', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 30 },
      body: [paragraph('stickerText', 'Hall 3')],
   }
   return { ...fixture, flow: [...fixture.flow, pair, twoRows, sticker, { kind: 'break', id: 'brk', break: 'page' }, paragraph('after', 'Papers')] }
}

interface Call { name: string; args: unknown[] }

function menu(nodeId: string, options: { mode?: CanvasMode; document?: TypstDocument; lang?: T; copy?: number[] } = {}): { entries: ContextMenuEntry[]; calls: Call[] } {
   const calls: Call[] = []
   const commands = new Proxy({}, {
      get: (_target, name) => (...args: unknown[]) => { calls.push({ name: String(name), args }) },
   }) as NodeMenuCommands
   const rules = {
      visibilityModeOf: () => null,
      startVisibility:  (subject: unknown, mode: unknown) => calls.push({ name: 'startVisibility', args: [subject, mode] }),
      startStyleRule:   (subject: unknown) => calls.push({ name: 'startStyleRule', args: [subject] }),
   } as unknown as RuleActions
   const input: NodeMenuInput = {
      t: options.lang ?? t, document: options.document ?? guide(), nodeId, mode: options.mode ?? 'content', surface: 'canvas', sub: {},
      hasFields: true, itemCount: array => (array === 'items' ? 3 : 0), anchorRect: ANCHOR, commands, rules, copy: options.copy ?? null,
   }
   return { entries: nodeMenuEntries(input), calls }
}

function lines(entries: readonly ContextMenuEntry[]): string[] {
   return entries.map(entry => {
      if (!('type' in entry)) {
         const hint = entry.disabled === true ? ` (d)${entry.hint === undefined ? '' : ` ${entry.hint}`}` : ''
         return `${entry.label}${entry.checked === true ? ' [x]' : ''}${entry.hint !== undefined && entry.disabled !== true ? ` (${entry.hint})` : ''}${hint}`
      }
      switch (entry.type) {
         case 'submenu':   return `${entry.label} >${entry.disabled === true ? ` (d) ${entry.hint ?? ''}`.trimEnd() : ''}`
         case 'separator': return '---'
         case 'header':    return `# ${entry.label}`
         case 'title':     return `title ${entry.label}`
         case 'note':      return `note ${entry.label}`
         case 'segmented': return `[${entry.label}: ${entry.value}]`
         default:          return entry.type
      }
   })
}

function submenu(entries: readonly ContextMenuEntry[], id: string): ContextMenuEntry[] {
   const found = entries.find(entry => 'type' in entry && entry.type === 'submenu' && entry.id === id)
   if (found === undefined || !('type' in found) || found.type !== 'submenu') throw new Error(`no ${id} submenu`)
   return found.entries
}

function item(entries: readonly ContextMenuEntry[], label: string): ContextMenuItem {
   const found = entries.find(entry => !('type' in entry) && entry.label === label)
   if (found === undefined || 'type' in found) throw new Error(`no ${label}`)
   return found
}

/** The Data group, from its header to the separator before Select or Show in Structure. */
function dataOf(entries: readonly ContextMenuEntry[]): string[] {
   const rows = lines(entries)
   const start = rows.indexOf('# Data')
   const end = rows.indexOf('---', start)
   return rows.slice(start + 1, end === -1 ? undefined : end)
}

const ARRAYS = ['items (3 items)', '---', 'New Array field...']

describe('Repeat for each item of, where a repeat can start', () => {
   it('wraps a block in a Repeat, the submenu saying so first', () => {
      const { entries, calls } = menu('bill-to')
      expect(dataOf(entries)).toEqual(['Show when...', 'Hide when...', 'Style rule...', 'Repeat for each item of >'])
      const repeat = submenu(entries, 'repeat')
      expect(lines(repeat)).toEqual(['# Wrap in a Repeat, for each item of', ...ARRAYS])
      item(repeat, 'items').onSelect()
      item(repeat, 'New Array field...').onSelect()
      expect(calls).toEqual([{ name: 'wrapInRepeat', args: ['bill-to', 'items'] }, { name: 'wrapInRepeat', args: ['bill-to', null] }])
   })

   it('repeats a grid row in place, its columns shared', () => {
      const { entries, calls } = menu('pair')
      const repeat = submenu(entries, 'repeat')
      expect(lines(repeat)).toEqual(['# Repeat this row, columns shared, for each item of', ...ARRAYS])
      item(repeat, 'items').onSelect()
      expect(calls).toEqual([{ name: 'repeatGridRow', args: ['pair', 'items'] }])
   })

   it('asks a block in a grid cell This block or This row first, with the hint, and never guesses', () => {
      const { entries, calls } = menu('pairText')
      const choice = submenu(entries, 'repeat')
      expect(lines(choice)).toEqual(['This block >', 'This row >', `note ${t.typstWrapCellHint}`])
      expect(lines(submenu(choice, 'repeatBlock'))).toEqual(['# Wrap in a Repeat, for each item of', ...ARRAYS])
      expect(lines(submenu(choice, 'repeatRow'))).toEqual(['# Repeat this row, columns shared, for each item of', ...ARRAYS])
      item(submenu(choice, 'repeatBlock'), 'items').onSelect()
      item(submenu(choice, 'repeatRow'), 'items').onSelect()
      expect(calls).toEqual([{ name: 'wrapInRepeat', args: ['pairText', 'items'] }, { name: 'repeatGridRow', args: ['pair', 'items'] }])
   })

   it('disables This row with its reason on a grid that cannot repeat its row', () => {
      const choice = submenu(menu('rowText').entries, 'repeat')
      expect(lines(choice)[1]).toBe('This row > (d) One row without merged cells only')
      expect(lines(submenu(menu('twoRows').entries, 'repeat'))).toEqual([])
      expect(menu('twoRows').entries.find(entry => 'type' in entry && entry.type === 'submenu' && entry.id === 'repeat')).toMatchObject({ disabled: true, title: t.typstMenuRowShape })
   })

   it('disables it in page template content and leaves it out where a Repeat never goes', () => {
      expect(dataOf(menu('footer-text', { mode: 'template' }).entries)).toContain('Repeat for each item of > (d) In the page template')
      for (const nodeId of ['sticker', 'title', 'brk']) {
         expect(lines(menu(nodeId).entries).some(row => row.startsWith('Repeat for each item of'))).toBe(false)
      }
   })
})

describe('a Repeat\'s own entries', () => {
   it('give it Copies per line and its Data: the array checked, the items filter and styles, its visibility, Stop', () => {
      const { entries, calls } = menu('cards')
      const rows = lines(entries)
      expect(rows.slice(rows.indexOf('# Layout'), rows.indexOf('# Layout') + 3)).toEqual(['# Layout', '[Copies per line: 2]', 'Place an item here'])
      expect(dataOf(entries)).toEqual(['Repeat for each item of >', 'Only items where...', 'Item style rule...', 'Show when...', 'Hide when...'])
      expect(rows).toContain('Stop repeating')
      expect(lines(submenu(entries, 'repeat'))).toEqual(['items [x] (3 items)', '---', 'New Array field...'])
      const perLine = entries.find(entry => 'type' in entry && entry.type === 'segmented')
      if (perLine === undefined || !('type' in perLine) || perLine.type !== 'segmented') throw new Error('no copies per line')
      expect(perLine.options.map(option => option.label)).toEqual(['1', '2', '3', '4'])
      perLine.onChange('3')
      item(entries, 'Only items where...').onSelect()
      item(entries, 'Item style rule...').onSelect()
      item(entries, 'Stop repeating').onSelect()
      item(submenu(entries, 'repeat'), 'New Array field...').onSelect()
      const items = { kind: 'target', target: { kind: 'items', nodeId: 'cards' } }
      expect(calls).toEqual([
         { name: 'setCopiesPerLine', args: ['cards', 3] },
         { name: 'startVisibility', args: [items, 'showWhen'] },
         { name: 'startStyleRule', args: [items] },
         { name: 'stopRepeating', args: ['cards'] },
         { name: 'setRepeatArray', args: ['cards', null] },
      ])
   })

   it('leave out the items filter and styles while a Repeat has no array', () => {
      const document = guide()
      const unchosen: TypstDocument = { ...document, flow: document.flow.map(node => (node.kind === 'repeat' ? { ...node, array: undefined } : node)) }
      expect(dataOf(menu('cards', { document: unchosen }).entries)).toEqual(['Repeat for each item of >', 'Show when...', 'Hide when...'])
   })

   it('give a repeated grid row the same Data, its own style rule kept', () => {
      expect(dataOf(menu('papers').entries)).toEqual(['Repeat for each item of >', 'Only items where...', 'Item style rule...', 'Show when...', 'Hide when...', 'Style rule...'])
   })
})

describe('a node of a template', () => {
   it('notes the copy under the title, refuses its own Repeat and reaches the Repeat as For each', () => {
      const { entries, calls } = menu('card-name', { copy: [0] })
      const rows = lines(entries)
      expect(rows[1]).toMatch(/^note Edits apply to all \d+ copies\. This copy: .+, item \d+ of \d+\.$/)
      expect(dataOf(entries)).toEqual(['Show when...', 'Hide when...', 'Style rule...', 'Repeat for each item of > (d) Inside a Repeat', 'For each: items >'])
      const forEach = submenu(entries, 'forEach')
      expect(lines(forEach)).toEqual(['Repeat for each item of >', 'Only items where...', 'Item style rule...', 'Show when...', 'Hide when...', '---', 'Stop repeating'])
      item(forEach, 'Stop repeating').onSelect()
      expect(calls).toEqual([{ name: 'stopRepeating', args: ['cards'] }])
   })

   it('says "rows" for a cell of a repeated grid row and reaches the row as For each', () => {
      const { entries } = menu('paper-name-text')
      expect(lines(entries)[1]).toMatch(/^note Edits apply to all \d+ rows\./)
      expect(dataOf(entries)).toContain('For each: items >')
   })

   it('speaks French', () => {
      const { entries } = menu('pairText', { lang: french })
      const choice = submenu(entries, 'repeat')
      expect(lines(choice)).toEqual(['Ce bloc >', 'Cette rangée >', `note ${french.typstWrapCellHint}`])
      expect(lines(submenu(choice, 'repeatBlock'))[0]).toBe('# Placer dans une Répétition, pour chaque élément de')
      expect(lines(menu('card-name', { lang: french }).entries)).toContain('Répéter pour chaque élément de > (d) Dans une Répétition')
   })
})
