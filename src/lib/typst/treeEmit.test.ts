import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { buildTreeInvoiceDocument, TREE_TABLE_ID, treeInvoiceEnvelope } from './pressGate/invoiceTreeDocument'
import { breakableOutline, breakableShown, chipExpression, repeatLoopHead, repeatScope, testScope, treeCopyLabel, treeLoopOf, treeNumberCall } from './pressEmit'
import { conditionIdentifier } from './ruleEmit'
import { templateNumbersItems } from './model/itemNumbering'
import { outlineText } from './model/ruleEvaluation'
import { compare, visibility } from './model/fixtures'
import { treeIndentColumn } from './model/treeBinding'
import type { InlineContent } from '../../types'
import type { BlockNode, FlowNode, NumberingRules, TableRowBinding, TreeNumbering, TypstDocument } from './model/types'

// The tree range's emitter (TR3) below the golden folders (treeGate.test.ts): the loop head, the scope it gives
// chips and rules, the copy label, the indented column, the separators between lines, and the built-in fields of a
// flat repeat.

const CHIP = '\u{FFFC}'

function chip(path: string): InlineContent {
   return [{ text: CHIP, field: path }]
}

function treeTable(document: TypstDocument): BlockNode {
   const table = document.flow.find(node => node.id === TREE_TABLE_ID)
   if (table?.kind !== 'block') throw new Error('the tree table')
   return table
}

function withTable(document: TypstDocument, change: (table: BlockNode) => BlockNode): TypstDocument {
   const table = treeTable(document)
   return { ...document, flow: document.flow.map(node => (node === table ? change(table) : node)) }
}

function previewMain(document: TypstDocument): string {
   return emitTypstDocument(document, treeInvoiceEnvelope(), previewEmitOptions(() => null)).main
}

const PRESS = buildTreeInvoiceDocument().press
if (PRESS === undefined) throw new Error('the invoice has a Press')

/** Three levels: I., then I-a, then no number, and no number below them either. */
const RULES: NumberingRules = { levels: [{ style: 'upperRoman', after: '.' }, { style: 'lowerAlpha', parents: true }, { style: 'none' }], deeper: 'none', join: '-' }

describe('the loop of a tree range', () => {
   const tree = treeLoopOf('lines', 'lines[].sub_lines', undefined)

   it('is a tree only when nested names a field directly under the repeated items', () => {
      expect(tree).toEqual({ child: 'sub_lines', numbering: 'numbers' })
      expect(treeLoopOf('lines', 'lines[].sub_lines', 'letters')).toEqual({ child: 'sub_lines', numbering: 'letters' })
      expect(treeLoopOf('lines', undefined, 'letters')).toBeUndefined()
      expect(treeLoopOf('lines', 'items[].sub_lines', undefined)).toBeUndefined()
      expect(treeLoopOf('lines', 'lines[].#', undefined)).toBeUndefined()
   })

   it('walks the entries tree-rows gives, the filter written on the item and its depth, and binds the line from each', () => {
      const scope = repeatScope('lines', 0, tree)
      expect(repeatLoopHead(scope, { test: 'billed(item)', mode: 'showWhen' }, { numbered: false, indexed: false })).toEqual({
         printed:   'tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => billed(item))',
         binding:   'entry',
         numbering: '',
         prelude:   [
            'let row = entry.line',
            'let row-number = entry.number.last()',
            'let row-level = entry.depth + 1',
            'let row-outline = numbering("1.1.1", ..entry.number)',
         ],
         anyPrinted: 'rows("lines").any(item => ((item, depth) => billed(item))(item, 0))',
      })
      const inner = repeatScope('lines', 1, { child: 'sub_lines', numbering: 'letters' })
      expect(repeatLoopHead(inner, null, { numbered: true, indexed: true })).toMatchObject({
         printed: 'tree-rows(rows("lines"), key: "sub_lines")',
         binding: 'entry-2',
      })
      expect(repeatLoopHead(inner, null, { numbered: true, indexed: true }).prelude).toContain('let row-2-outline = numbering("1.a.i", ..entry-2.number)')
   })

   it('labels a line by its path, after the indices of the items around the table', () => {
      expect(treeCopyLabel('lines-table', 0)).toBe('label("rep-lines-table-" + entry.path.map(str).join("."))')
      expect(treeCopyLabel('lines-table', 1)).toBe('label("rep-lines-table-" + str(row-index) + "." + entry-2.path.map(str).join("."))')
   })

   it('gives rules the level from the depth while filtering, and the bound names after', () => {
      const scope = repeatScope('lines', 0, tree)
      expect(testScope(scope, true)).toEqual({ array: 'lines', item: 'item', number: null, level: 'depth + 1', outline: null })
      expect(testScope(scope)).toEqual({ array: 'lines', item: 'row', number: 'row-number', level: 'row-level', outline: 'row-outline' })
      const flat = repeatScope('lines')
      expect(testScope(flat, true)).toEqual({ array: 'lines', item: 'item', number: null, level: '1', outline: null })
      expect(testScope(flat)).toEqual({ array: 'lines', item: 'row', number: 'row-number', level: '1', outline: 'str(row-number)' })
      expect(testScope(null)).toEqual({ array: null, item: 'row', number: 'row-number', level: null, outline: null })
   })

   it('prints the number, the level and the outline, in a tree and in a flat repeat (level 1, outline the number)', () => {
      const scope = repeatScope('lines', 0, tree)
      expect(chipExpression(PRESS, 'lines[].#', scope)).toBe('str(row-number)')
      expect(chipExpression(PRESS, 'lines[].#level', scope)).toBe('str(row-level)')
      expect(chipExpression(PRESS, 'lines[].#outline', scope)).toBe(breakableOutline('row-outline', 'row-level'))
      const flat = repeatScope('lines')
      expect(chipExpression(PRESS, 'lines[].#level', flat)).toBe('"1"')
      expect(chipExpression(PRESS, 'lines[].#outline', flat)).toBe('str(row-number)')
      expect(chipExpression(PRESS, 'lines[].#level', null)).toBeNull()
   })

   it('binds the outline as it prints, and the decimal path beside it for any numbering but numbers', () => {
      const prelude = (numbering: TreeNumbering): readonly string[] => repeatLoopHead(repeatScope('lines', 0, { child: 'sub_lines', numbering }), null, { numbered: true, indexed: false }).prelude ?? []
      expect(prelude('numbers').slice(3)).toEqual(['let row-outline = numbering("1.1.1", ..entry.number)'])
      expect(prelude('letters').slice(3)).toEqual([
         'let row-outline = numbering("1.a.i", ..entry.number)',
         'let row-outline-path = numbering("1.1.1", ..entry.number)',
      ])
      expect(prelude(RULES).slice(3)).toEqual([
         'let row-outline = tree-number(entry.number, ((style: "I", parents: false, before: "", after: "."), (style: "a", parents: true, before: "", after: ""), '
            + '(style: "", parents: false, before: "", after: ""),), join: "-", deeper: false)',
         'let row-outline-path = numbering("1.1.1", ..entry.number)',
      ])
      const inner = repeatLoopHead(repeatScope('lines', 1, { child: 'sub_lines', numbering: RULES }), null, { numbered: true, indexed: false }).prelude ?? []
      expect(inner).toContain('let row-2-outline-path = numbering("1.1.1", ..entry-2.number)')
   })

   it('writes one dictionary per level, every key, and each text as an escaped string', () => {
      const hostile: NumberingRules = { levels: [{ style: 'upperAlpha', before: 'a"b\\c\n#x', after: ']) + "' }] }
      expect(treeNumberCall('entry.number', hostile)).toBe(
         'tree-number(entry.number, ((style: "A", parents: false, before: "a\\"b\\\\c\\n#x", after: "]) + \\""),), join: ".", deeper: true)',
      )
   })

   it('gives rules the decimal path in a tree not numbered by it', () => {
      expect(testScope(repeatScope('lines', 0, { child: 'sub_lines', numbering: 'letters' })).outline).toBe('row-outline-path')
      expect(testScope(repeatScope('lines', 0, { child: 'sub_lines', numbering: RULES })).outline).toBe('row-outline-path')
      expect(testScope(repeatScope('lines', 0, { child: 'sub_lines', numbering: RULES }), true).outline).toBeNull()
   })

   it('prints a preset outline with a break after each dot, and an outline by rules with the breaks it carries', () => {
      expect(chipExpression(PRESS, 'lines[].#outline', repeatScope('lines', 0, { child: 'sub_lines', numbering: 'letters' }))).toBe(breakableOutline('row-outline', 'row-level'))
      expect(chipExpression(PRESS, 'lines[].#outline', repeatScope('lines', 0, { child: 'sub_lines', numbering: RULES }))).toBe(breakableShown('row-outline'))
      expect(breakableShown('row-outline')).toBe(
         '{ if row-outline.replace("\\u{200b}", "").clusters().len() > 36 { box(width: 60mm, row-outline) } else { row-outline } }',
      )
   })

   it('keeps its names away from a condition', () => {
      for (const name of ['tree-rows', 'entry', 'depth', 'level', 'outline', 'row-level', 'row-outline', 'numbering', 'pad', 'row-outline-path', 'tree-number']) {
         expect(conditionIdentifier(name)).toBe(`${name}-rule`)
      }
   })
})

describe('the outline the twin writes', () => {
   it('writes roman numerals past 3999 as Typst does: an overline per letter, 4000 the one pair', () => {
      const overline = '̅'
      expect(outlineText([1, 1, 3999], 'letters')).toBe('1.a.mmmcmxcix')
      expect(outlineText([1, 1, 4001], 'letters')).toBe(`1.a.i${overline}v${overline}i`)
      expect(outlineText([1, 1, 9999], 'letters')).toBe(`1.a.v${overline}i${overline}v${overline}cmxcix`)
      expect(outlineText([1, 1, 40000], 'letters')).toBe(`1.a.${`x${overline}`.repeat(4)}`)
      expect(outlineText([1, 1, 2500000], 'letters')).toBe(`1.a.m${overline}m${overline}d${overline}`)
   })
})

describe('the indented column', () => {
   const binding: TableRowBinding = { row: 0, repeat: 'lines', nested: 'lines[].sub_lines' }
   const label = chip('lines[].label')

   it('is the first column not holding only numbering chips', () => {
      expect(treeIndentColumn(binding, [[chip('lines[].#outline'), label]], 2)).toBe(1)
      expect(treeIndentColumn(binding, [[[...chip('lines[].#'), { text: ' ' }, ...chip('lines[].#level')], label]], 2)).toBe(1)
      expect(treeIndentColumn(binding, [[label, chip('lines[].#outline')]], 2)).toBe(0)
      expect(treeIndentColumn(binding, [[[{ text: 'No. ' }, ...chip('lines[].#')], label]], 2)).toBe(0)
      expect(treeIndentColumn(binding, [[[], label]], 2)).toBe(0)
   })

   it('reads every row of the range, a blank cell under a numbering chip still numbering', () => {
      const twoRows: TableRowBinding = { ...binding, rowCount: 2 }
      expect(treeIndentColumn(twoRows, [[chip('lines[].#outline'), label], [[], chip('lines[].qty')]], 2)).toBe(1)
      expect(treeIndentColumn(twoRows, [[chip('lines[].#outline'), label], [chip('lines[].qty'), []]], 2)).toBe(0)
   })

   it('is the binding\'s own when it names one inside the table, and column 0 when every column numbers', () => {
      expect(treeIndentColumn({ ...binding, indentColumn: 0 }, [[chip('lines[].#outline'), label]], 2)).toBe(0)
      expect(treeIndentColumn({ ...binding, indentColumn: 5 }, [[chip('lines[].#outline'), label]], 2)).toBe(1)
      expect(treeIndentColumn(binding, [[chip('lines[].#outline')]], 1)).toBe(0)
   })
})

describe('a tree table', () => {
   it('indents the column the binding names, by its own step', () => {
      const document = withTable(buildTreeInvoiceDocument(), table => ({
         ...table, rowBindings: table.rowBindings?.map(binding => ({ ...binding, indentColumn: 3, indent: { unit: 'em', value: 1.5 } })),
      }))
      const main = previewMain(document)
      expect(main).toContain('#pad(left: calc.min(entry.depth, 5) * 1.5em)[#field("total", from: row, format: "amount")]')
      expect(main.match(/#pad\(/g)).toHaveLength(1)
   })

   it('writes its separator before every line but the first: a sub-line follows its parent', () => {
      const document = withTable(buildTreeInvoiceDocument(), table => ({
         ...table, lines: 'custom', lineEdges: [{ axis: 'horizontal', line: 'between', column: 0, weight: 'thin', color: 'rule' }],
      }))
      expect(previewMain(document)).toContain('\n    ..if entry.depth > 0 or row-number > 1 {(table.hline(')
   })

   it('writes no copy label and no helper in a source that leaves the app, and only the helper a tree needs', () => {
      const document = buildTreeInvoiceDocument()
      const exported = emitTypstDocument(document, treeInvoiceEnvelope())
      expect(exported.main).not.toContain('row-copy')
      expect(exported.main).toContain('table.cell(breakable: false)[#' + breakableOutline('row-outline', 'row-level') + ']')
      expect(exported.main).toContain('table.cell(breakable: false)[#pad(left: calc.min(entry.depth, 5) * 5mm)[#field("label", from: row)]]')
   })

   it('writes the numbering helper once for every table numbered by rules, and only then', () => {
      const numbered = withTable(buildTreeInvoiceDocument(), table => ({ ...table, rowBindings: table.rowBindings?.map(binding => ({ ...binding, numbering: RULES })) }))
      const twice: TypstDocument = { ...numbered, flow: [...numbered.flow, { ...treeTable(numbered), id: 'second-tree' }] }
      for (const document of [numbered, twice]) {
         const exported = emitTypstDocument(document, treeInvoiceEnvelope()).main
         expect(exported.match(/#let tree-number\(/g)).toHaveLength(1)
      }
      expect(emitTypstDocument(twice, treeInvoiceEnvelope()).main.match(/let row-outline = tree-number\(/g)).toHaveLength(2)
      const lettered = withTable(buildTreeInvoiceDocument(), table => ({ ...table, rowBindings: table.rowBindings?.map(binding => ({ ...binding, numbering: 'letters' as const })) }))
      expect(emitTypstDocument(lettered, treeInvoiceEnvelope()).main).not.toContain('tree-number')
   })

   it('inside a Repeat, labels its lines after the Repeat\'s item', () => {
      const document = buildTreeInvoiceDocument()
      const table = treeTable(document)
      const repeat: FlowNode = { kind: 'repeat', id: 'copies', array: 'lines', body: [table] }
      const main = previewMain({ ...document, flow: [repeat] })
      expect(main).toContain('..for entry-2 in tree-rows(rows("lines"), key: "sub_lines", keep: true) {')
      expect(main).toContain(`let row-2-copy = label("rep-${TREE_TABLE_ID}-" + str(row-index) + "." + entry-2.path.map(str).join("."))`)
   })
})

describe('the page-break keeps of a tree table', () => {
   function withKeeps(document: TypstDocument, keeps: TableRowBinding['keeps'], change: (table: BlockNode) => Partial<BlockNode> = () => ({})): TypstDocument {
      return withTable(document, table => ({ ...table, ...change(table), rowBindings: table.rowBindings?.map(binding => ({ ...binding, keeps })) }))
   }

   it('moves a partial line past the keep column, and a line from the left edge not at all', () => {
      const edges: NonNullable<BlockNode['lineEdges']> = [
         { axis: 'horizontal', line: 'between', column: 1, weight: 'thin', color: 'rule' },
         { axis: 'horizontal', line: 'between', column: 2, weight: 'thin', color: 'rule' },
         { axis: 'horizontal', line: 'top', column: 0, weight: 'thick', color: 'text' },
         { axis: 'horizontal', line: 'top', column: 1, weight: 'thick', color: 'text' },
         { axis: 'vertical', boundary: 1, row: 0, weight: 'thin', color: 'accent' },
      ]
      const lined = (keeps: TableRowBinding['keeps']): string => previewMain(withKeeps(buildTreeInvoiceDocument(), keeps, () => ({ lines: 'custom', lineEdges: edges })))
      const kept = lined(undefined)
      expect(kept).toContain('{(table.hline(start: 2, end: 4, stroke: 0.5pt + table-rule),)},')
      expect(kept).toContain('  table.hline(end: 3, stroke: 2pt + table-ink),')
      expect(kept).toContain('table.cell(breakable: false, stroke: (left: 0.5pt + accent))[#block[#pad(')
      const plain = lined({ withFirstChild: false })
      expect(plain).toContain('{(table.hline(start: 1, end: 3, stroke: 0.5pt + table-rule),)},')
      expect(plain).toContain('  table.hline(end: 2, stroke: 2pt + table-ink),')
   })

   it('spans a line of two rows in the keep run, and repeats an open line\'s two rows under one keep cell', () => {
      const twoRows = (keeps: TableRowBinding['keeps']): string => previewMain(withTable(buildTreeInvoiceDocument(), table => ({
         ...table,
         richRows: [...(table.richRows ?? []), [[], chip('lines[].qty'), [], []]],
         rowBindings: table.rowBindings?.map(binding => ({ ...binding, rowCount: 2, ...(keeps === undefined ? {} : { keeps }) })),
      })))
      const kept = twoRows(undefined)
      expect(kept).toContain('tree-rows(rows("lines"), key: "sub_lines", keep: true, height: 2) {')
      expect(kept.match(/\.\.tree-keep\(entry\),/g)).toHaveLength(1)
      const open = twoRows({ repeatOpen: true })
      expect(open).toContain('{(table.header(level: entry.depth + 2, table.cell(rowspan: 2, stroke: none)[], ..row-cells),)} else {tree-keep(entry) + row-cells},')
      expect(open).toContain('row-open + "/5")[#pad(')
      expect(open).toContain('row-open + "/7", repeat: none)')
   })

   it('binds the indices of a Repeat around a tree with open rows in the export too, for the markers\' keys', () => {
      const document = withKeeps(buildTreeInvoiceDocument(), { repeatOpen: true })
      const repeat: FlowNode = { kind: 'repeat', id: 'copies', array: 'lines', body: [treeTable(document)] }
      const exported = emitTypstDocument({ ...document, flow: [repeat] }, treeInvoiceEnvelope()).main
      expect(exported).toContain(`let row-2-open = "tree-open-${TREE_TABLE_ID}-" + str(row-index) + "." + entry-2.path.map(str).join(".")`)
      expect(exported).toContain('let printed-rows = rows("lines").enumerate()')
      expect(exported).not.toContain('row-2-copy')
      const closed = emitTypstDocument({ ...document, flow: [{ ...repeat, body: [treeTable(buildTreeInvoiceDocument())] }] }, treeInvoiceEnvelope()).main
      expect(closed).not.toContain('row-index')
   })

   it('keeps no row after the tree that is not a plain row', () => {
      const document = withTable(buildTreeInvoiceDocument({ sweep: true }), table => ({
         ...table,
         rowBindings: [...(table.rowBindings ?? []), { row: 1, rules: visibility('hideWhen', compare('invoice.number', 'isFalse')) }],
      }))
      const main = previewMain(document)
      expect(main).not.toContain('keep-last')
      expect(main).toContain('..if not ')
   })
})

describe('a flat repeat reading the built-in fields of a tree', () => {
   it('numbers its items for a chip on the level or the outline', () => {
      const body: FlowNode[] = [{ kind: 'block', id: 'level', type: 'p', richText: chip('lines[].#level') }]
      expect(templateNumbersItems(body, { array: 'lines' })).toBe(true)
      expect(templateNumbersItems([{ kind: 'block', id: 'outline', type: 'p', richText: chip('lines[].#outline') }], { array: 'lines' })).toBe(true)
      expect(templateNumbersItems([{ kind: 'block', id: 'label', type: 'p', richText: chip('lines[].label') }], { array: 'lines' })).toBe(false)
   })
})
