import { describe, it, expect } from 'vitest'

import { FIELD_CHIP_TEXT } from '../inline'
import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { masterFilePath } from './emitPageSetup'
import { buildTypstFolder } from './exportFolder'
import { typstStringLiteral } from './inlineTypst'
import { buildPressFixture, buildTypstFixture, compare, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON, visibility } from './model/fixtures'
import { chipExpression, DATA_FILE, PRESS_FILE, PRESS_IMPORT, pressLocale, repeatScope } from './pressEmit'
import { modelOffsetAt } from './sourceMap'
import { TEST_ENVELOPE } from './emitTestDocuments'
import type { BlockNode, TypstDocument } from './model/types'

const project = projectEmitOptions(() => null)

function projectBundle(document: TypstDocument) {
   return emitTypstDocument(document, TEST_ENVELOPE, project)
}

function sideFile(document: TypstDocument, path: string): string | undefined {
   return projectBundle(document).sideFiles.find(file => file.path === path)?.text
}

function withFlow(document: TypstDocument, ...flow: TypstDocument['flow']): TypstDocument {
   return { ...document, flow }
}

function paragraph(id: string, richText: BlockNode['richText'], extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...extra }
}

const chip = (path: string) => ({ text: FIELD_CHIP_TEXT, field: path })

describe('a document without a Press', () => {
   it('emits no data binding, no helper and no data file', async () => {
      const document = buildTypstFixture()
      const bundle = projectBundle(document)
      expect(bundle.sideFiles.map(file => file.path)).not.toContain(PRESS_FILE)
      expect(bundle.sideFiles.map(file => file.path)).not.toContain(DATA_FILE)
      for (const source of [bundle.main, typstDocumentSource(document, TEST_ENVELOPE)]) {
         expect(source).not.toContain('json(')
         expect(source).not.toContain(PRESS_IMPORT)
         expect(source).not.toContain('// Data:')
      }
      expect((await buildTypstFolder(document, TEST_ENVELOPE)).dataFiles).toEqual([])
   })
})

describe('the preamble of a document with a Press', () => {
   it('imports the helpers from /press.typ before the page setup, the active sample in /data.json', () => {
      const bundle = projectBundle(buildPressFixture())
      const press = bundle.sideFiles.find(file => file.path === PRESS_FILE)?.text ?? ''
      expect(press.startsWith('// Data: the JSON file named by `--input data=<path>` (relative to this file), else data.json beside it.\n#let data = json(sys.inputs.at("data", default: "data.json"))\n')).toBe(true)
      expect(press).toContain('#let locale = "fr"\n')
      expect(sideFile(buildPressFixture(), DATA_FILE)).toBe(LONG_SAMPLE_JSON)
      expect(bundle.main.indexOf(`${PRESS_IMPORT}\n`)).toBeGreaterThan(-1)
      expect(bundle.main.indexOf(PRESS_IMPORT)).toBeLessThan(bundle.main.indexOf('#set page('))
      expect(bundle.sourceMap.owners.some(owned => owned.file === PRESS_FILE && owned.owner === 'template')).toBe(true)
   })

   it('changes only the data file when the active sample changes', () => {
      const document = buildPressFixture()
      const switched: TypstDocument = { ...document, press: { ...document.press!, activeSample: 'short' } }
      expect(sideFile(switched, DATA_FILE)).toBe(SHORT_SAMPLE_JSON)
      expect(sideFile(switched, PRESS_FILE)).toBe(sideFile(document, PRESS_FILE))
      expect(projectBundle(switched).main).toBe(projectBundle(document).main)
      const none: TypstDocument = { ...document, press: { ...document.press!, activeSample: undefined } }
      expect(sideFile(none, DATA_FILE)).toBe('{}')
   })

   it('writes the helpers inline in the Single .typ, the active sample as the default data', () => {
      const source = typstDocumentSource(buildPressFixture(), TEST_ENVELOPE)
      expect(source).toContain(`#let data = json(sys.inputs.at("data", default: bytes(${typstStringLiteral(LONG_SAMPLE_JSON)})))\n`)
      expect(source).toContain('// Data: the sample written below, or a file with typst compile --input data=<file.json> doc.typ\n')
      expect(source).not.toContain('#import')
      expect(source.indexOf('#let field(')).toBeLessThan(source.indexOf('#set page('))
   })

   it('writes no data in a Single .typ without its sample, and stops with a message when none is given', () => {
      const source = typstDocumentSource(buildPressFixture(), TEST_ENVELOPE, undefined, false)
      expect(source).not.toContain('bytes(')
      expect(source).not.toContain(LONG_SAMPLE_JSON)
      expect(source).toContain('#let data = if "data" in sys.inputs { json(sys.inputs.data) } else { panic("No data: compile with --input data=<file.json>") }\n')
      expect(source).toContain('// Data: none written here. Compile with typst compile --input data=<file.json> doc.typ\n')
   })

   it('reads data.json beside the source in the Folder', async () => {
      const { source } = await buildTypstFolder(buildPressFixture(), TEST_ENVELOPE)
      expect(source).toContain('#let data = json(sys.inputs.at("data", default: "data.json"))\n')
      expect(source).not.toContain('bytes(')
   })

   it('takes the locale from the document language, English without one', () => {
      expect(pressLocale({ base: 'plain', text: { lang: 'fr' } })).toBe('fr')
      expect(pressLocale({ base: 'plain', text: { lang: 'FR-ca' } })).toBe('fr')
      expect(pressLocale({ base: 'plain' })).toBe('en')
   })

   it('writes only the helpers the document uses', () => {
      const document = buildPressFixture()
      const numbersOnly = withFlow(document, paragraph('p', [chip('client.name')]))
      const press = sideFile(numbersOnly, PRESS_FILE) ?? ''
      expect(press).toContain('#let format-number(')
      for (const unused of ['#let rows(', '#let present(', '#let format-money(', '#let month-names', '#let format-percent(', 'format == "money"']) {
         expect(press).not.toContain(unused)
      }
      const full = sideFile(document, PRESS_FILE) ?? ''
      for (const used of ['#let rows(', '#let present(', '#let format-money(', '#let format-date(', 'format == "date"']) expect(full).toContain(used)
      for (const unused of ['#let short-month-names', '#let format-short-date(', 'format == "shortDate"', 'format == "isoDate"']) expect(full).not.toContain(unused)
   })

   it('writes a short or ISO date field with its own format, the long date helpers only when a long date prints', () => {
      const document = buildPressFixture()
      const fields = document.press!.fields.map(field => (field.key === 'payment'
         ? { ...field, fields: field.fields?.map(child => (child.key === 'date' ? { ...child, format: 'shortDate' as const } : child)) }
         : field.key === 'invoice'
            ? { ...field, fields: field.fields?.map(child => (child.key === 'issueDate' ? { ...child, format: 'isoDate' as const } : child)) }
            : field))
      const dated = withFlow({ ...document, press: { ...document.press!, fields } }, paragraph('p', [chip('payment.date'), chip('invoice.issueDate')]))
      const press = sideFile(dated, PRESS_FILE) ?? ''
      for (const used of ['#let date-of(', '#let short-month-names', '#let format-short-date(', 'format == "shortDate" { format-short-date(value) }', 'format == "isoDate" { date-of(value) }']) {
         expect(press).toContain(used)
      }
      expect(press).not.toContain('#let format-date(')
      expect(press.match(/#let date-of\(/g)).toHaveLength(1)
      expect(projectBundle(dated).main).toContain('field("payment.date", format: "shortDate")')
   })
})

describe('chips', () => {
   const press = buildPressFixture().press!

   it('look a value up, formatted by its field; a money field without a currency is in euros', () => {
      expect(chipExpression(press, 'client.name', null)).toBe('field("client.name")')
      expect(chipExpression(press, 'invoice.issueDate', null)).toBe('field("invoice.issueDate", format: "date")')
      expect(chipExpression(press, 'total', null)).toBe('field("total", format: "money", currency: "EUR")')
      const noCurrency = { ...press, fields: press.fields.map(field => field.key === 'total' ? { key: 'total', type: 'number' as const, format: 'money' as const, digits: 0 } : field) }
      expect(chipExpression(noCurrency, 'total', null)).toBe('field("total", format: "money", digits: 0, currency: "EUR")')
      expect(chipExpression(press, 'client.unknown', null)).toBe('field("client.unknown")')
   })

   it('read the item inside a repeat, and its 1-based number, and print nothing out of scope', () => {
      const items = repeatScope('items')
      expect(chipExpression(press, 'items[].unitPrice', items)).toBe('field("unitPrice", from: row, format: "amount")')
      expect(chipExpression(press, 'items[].#', items)).toBe('str(row-number)')
      expect(chipExpression(press, 'items[].amount', null)).toBeNull()
      expect(chipExpression(press, 'items[].#', null)).toBeNull()
      expect(chipExpression(press, 'invoice.number', items)).toBe('field("invoice.number")')
   })

   it('read the item itself of an array of plain values, formatted by the array', () => {
      const tagged = { ...press, fields: [...press.fields, { key: 'rates', type: 'array' as const, itemType: 'number' as const, format: 'percent' as const }] }
      expect(chipExpression(tagged, 'rates[]', repeatScope('rates'))).toBe('field(none, from: row, format: "percent")')
      expect(chipExpression(tagged, 'rates[]', null)).toBeNull()
   })

   it('write the call inside the marks, and record it as one atom a click resolves to whole', () => {
      const bundle = projectBundle(buildPressFixture())
      expect(bundle.main).toContain('Client : #strong[#field("client.name")], #field("client.city")')
      const leaf = bundle.sourceMap.leaves.find(entry => entry.nodeId === 'bill-to')!
      const atoms = leaf.segments.filter(segment => segment.kind === 'atom')
      expect(atoms.map(segment => [segment.modelStart, segment.modelEnd])).toEqual([[9, 10], [12, 13]])
      const encoder = new TextEncoder()
      const [first] = atoms
      expect(new TextDecoder().decode(encoder.encode(bundle.main).slice(first.sourceStart, first.sourceEnd))).toBe('#field("client.name")')
      for (let byte = first.sourceStart; byte < first.sourceEnd; byte += 1) expect(modelOffsetAt(leaf, byte)).toBe(9)
   })

   it('escape the text right after a chip that would continue the call', () => {
      const document = withFlow(buildPressFixture(), paragraph('p', [chip('client.name'), { text: '(x); .y [z]' }]))
      expect(projectBundle(document).main).toContain('#field("client.name")\\(x); .y \\[z\\]')
      const semicolon = withFlow(buildPressFixture(), paragraph('p', [chip('client.name'), { text: ';' }]))
      expect(projectBundle(semicolon).main).toContain('#field("client.name")\\;')
      const dotted = withFlow(buildPressFixture(), paragraph('p', [chip('client.name'), { text: '.end' }]))
      expect(projectBundle(dotted).main).toContain('#field("client.name")\\.end')
   })

   it('print nothing for a chip without a Press, or a stray placeholder without its field, keeping the model offsets', () => {
      const stray = withFlow(buildPressFixture(), paragraph('p', [{ text: `a${FIELD_CHIP_TEXT}b` }]))
      const bundle = projectBundle(stray)
      expect(bundle.main).toContain('\nab\n')
      expect(bundle.sourceMap.leaves.find(entry => entry.nodeId === 'p')?.segments.map(segment => [segment.modelStart, segment.modelEnd, segment.kind]))
         .toEqual([[0, 1, 'text'], [1, 2, 'escape'], [2, 3, 'text']])
      const { press: _press, ...withoutPress } = buildPressFixture()
      const main = projectBundle(withFlow(withoutPress, paragraph('p', [{ text: 'Total ' }, chip('total')]))).main
      expect(main).toContain('\nTotal \n')
      expect(main).not.toContain('field(')
   })

   it('fill the title and the page footer, whose side file imports the helpers', () => {
      const document = buildPressFixture()
      expect(projectBundle(document).main).toContain('[Facture #field("invoice.number")]]')
      expect(sideFile(document, masterFilePath(document.masters[0].id, 'every', 'footer'))).toBe(`${PRESS_IMPORT}
Facture #field("invoice.number")`)
      expect(typstDocumentSource(document, TEST_ENVELOPE)).toContain('footer: [Facture #field("invoice.number")]')
   })
})

describe('conditions and repeats', () => {
   it('show a node only when its value is present, closed before the next node starts', () => {
      const document = buildPressFixture()
      const main = projectBundle(document).main
      expect(main).toMatch(/\n#if rule-1 \[#block\(fill: [^\n]*\[Pay. le #field\("payment\.date", format: "date"\)\]\]\n/)
      expect(sideFile(document, PRESS_FILE)).toContain('\n#let rule-1 = present("payment")\n')
   })

   it('spread a repeated row range into the table under its header, the columns aligned', () => {
      const main = projectBundle(buildPressFixture()).main
      expect(main).toContain([
         '#table(',
         '  columns: (1fr, 1fr, 1fr),',
         '  align: (left, left, right),',
         '  stroke: (rest: none, bottom: 0.5pt + table-rule),',
         '  table.header([\\#], [D\u00e9signation], [Montant], table.hline(stroke: 1pt + table-ink)),',
         '  ..for (row-number, row) in rows("items").enumerate(start: 1) {(',
         '    table.cell(breakable: false)[#str(row-number)],',
         '    table.cell(breakable: false)[#field("description", from: row)],',
         '    table.cell(breakable: false)[#field("amount", from: row, format: "money", currency: "EUR")],',
         '  )},',
         '  [], [Total], [#field("total", format: "money", currency: "EUR")],',
         ')',
      ].join('\n'))
   })

   it('pick the printed items of a repeat before numbering them, and wrap a static range in an if', () => {
      const document = buildPressFixture()
      const table = document.flow[2] as BlockNode
      const conditioned = withFlow(document, { ...table, rowBindings: [
         { row: 0, repeat: 'items', rules: visibility('showWhen', compare('items[].amount', 'present'), 'priced') },
         { row: 1, rules: visibility('hideWhen', compare('payment', 'present'), 'paid') },
      ] })
      const bundle = projectBundle(conditioned)
      expect(bundle.main).toContain('  ..for (row-number, row) in rows("items").filter(priced).enumerate(start: 1) {(\n')
      expect(bundle.main).toContain('  ..if not paid {(\n    [],\n    [Total],\n    [#field("total", format: "money", currency: "EUR")],\n  )},\n')
      const press = bundle.sideFiles.find(file => file.path === PRESS_FILE)?.text ?? ''
      expect(press).toContain('#let priced(item) = present("amount", from: item)\n#let paid = present("payment")\n')
   })

   it('keep a table without bindings as it was, the header and rows unchanged', () => {
      const main = projectBundle(buildTypstFixture()).main
      expect(main).toContain('#table(\n  columns: (1fr, 1fr),\n  stroke: (rest: none, bottom: 0.5pt + table-rule),\n  table.header([H1], [H2], table.hline(stroke: 1pt + table-ink)),\n  [a], [b],\n)')
   })
})
