import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { buildRepeatFixture, compare, styleRule, visibility } from './model/fixtures'
import { copyLabel, loopNames, repeatLoopHead, repeatScope } from './pressEmit'
import { conditionIdentifier } from './ruleEmit'
import { nodeTable } from './sourceMap'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from './pressGate/invoiceTreeDocument'
import { withoutTree } from './model/treeBinding'
import type { BlockNode, FlowNode, RepeatNode, TypstDocument } from './model/types'

// The emitter forms of a Repeat and a repeated grid row: one loop head for them and the table's row range, the
// copy labels of the preview, the template's scope.

// ###########
// # HELPERS #
// ###########

function preview(document: TypstDocument): string {
   return emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null)).main
}

function exported(document: TypstDocument): string {
   return typstDocumentSource(document, TEST_ENVELOPE)
}

/** The fixture's press document with only `nodes` after its own flow. */
function withRepeat(...nodes: FlowNode[]): TypstDocument {
   const fixture = buildRepeatFixture()
   return { ...fixture, flow: [...fixture.flow.filter(node => node.kind !== 'repeat' && node.kind !== 'grid'), ...nodes] }
}

function paragraph(id: string, field?: string): BlockNode {
   return { kind: 'block', id, type: 'p', richText: field === undefined ? [{ text: 'Text' }] : [{ text: '￼', field }] }
}

function repeatOf(body: FlowNode[], extra: Partial<RepeatNode> = {}): RepeatNode {
   return { kind: 'repeat', id: 'cards', array: 'items', body, ...extra }
}

// #########
// # TESTS #
// #########

describe('the loop head', () => {
   it('names the loop variables per depth', () => {
      expect(loopNames(0)).toEqual({
         item: 'row', number: 'row-number', index: 'row-index', filterItem: 'item', printed: 'printed-rows', copy: 'row-copy',
         entry: 'entry', level: 'row-level', outline: 'row-outline', outlinePath: 'row-outline-path', filterDepth: 'depth', openKey: 'row-open', cells: 'row-cells',
         topStroke: 'row-top',
      })
      expect(loopNames(1)).toEqual({
         item: 'row-2', number: 'row-2-number', index: 'row-2-index', filterItem: 'item-2', printed: 'printed-rows-2', copy: 'row-2-copy',
         entry: 'entry-2', level: 'row-2-level', outline: 'row-2-outline', outlinePath: 'row-2-outline-path', filterDepth: 'depth-2', openKey: 'row-2-open',
         cells: 'row-2-cells', topStroke: 'row-2-top',
      })
   })

   it('takes the index before the filter and the number after it', () => {
      const scope = repeatScope('items')
      const filter = { test: 'large(item)', mode: 'showWhen' as const }
      expect(repeatLoopHead(scope, filter, { numbered: false, indexed: false })).toEqual({ printed: 'rows("items").filter(large)', binding: 'row', numbering: '' })
      expect(repeatLoopHead(scope, filter, { numbered: true, indexed: false })).toEqual({ printed: 'rows("items").filter(large)', binding: '(row-number, row)', numbering: '.enumerate(start: 1)' })
      expect(repeatLoopHead(scope, filter, { numbered: false, indexed: true })).toEqual({ printed: 'rows("items").enumerate().filter(((_, item)) => large(item))', binding: '(row-index, row)', numbering: '' })
      expect(repeatLoopHead(scope, filter, { numbered: true, indexed: true })).toEqual({
         printed: 'rows("items").enumerate().filter(((_, item)) => large(item))', binding: '(row-number, (row-index, row))', numbering: '.enumerate(start: 1)',
      })
      expect(repeatLoopHead(scope, { test: 'large(item)', mode: 'hideWhen' }, { numbered: false, indexed: false }).printed).toBe('rows("items").filter(item => not large(item))')
      expect(repeatLoopHead(scope, null, { numbered: false, indexed: true }).printed).toBe('rows("items").enumerate()')
   })

   it('labels a copy by its node and its item index, the trail joined with dots one level in', () => {
      expect(copyLabel('cards', 0)).toBe('label("rep-cards-" + str(row-index))')
      expect(copyLabel('cards', 1)).toBe('label("rep-cards-" + str(row-index) + "." + str(row-2-index))')
   })

   it('keeps every loop name away from a condition', () => {
      for (const name of ['row-index', 'printed-rows', 'row-copy', 'label']) expect(conditionIdentifier(name)).toBe(`${name}-rule`)
   })
})

describe('a Repeat', () => {
   const fixture = buildRepeatFixture()

   it('prints its template once per printed item in a grid of copies, each labeled in the preview', () => {
      expect(preview(fixture)).toContain([
         '#{',
         '  let printed-rows = rows("items").enumerate().filter(((_, item)) => rule-2(item))',
         '  if printed-rows.len() > 0 [#block(width: 100%, above: 11pt, below: 5.5pt)[#grid(',
         '  columns: (1fr,) * 2,',
         '  gutter: 4mm,',
         '  ..for (row-index, row) in printed-rows {(',
         '    [#block(breakable: false, width: 100%)[#field("description", from: row)',
         '',
         '#columns(2)[#field("amount", from: row, format: "money", currency: "EUR") #field("client.name")]]#label("rep-cards-" + str(row-index))],',
         '  )},',
         ')]]',
         '}',
      ].join('\n'))
   })

   it('writes the same loop without its index and its labels in an export', () => {
      const source = exported(fixture)
      expect(source).toContain('  let printed-rows = rows("items").filter(rule-2)\n')
      expect(source).toContain('  ..for row in printed-rows {(\n')
      expect(source).not.toContain('label(')
      expect(emitTypstDocument(fixture, TEST_ENVELOPE, projectEmitOptions(() => null)).main).not.toContain('label(')
   })

   it('stacks its copies at the flow spacing with one copy per line and no gap', () => {
      const source = preview(withRepeat(repeatOf([paragraph('card', 'items[].description')])))
      expect(source).toContain('  columns: (1fr,),\n  gutter: 1.2em,\n')
      expect(source).toContain('  let printed-rows = rows("items").enumerate()\n  if printed-rows.len() > 0 [#grid(')
   })

   it('numbers the items only when the template reads the number', () => {
      const numbered = preview(withRepeat(repeatOf([paragraph('card', 'items[].#')])))
      expect(numbered).toContain('..for (row-number, (row-index, row)) in printed-rows.enumerate(start: 1) {(')
      expect(numbered).toContain('#str(row-number)')
   })

   it('gives each copy its item background and the same inset, and the item looks to every leaf', () => {
      const repeat = repeatOf([paragraph('card', 'items[].description')], {
         itemRules: { styles: [styleRule(compare('items[].amount', 'greater', 100), { background: '#f6f1e4', bold: true }, 'large')] },
      })
      const source = preview(withRepeat(repeat))
      expect(source).toContain('[#block(breakable: false, width: 100%, inset: 2.5mm, radius: 2pt, ..if large(row) { (fill: rgb("#f6f1e4")) })[#when(large(row), bold: true)[#field("description", from: row)]]')
      expect(preview(withRepeat(repeatOf([paragraph('card')])))).toContain('[#block(breakable: false, width: 100%)[Text]')
   })

   it('tests a rule of its template on the item, and its own rules on the document', () => {
      const repeat = repeatOf([{ ...paragraph('card', 'items[].description'), rules: visibility('showWhen', compare('items[].amount', 'greater', 100), 'large') }], {
         rules: visibility('showWhen', compare('client.name', 'present'), 'named'),
      })
      const source = preview(withRepeat(repeat))
      expect(source).toContain('#if named [#{\n')
      expect(source).toContain('#if large(row) [#field("description", from: row)]')
   })

   it('reads the item in the static cells of a table in its template', () => {
      const table: BlockNode = { kind: 'block', id: 'card-table', type: 'table', richHeaders: [[{ text: 'Name' }]], richRows: [[[{ text: '￼', field: 'items[].description' }]]] }
      expect(preview(withRepeat(repeatOf([table])))).toContain('[#field("description", from: row)]')
   })

   it('keeps an empty template as one blank line under its anchor, and writes nothing without an array', () => {
      const empty = preview(withRepeat(repeatOf([])))
      expect(empty).not.toContain('printed-rows')
      expect(empty).toContain('<blk-cards>')
      const unchosen: RepeatNode = { kind: 'repeat', id: 'cards', body: [paragraph('card', 'items[].description')] }
      const bundle = emitTypstDocument(withRepeat(unchosen), TEST_ENVELOPE, previewEmitOptions(() => null))
      expect(nodeTable(bundle.sourceMap).some(row => row.id === 'cards' || row.id === 'card')).toBe(false)
   })

   it('writes its template once in a document without a Press', () => {
      const document = { ...withRepeat(repeatOf([paragraph('card')])), press: undefined }
      const source = preview(document)
      expect(source).not.toContain('printed-rows')
      expect(source).toContain('\n\nText\n')
   })

   it('marks its node table row as a repeat', () => {
      const bundle = emitTypstDocument(fixture, TEST_ENVELOPE, previewEmitOptions(() => null))
      const rows = nodeTable(bundle.sourceMap)
      expect(rows.filter(row => row.repeat === true).map(row => row.id)).toEqual(['cards', 'papers'])
      expect(rows.find(row => row.id === 'card-name')?.repeat).toBeUndefined()
   })
})

describe('a repeated grid row', () => {
   const fixture = buildRepeatFixture()

   it('binds the copy label once per item and sets it on an unbreakable block in every cell', () => {
      expect(preview(fixture)).toContain([
         '  ..for (row-number, (row-index, row)) in printed-rows.enumerate(start: 1) {',
         '    let row-copy = label("rep-papers-" + str(row-index))',
         '    (',
         '      [#block(breakable: false)[#str(row-number)]#row-copy],',
         '      [#block(breakable: false)[#field("description", from: row)]#row-copy],',
         '    )',
         '  },',
      ].join('\n'))
   })

   it('writes each cell in its block without a label in an export', () => {
      const source = exported(fixture)
      expect(source).toContain('  ..for (row-number, row) in printed-rows.enumerate(start: 1) {\n    (\n      [#block(breakable: false)[#str(row-number)]],\n')
      expect(source).not.toContain('row-copy')
   })

   it('keeps the blank line of an empty cell in an `auto` column to its glyph, and full width elsewhere', () => {
      const grid = fixture.flow.find(node => node.kind === 'grid' && node.id === 'papers')
      if (grid?.kind !== 'grid') throw new Error('the fixture holds the papers grid')
      const emptied = { ...grid, cells: grid.cells.map(cell => ({ ...cell, body: [] })) }
      const source = preview(withRepeat(emptied))
      expect(source).toContain('[#block(breakable: false)[#hide[#block[X#metadata(none)] <blk-paper-number>]]#row-copy]')
      expect(source).toContain('[#block(breakable: false)[#hide[#block(width: 100%)[X#metadata(none)] <blk-paper-name>]]#row-copy]')
   })

   it('fills each cell with the item background after the cell\'s own fill', () => {
      const grid = fixture.flow.find(node => node.kind === 'grid' && node.id === 'papers')
      if (grid?.kind !== 'grid') throw new Error('the fixture holds the papers grid')
      const filled = {
         ...grid,
         cells: grid.cells.map((cell, index) => (index === 0 ? { ...cell, fill: '#ffffff', align: 'right' as const } : cell)),
         repeat: { array: 'items', itemRules: { styles: [styleRule(compare('items[].amount', 'greater', 100), { background: '#eef1f0' }, 'large')] } },
      }
      expect(preview(withRepeat(filled))).toContain('grid.cell(fill: rgb("#ffffff"), ..if large(row) { (fill: rgb("#eef1f0")) }, align: right)[#block(breakable: false)[')
   })
})

describe('a flow item of a template', () => {
   const badge: FlowNode = { kind: 'placed', id: 'badge', dx: { unit: 'mm', value: 4 }, dy: { unit: 'mm', value: -2 }, body: [paragraph('badge-text')] }

   it('leaves its marker in each copy, its body boxed under the copy label in the preview', () => {
      const document = withRepeat(repeatOf([badge, paragraph('card-name', 'items[].description')]))
      const source = preview(document)
      expect(source).toContain('#flow-item-marker(left, dx: 4mm, dy: -2mm)[#box[#box[Text] <place-badge>]#label("rep-cards-" + str(row-index))]')
      expect(exported(document)).toContain('#flow-item-marker(left, dx: 4mm, dy: -2mm)[#box[Text]]')
      expect(exported(document)).not.toContain('label(')
   })

   it('carries the row label bound for the item in a cell of a repeated grid row', () => {
      const fixture = buildRepeatFixture()
      const grid = fixture.flow.find(node => node.kind === 'grid' && node.id === 'papers')
      if (grid?.kind !== 'grid') throw new Error('the fixture holds the papers grid')
      const withBadge = { ...grid, cells: grid.cells.map((cell, index) => (index === 1 ? { ...cell, body: [badge, ...cell.body] } : cell)) }
      const source = preview(withRepeat(withBadge))
      expect(source).toContain('] <place-badge>]#row-copy]')
   })

   it('keeps the plain form inside a placed item of the template', () => {
      const frame: FlowNode = { kind: 'placed', id: 'frame', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [badge, paragraph('frame-text')] }
      const source = preview(withRepeat(repeatOf([frame, paragraph('card-name')])))
      expect(source).toContain('#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 4mm, dy: -2mm)[#box[Text] <place-badge>]]')
      expect(source.match(/#label\("rep-cards-"/g)?.length).toBe(2)
   })
})

describe('a table printing a tree', () => {
   function tableRow(document: TypstDocument) {
      return nodeTable(emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null)).sourceMap).find(row => row.id === TREE_TABLE_ID)
   }

   it('marks its node table row as a repeat, its lines being its copies; a range that walks no tree is not marked', () => {
      const tree = buildTreeInvoiceDocument({ sceneRules: true })
      expect(tableRow(tree)?.repeat).toBe(true)
      const flat: TypstDocument = {
         ...tree,
         flow: tree.flow.map(node => (node.id === TREE_TABLE_ID && node.kind === 'block' ? { ...node, rowBindings: node.rowBindings?.map(withoutTree) } : node)),
      }
      expect(tableRow(flat)).toBeDefined()
      expect(tableRow(flat)?.repeat).toBeUndefined()
   })
})
