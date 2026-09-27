import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions } from './emitDocument'
import { tableColumnCount, tableAt } from './model/bindingOperations'
import { editTableLineEdges, setTableLines, type TableLinesChoice } from './model/tableLines'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { buildInvoiceDocument, invoiceEnvelope } from './pressGate/invoiceDocument'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import { PROBE_STROKE } from './tableLinesEmit'
import type { BlockNode, TableLineEdge, TableLineStyle, TypstDocument } from './model/types'

// The table lines pass test, first half: the English invoice (the long sample, its items table over two pages
// under a repeated header) with its items table on each Lines choice, written to a checked-in folder the native
// suite compiles (typst_table_lines_tests.rs). Each case holds the preview bundle (with the probes), its node table,
// and the main source the PDF compiles, which differs from the preview's by the probes alone. Custom is the
// hard case: a thick accent line on the table's top and bottom edges, the header rule, a rule between items and a
// line left of the description. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const LINES_FOLDER = new URL('lines/', GATE_FOLDER)

const CHOICES: readonly TableLinesChoice[] = ['all', 'rows', 'header', 'none', 'custom']

const encoder = new TextEncoder()

const ACCENT: TableLineStyle = { weight: 'thick', color: 'accent' }

/** The invoice with its items table on `choice`. */
function invoiceWithLines(choice: TableLinesChoice): TypstDocument {
   const invoice = buildInvoiceDocument('en')
   const custom = setTableLines(invoice, 'items', choice).result.document
   if (choice !== 'custom') return custom
   const table = tableAt(custom, 'items') as BlockNode
   const columns = Array.from({ length: tableColumnCount(table) }, (_unused, column) => column)
   const edges: TableLineEdge[] = [
      ...columns.map((column): TableLineEdge => ({ axis: 'horizontal', line: 'top', column, ...ACCENT })),
      ...columns.map((column): TableLineEdge => ({ axis: 'horizontal', line: 1, column, ...ACCENT })),
      { axis: 'vertical', boundary: 1, row: 'header', weight: 'thin', color: 'rule' },
      { axis: 'vertical', boundary: 1, row: 0, weight: 'thin', color: 'rule' },
   ]
   return editTableLineEdges(custom, 'items', edges).document
}

function caseFiles(choice: TableLinesChoice): Map<string, Uint8Array> {
   const document = invoiceWithLines(choice)
   const envelope = invoiceEnvelope('en')
   const preview = emitTypstDocument(document, envelope, previewEmitOptions(() => null))
   const pdf = emitTypstDocument(document, envelope, projectEmitOptions(() => null))
   const files = new Map<string, Uint8Array>(bundleFiles(preview).map(file => [`preview${file.path}`, encoder.encode(file.text)]))
   files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(preview.sourceMap), null, 2)}\n`))
   files.set('pdf-main.typ', encoder.encode(pdf.main))
   return files
}

describe('the table lines pass test', () => {
   it.each(CHOICES)('writes the invoice with its items table on %s to the checked-in golden folder', choice => {
      expectGolden(new URL(`${choice}/`, LINES_FOLDER), caseFiles(choice))
   })

   it.each(CHOICES)('compiles the PDF from the preview\'s side files, its main source without the probes (%s)', choice => {
      const document = invoiceWithLines(choice)
      const preview = bundleFiles(emitTypstDocument(document, invoiceEnvelope('en'), previewEmitOptions(() => null)))
      const pdf = bundleFiles(emitTypstDocument(document, invoiceEnvelope('en'), projectEmitOptions(() => null)))
      expect(pdf.filter(file => file.path !== '/main.typ')).toEqual(preview.filter(file => file.path !== '/main.typ'))
      expect(pdf.find(file => file.path === '/main.typ')?.text).not.toContain(PROBE_STROKE)
      const probed = preview.find(file => file.path === '/main.typ')?.text ?? ''
      expect(probed.includes(PROBE_STROKE)).toBe(true)
   })
})
