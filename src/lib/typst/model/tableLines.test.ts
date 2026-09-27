import { describe, it, expect } from 'vitest'

import { flowDocument, leaf } from '../emitTestDocuments'
import { buildPressFixture } from './fixtures'
import { findNode } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { appendTableColumn, appendTableRow, removeLastTableRow, removeTableColumn } from './tableShape'
import {
   canonicalEdges, editTableLineEdges, edgePositionKey, HEADER_RULE_STYLE, presetEdges, printedEdges, RULE_STYLE, setTableLines,
   tableLinesChoice,
} from './tableLines'
import { validateTypstDocument } from './validate'
import type { BlockNode, LeafBlock, TableEdgePosition, TableLineEdge, TypstDocument } from './types'

// The table's Lines: an absent value reads as Rows; Custom starts from what the table prints and a preset over it
// says whether lines were lost; the edge list follows rows and columns, survives a save, and is repaired on read.

const HEADERS = [[{ text: 'A' }], [{ text: 'B' }]]
const ROWS = [[[{ text: 'a1' }], [{ text: 'b1' }]], [[{ text: 'a2' }], [{ text: 'b2' }]]]

function tableDocument(fields: Partial<LeafBlock> = {}): TypstDocument {
   return flowDocument([leaf('grid', 'table', { richHeaders: HEADERS, richRows: ROWS, ...fields })])
}

function table(document: TypstDocument, id = 'grid'): BlockNode {
   return findNode(document, id)?.node as BlockNode
}

function keys(edges: readonly TableEdgePosition[]): string[] {
   return edges.map(edgePositionKey)
}

function styled(position: TableEdgePosition, weight: TableLineEdge['weight'] = 'thin'): TableLineEdge {
   return { ...position, weight, color: 'rule' }
}

describe('the presets', () => {
   it('reads an absent value as Rows and lists what each preset prints', () => {
      const plain = table(tableDocument())
      expect(tableLinesChoice(plain)).toBe('rows')
      expect(keys(presetEdges(plain, 'rows'))).toEqual(['h:head:0', 'h:head:1', 'h:1:0', 'h:1:1', 'h:2:0', 'h:2:1'])
      expect(presetEdges(plain, 'rows')[0]).toEqual({ axis: 'horizontal', line: 'head', column: 0, ...HEADER_RULE_STYLE })
      expect(presetEdges(plain, 'rows')[2]).toEqual({ axis: 'horizontal', line: 1, column: 0, ...RULE_STYLE })
      expect(keys(presetEdges(plain, 'header'))).toEqual(['h:head:0', 'h:head:1'])
      expect(presetEdges(plain, 'none')).toEqual([])
      const all = keys(presetEdges(plain, 'all'))
      expect(all.slice(0, 4)).toEqual(['h:top:0', 'h:top:1', 'h:head:0', 'h:head:1'])
      expect(all.filter(key => key.startsWith('v:'))).toEqual(['v:0:header', 'v:1:header', 'v:2:header', 'v:0:0', 'v:1:0', 'v:2:0', 'v:0:1', 'v:1:1', 'v:2:1'])
   })

   it('adds the line between items when a range repeats, and no header line without a header', () => {
      const items = table(buildPressFixture(), 'items-table')
      expect(keys(presetEdges(items, 'rows'))).toContain('h:between:2')
      expect(keys(presetEdges(table(tableDocument({ richHeaders: [] })), 'rows'))).toEqual(['h:1:0', 'h:1:1', 'h:2:0', 'h:2:1'])
   })
})

describe('picking the lines', () => {
   it('starts Custom from the lines printed now, and picking it again changes nothing', () => {
      const document = tableDocument({ lines: 'header' })
      const custom = setTableLines(document, 'grid', 'custom')
      expect(custom.lostLines).toBe(false)
      expect(table(custom.result.document)).toMatchObject({ lines: 'custom', lineEdges: presetEdges(table(document), 'header') })
      expect(setTableLines(custom.result.document, 'grid', 'custom').result.document).toBe(custom.result.document)
      expect(table(setTableLines(tableDocument(), 'grid', 'custom').result.document).lineEdges).toEqual(presetEdges(table(document), 'rows'))
   })

   it('replaces custom lines by a preset at once, saying whether any printed otherwise', () => {
      const custom = setTableLines(tableDocument(), 'grid', 'custom').result.document
      const untouched = setTableLines(custom, 'grid', 'rows')
      expect(untouched.lostLines).toBe(false)
      expect(table(untouched.result.document)).not.toHaveProperty('lines')
      expect(table(untouched.result.document)).not.toHaveProperty('lineEdges')
      const drawn = editTableLineEdges(custom, 'grid', [styled({ axis: 'vertical', boundary: 1, row: 0 }, 'thick')]).document
      const replaced = setTableLines(drawn, 'grid', 'none')
      expect(replaced.lostLines).toBe(true)
      expect(table(replaced.result.document)).toEqual({ ...table(tableDocument()), lines: 'none' })
      expect(setTableLines(tableDocument(), 'grid', 'rows').result.document).toEqual(tableDocument())
   })

   it('draws and erases edges on custom lines only, one per position, positions off the table left out', () => {
      const custom = setTableLines(tableDocument({ lines: 'none' }), 'grid', 'custom').result.document
      expect(table(custom)).toEqual({ ...table(tableDocument()), lines: 'custom' })
      const drawn = editTableLineEdges(custom, 'grid', [
         styled({ axis: 'horizontal', line: 2, column: 1 }),
         styled({ axis: 'horizontal', line: 3, column: 0 }),
         styled({ axis: 'vertical', boundary: 3, row: 0 }),
         styled({ axis: 'horizontal', line: 'top', column: 0 }, 'medium'),
      ]).document
      expect(keys(table(drawn).lineEdges ?? [])).toEqual(['h:top:0', 'h:2:1'])
      const restyled = editTableLineEdges(drawn, 'grid', [styled({ axis: 'horizontal', line: 'top', column: 0 }, 'thick')]).document
      expect(table(restyled).lineEdges?.[0].weight).toBe('thick')
      expect(editTableLineEdges(restyled, 'grid', [styled({ axis: 'horizontal', line: 'top', column: 0 }, 'thick')]).document).toBe(restyled)
      const erased = editTableLineEdges(restyled, 'grid', [], [{ axis: 'horizontal', line: 'top', column: 0 }, { axis: 'horizontal', line: 2, column: 1 }]).document
      expect(table(erased)).not.toHaveProperty('lineEdges')
      expect(editTableLineEdges(tableDocument(), 'grid', [styled({ axis: 'horizontal', line: 1, column: 0 })]).document).toEqual(tableDocument())
   })

   it('keeps one canonical order: horizontal lines top down, then vertical ones row by row', () => {
      const shuffled = canonicalEdges([
         styled({ axis: 'vertical', boundary: 0, row: 1 }),
         styled({ axis: 'horizontal', line: 'between', column: 0 }),
         styled({ axis: 'vertical', boundary: 2, row: 'header' }),
         styled({ axis: 'horizontal', line: 2, column: 1 }),
         styled({ axis: 'horizontal', line: 'top', column: 1 }),
         styled({ axis: 'horizontal', line: 'head', column: 0 }),
      ])
      expect(keys(shuffled)).toEqual(['h:top:1', 'h:head:0', 'h:2:1', 'h:between:0', 'v:2:header', 'v:0:1'])
   })
})

describe('the lines follow the rows and columns', () => {
   const custom = (): TypstDocument => editTableLineEdges(setTableLines(tableDocument({ lines: 'all' }), 'grid', 'custom').result.document, 'grid', [
      styled({ axis: 'horizontal', line: 2, column: 0 }, 'thick'),
      styled({ axis: 'vertical', boundary: 2, row: 1 }, 'medium'),
   ]).document

   it('gives a new last row the lines of the row above it', () => {
      const grown = table(appendTableRow(custom(), 'grid').document)
      const printed = printedEdges(grown)
      const at = (key: string): TableLineEdge | undefined => printed.find(entry => edgePositionKey(entry) === key)
      expect(at('h:3:0')?.weight).toBe('thick')
      expect(at('h:2:0')?.weight).toBe('thin')
      expect(at('v:2:2')?.weight).toBe('medium')
      expect(at('v:0:2')?.weight).toBe('thin')
   })

   it('drops a removed last row\'s bottom and vertical edges', () => {
      const shrunk = table(removeLastTableRow(custom(), 'grid').document)
      expect(keys(shrunk.lineEdges ?? []).filter(key => key.startsWith('h:2:') || (key.startsWith('v:') && key.endsWith(':1')))).toEqual([])
      expect(keys(shrunk.lineEdges ?? [])).toContain('h:1:0')
   })

   it('gives a new column the lines of the column left of it, and keeps the outer edges when one is removed', () => {
      const wide = table(appendTableColumn(custom(), 'grid', [{ text: 'C' }]).document)
      expect(keys(wide.lineEdges ?? []).filter(key => key.endsWith(':2') && key.startsWith('h:'))).toEqual(['h:top:2', 'h:head:2', 'h:1:2', 'h:2:2'])
      expect(keys(wide.lineEdges ?? []).filter(key => key.startsWith('v:3:'))).toEqual(['v:3:header', 'v:3:0', 'v:3:1'])
      const narrow = table(removeTableColumn(appendTableColumn(custom(), 'grid', [{ text: 'C' }]).document, 'grid', 2).document)
      expect(narrow.lineEdges).toEqual(table(custom()).lineEdges)
      const first = table(removeTableColumn(custom(), 'grid', 0).document)
      expect(keys(first.lineEdges ?? []).filter(key => key.startsWith('v:'))).toEqual(['v:0:header', 'v:1:header', 'v:0:0', 'v:1:0', 'v:0:1', 'v:1:1'])
      expect(first.lineEdges?.find(entry => edgePositionKey(entry) === 'h:2:0')?.weight).toBe('thin')
   })
})

describe('reading and writing', () => {
   it('survives a save and a reopen', () => {
      const custom = editTableLineEdges(setTableLines(tableDocument(), 'grid', 'custom').result.document, 'grid', [
         { axis: 'vertical', boundary: 1, row: 'header', weight: 'thick', color: 'custom', hex: '#b5673f' },
      ]).document
      const reopened = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(custom))))
      expect(reopened.status === 'ok' ? table(reopened.document) : reopened).toEqual(table(custom))
   })

   it('refuses lines on anything but a table, edges without custom lines, an unknown value, a duplicate or a bad color', () => {
      const reopen = (document: TypstDocument, change: (node: Record<string, unknown>) => void): string => {
         const payload = JSON.parse(JSON.stringify(serializeTypstDocument(document)))
         change(payload.flow[0])
         return parseTypstDocument(payload).status
      }
      const custom = setTableLines(tableDocument(), 'grid', 'custom').result.document
      expect(reopen(flowDocument([leaf('p', 'p', { richText: [] })]), node => { node.lines = 'none' })).toBe('malformed')
      expect(reopen(tableDocument(), node => { node.lines = 'rows' })).toBe('malformed')
      expect(reopen(custom, node => { node.lines = 'all' })).toBe('malformed')
      expect(reopen(custom, node => { node.lineEdges = [] })).toBe('malformed')
      expect(reopen(custom, node => { (node.lineEdges as unknown[]).push((node.lineEdges as unknown[])[0]) })).toBe('malformed')
      expect(reopen(custom, node => { (node.lineEdges as Record<string, unknown>[])[0].color = 'custom' })).toBe('malformed')
      expect(reopen(custom, node => { (node.lineEdges as Record<string, unknown>[])[0].hex = '#123456' })).toBe('malformed')
      expect(reopen(custom, node => { (node.lineEdges as Record<string, unknown>[])[0].line = 0 })).toBe('malformed')
      expect(reopen(custom, () => {})).toBe('ok')
   })

   it('drops edges off the cell grid on read and puts the rest in canonical order', () => {
      const document = tableDocument({ lines: 'custom', lineEdges: [
         styled({ axis: 'vertical', boundary: 1, row: 0 }),
         styled({ axis: 'horizontal', line: 9, column: 0 }),
         styled({ axis: 'horizontal', line: 'head', column: 1 }),
      ] })
      const validated = validateTypstDocument(document, () => 'fresh')
      expect(validated.notices).toEqual([{ kind: 'lineEdgesDropped', nodeId: 'grid', count: 1 }])
      expect(keys(table(validated.document).lineEdges ?? [])).toEqual(['h:head:1', 'v:1:0'])
      const kept = tableDocument({ lines: 'header', richHeaders: [] })
      expect(validateTypstDocument(kept, () => 'fresh').document).toBe(kept)
   })
})
