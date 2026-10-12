import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { buildPressFixture } from './model/fixtures'
import { setTableHeaderRow, tableAt } from './model/bindingOperations'
import { editTableLineEdges, setTableLines } from './model/tableLines'
import { PROBE_STROKE } from './tableLinesEmit'
import type { BlockNode, LeafBlock, TableEdgePosition, TableLineEdge, TypstDocument } from './model/types'

// A table's lines as the emitter writes them: the four presets as one stroke plus the header rule, custom edges as
// lines in the cell stream and strokes on cells, and the preview's probes, which no export carries.

const HEADERS = [[{ text: 'A' }], [{ text: 'B' }], [{ text: 'C' }]]
const ROWS = [[[{ text: 'a1' }], [{ text: 'b1' }], [{ text: 'c1' }]], [[{ text: 'a2' }], [{ text: 'b2' }], [{ text: 'c2' }]]]

function tableDocument(fields: Partial<LeafBlock> = {}): TypstDocument {
   return flowDocument([leaf('grid', 'table', { richHeaders: HEADERS, richRows: ROWS, ...fields })])
}

function tableSource(document: TypstDocument, probes = false): string {
   const main = emitTypstDocument(document, TEST_ENVELOPE, probes ? previewEmitOptions(() => null) : { layout: 'standalone' }).main
   const start = main.indexOf('#table(')
   return main.slice(start, main.indexOf('\n)', start) + 2)
}

const thin = (position: TableEdgePosition): TableLineEdge => ({ ...position, weight: 'thin', color: 'rule' })

describe('table lines, presets', () => {
   it('writes Rows for a table without a lines value: a rule under each row, the header rule inside the header', () => {
      expect(tableSource(tableDocument())).toBe([
         '#table(',
         '  columns: (1fr, 1fr, 1fr),',
         '  stroke: (rest: none, bottom: 0.5pt + table-rule),',
         '  table.header([A], [B], [C], table.hline(stroke: 1pt + table-ink)),',
         '  [a1], [b1], [c1],',
         '  [a2], [b2], [c2],',
         ')',
      ].join('\n'))
   })

   it('writes All lines, Header only and None as one stroke each, the header rule where a header prints', () => {
      expect(tableSource(tableDocument({ lines: 'all' }))).toContain('  stroke: 0.5pt + table-rule,\n  table.header([A], [B], [C], table.hline(stroke: 1pt + table-ink)),')
      expect(tableSource(tableDocument({ lines: 'header' }))).toContain('  stroke: none,\n  table.header([A], [B], [C], table.hline(stroke: 1pt + table-ink)),')
      expect(tableSource(tableDocument({ lines: 'none' }))).toContain('  stroke: none,\n  table.header([A], [B], [C]),')
   })

   it('prints nothing for Header only on a table without a header, and no header rule for Rows or All lines', () => {
      const headerless = (lines?: 'all' | 'header'): string => tableSource(tableDocument({ richHeaders: [], ...(lines === undefined ? {} : { lines }) }))
      expect(headerless('header')).toBe('#table(\n  columns: (1fr, 1fr, 1fr),\n  stroke: none,\n  [a1], [b1], [c1],\n  [a2], [b2], [c2],\n)')
      expect(headerless()).not.toContain('table.hline')
      expect(headerless('all')).toContain('  stroke: 0.5pt + table-rule,\n  [a1]')
   })

   it('binds the rule colors in the template module, mixed from the text color and the page fill', () => {
      const light = emitTypstDocument(tableDocument(), TEST_ENVELOPE, { layout: 'standalone' }).main
      expect(light).toContain('#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)\n#let table-ink = rgb("#374151")\n')
      const dark = emitTypstDocument(tableDocument(), { ...TEST_ENVELOPE, docTheme: 'dark' }, { layout: 'standalone' }).main
      expect(dark).toContain('#let table-rule = color.mix((rgb("#c9d1d9"), 20%), (rgb("#161b22"), 80%), space: rgb)')
      const project = emitTypstDocument(tableDocument(), TEST_ENVELOPE, projectEmitOptions(() => null))
      expect(project.sideFiles.find(file => file.path === '/template.typ')?.text).toContain('#let table-ink = rgb("#374151")')
      expect(emitTypstDocument(flowDocument([leaf('p', 'p', { richText: [{ text: 'x' }] })]), TEST_ENVELOPE).main).not.toContain('table-rule')
   })
})

describe('table lines, probes', () => {
   it('adds transparent strokes in the preview where a preset prints no line, never on a row top under Rows', () => {
      expect(tableSource(tableDocument(), true)).toContain(`  stroke: (rest: none, left: ${PROBE_STROKE}, right: ${PROBE_STROKE}, bottom: 0.5pt + table-rule),`)
      for (const lines of ['header', 'none', 'custom'] as const) expect(tableSource(tableDocument({ lines }), true)).toContain(`  stroke: ${PROBE_STROKE},`)
      expect(tableSource(tableDocument({ lines: 'all' }), true)).toContain('  stroke: 0.5pt + table-rule,')
   })

   it('never writes a probe into the PDF source, the Single .typ or the standalone layout', () => {
      for (const lines of [undefined, 'all', 'header', 'none', 'custom'] as const) {
         const document = tableDocument(lines === undefined ? {} : { lines })
         const pdf = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))
         expect([pdf.main, ...pdf.sideFiles.map(file => file.text)].join('\n')).not.toContain(PROBE_STROKE)
         expect(typstDocumentSource(document, TEST_ENVELOPE)).not.toContain(PROBE_STROKE)
      }
      const preview = emitTypstDocument(tableDocument(), TEST_ENVELOPE, previewEmitOptions(() => null))
      expect(preview.main).toContain(PROBE_STROKE)
   })
})

describe('table lines, custom', () => {
   it('writes the top edge before the header, the header bottom inside it, runs of one style as one line', () => {
      const edges: TableLineEdge[] = [
         { axis: 'horizontal', line: 'top', column: 0, weight: 'thick', color: 'accent' },
         { axis: 'horizontal', line: 'top', column: 1, weight: 'thick', color: 'accent' },
         { axis: 'horizontal', line: 'top', column: 2, weight: 'thin', color: 'rule' },
         { axis: 'horizontal', line: 'head', column: 1, weight: 'medium', color: 'text' },
         thin({ axis: 'horizontal', line: 1, column: 1 }),
         thin({ axis: 'horizontal', line: 1, column: 2 }),
         { axis: 'horizontal', line: 2, column: 0, weight: 'thick', color: 'custom', hex: '#b5673f' },
      ]
      expect(tableSource(tableDocument({ lines: 'custom', lineEdges: edges }))).toBe([
         '#table(',
         '  columns: (1fr, 1fr, 1fr),',
         '  stroke: none,',
         '  table.hline(end: 2, stroke: 2pt + accent),',
         '  table.hline(start: 2, stroke: 0.5pt + table-rule),',
         '  table.header([A], [B], [C], table.hline(start: 1, end: 2, stroke: 1pt + table-ink)),',
         '  [a1], [b1], [c1],',
         '  table.hline(start: 1, stroke: 0.5pt + table-rule),',
         '  [a2], [b2], [c2],',
         '  table.hline(end: 1, stroke: 2pt + rgb("#b5673f")),',
         ')',
      ].join('\n'))
   })

   it('writes a vertical edge as a stroke on the cells of its row, the right edge on the last cell', () => {
      const edges: TableLineEdge[] = [
         thin({ axis: 'vertical', boundary: 1, row: 'header' }),
         thin({ axis: 'vertical', boundary: 3, row: 0 }),
         { axis: 'vertical', boundary: 2, row: 0, weight: 'medium', color: 'text' },
      ]
      const source = tableSource(tableDocument({ lines: 'custom', lineEdges: edges }))
      expect(source).toContain('  table.header([A], table.cell(stroke: (left: 0.5pt + table-rule))[B], [C]),')
      expect(source).toContain('  [a1], [b1], table.cell(stroke: (left: 1pt + table-ink, right: 0.5pt + table-rule))[c1],\n  [a2], [b2], [c2],')
   })

   it('prints the edges of a repeated range per item inside the loop, its edges around it once, and a separator between items', () => {
      const document = buildPressFixture()
      const custom = setTableLines(document, 'items-table', 'custom').result.document
      const table = tableAt(custom, 'items-table') as BlockNode
      const edited = editTableLineEdges(custom, table.id, [
         { axis: 'horizontal', line: 'between', column: 0, weight: 'thin', color: 'accent' },
         { axis: 'horizontal', line: 1, column: 2, weight: 'thick', color: 'text' },
         thin({ axis: 'vertical', boundary: 1, row: 0 }),
      ], [{ axis: 'horizontal', line: 1, column: 0 }, { axis: 'horizontal', line: 1, column: 1 }]).document
      const source = tableSource(edited)
      expect(source).toContain([
         '  stroke: none,',
         '  table.header([\\#], [D\u00e9signation], [Montant], table.hline(stroke: 1pt + table-ink)),',
         '  ..for (row-number, row) in rows("items").enumerate(start: 1) {(',
         '    ..if row-number > 1 {(table.hline(end: 1, stroke: 0.5pt + accent), table.hline(start: 1, stroke: 0.5pt + table-rule),)},',
         '    table.cell(breakable: false)[#str(row-number)],',
         '    table.cell(breakable: false, stroke: (left: 0.5pt + table-rule))[#field("description", from: row)],',
         '    table.cell(breakable: false)[#field("amount", from: row, format: "money", currency: "EUR")],',
         '  )},',
         '  table.hline(start: 2, stroke: 2pt + table-ink),',
         '  [], [Total], [#field("total", format: "money", currency: "EUR")],',
         '  table.hline(stroke: 0.5pt + table-rule),',
         ')',
      ].join('\n'))
   })

   it('enumerates the items for a separator even when nothing else reads the row number', () => {
      const document = buildPressFixture()
      const table = document.flow[2] as BlockNode
      const unnumbered: TypstDocument = { ...document, flow: document.flow.map(node => (node === table ? { ...table, richRows: [[[], [], []], ...(table.richRows ?? []).slice(1)] } : node)) }
      expect(tableSource(unnumbered)).toContain('..for row in rows("items") {(')
      const custom = setTableLines(unnumbered, 'items-table', 'custom').result.document
      expect(tableSource(custom)).toContain('..for (row-number, row) in rows("items").enumerate(start: 1) {(\n    ..if row-number > 1 {(table.hline(stroke: 0.5pt + table-rule),)},')
   })
})

describe('a table whose header row is turned off', () => {
   it('prints no header and no header rule, its header cells still giving the column count', () => {
      expect(tableSource(tableDocument({ headerRow: false, richRows: [[[{ text: 'a1' }]]] }))).toBe([
         '#table(',
         '  columns: (1fr, 1fr, 1fr),',
         '  stroke: (rest: none, bottom: 0.5pt + table-rule),',
         '  [a1], [], [],',
         ')',
      ].join('\n'))
      expect(tableSource(tableDocument({ headerRow: false, lines: 'all' }))).toContain('  stroke: 0.5pt + table-rule,\n  [a1], [b1], [c1],')
      expect(tableSource(tableDocument({ headerRow: false, lines: 'header' }))).toContain('  stroke: none,\n  [a1], [b1], [c1],')
   })

   it('keeps the custom lines its header owned out of print until it comes back', () => {
      const edges = [thin({ axis: 'horizontal', line: 'head', column: 0 }), thin({ axis: 'vertical', boundary: 0, row: 'header' }), thin({ axis: 'horizontal', line: 1, column: 0 })]
      const source = tableSource(tableDocument({ headerRow: false, lines: 'custom', lineEdges: edges }))
      expect(source).not.toContain('table.header')
      expect(source.match(/table\.hline/g)).toHaveLength(1)
      expect(source).toContain('  [a1], [b1], [c1],\n  table.hline(end: 1, stroke: 0.5pt + table-rule),')
   })

   it('prints exactly what it printed before once it is turned back on', () => {
      const document = tableDocument({ headerRepeat: false, lines: 'all' })
      const off = setTableHeaderRow(document, 'grid', false).document
      expect(tableSource(off)).not.toContain('table.header')
      expect(tableSource(setTableHeaderRow(off, 'grid', true).document)).toBe(tableSource(document))
   })
})
