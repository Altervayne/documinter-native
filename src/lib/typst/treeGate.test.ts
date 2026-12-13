import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource, type TypstEnvelope } from './emitDocument'
import { buildTypstFolder, type TypstFolder, type TypstFolderAsset } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import {
   buildTreeInvoiceDocument, CUSTOM_NUMBERING, LARGE_ORDERS_TABLE_ID, SUMMARY_TABLE_ID, TREE_SAMPLES, TREE_TABLE_ID, treeInvoiceEnvelope, type TreeInvoiceOptions,
} from './pressGate/invoiceTreeDocument'
import { readJsonText } from './model/jsonText'
import { outlineText, printedItems } from './model/ruleEvaluation'
import { treeKeepsOf, withoutTree } from './model/treeBinding'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import { breakableOutline, breakableShown, outlinePattern, TREE_NUMBER, treeNumberCall } from './pressEmit'
import type { JsonValue } from './model/jsonText'
import type { NumberingRules, TableRowBinding, TreeNumbering, TypstDocument } from './model/types'

// The nested repeats pass test (TR3): the tree invoice of scene 15 and its variants, each written to a checked-in
// folder that the native suite (typst_repeat_gate_tests.rs) compiles the way stock Typst does and with the app's own
// compile. Each folder holds the preview bundle (copy labels and line probes on), the Single .typ, the Folder export
// with every sample, the preview's node table, and twin.json: what the TypeScript twin (ruleEvaluation.ts) says each
// sample prints, line by line (the copy label's trail, the outline, the label), the labels it leaves out, and the
// outlines of a few numbers as the twin writes them, with the Typst probe printing them for rules per level (each
// between bars, so an outline of no number still prints a line). The native suite reads the pages back and holds them
// to it.
// Run with UPDATE_PRESS_GATE=1 to write the folders again after a deliberate change.

const encoder = new TextEncoder()

// The fonts folder is packed by the app from the native side; only the names reach the source's opening comment.
const FONT_FILES: TypstFolderAsset[] = [
   { path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/Inter-OFL.txt', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono[wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono-OFL.txt', bytes: new Uint8Array() },
]

/** Numbers whose outline the twin writes the way Typst does: letters past z, roman numerals past 3999. */
const OUTLINE_PROBES: readonly (readonly number[])[] = [
   [1], [3, 1, 4, 1, 5], [1, 26], [1, 27], [1, 702, 703], [1, 2, 3999], [1, 2, 4000], [1, 2, 4001], [1, 2, 9999], [1, 1, 12345, 2],
   [1, 1, 40000], [1, 1, 900000], [1, 1, 2500000],
]

/** More probes for rules per level: the deeper levels, past the last rule, and large counters there. */
const RULE_PROBES: readonly (readonly number[])[] = [
   [2, 1, 1, 1], [2, 1, 1, 1, 4000], [2, 1, 1, 1, 1, 9999], [1, 1, 1, 7, 2500000], [1, 2, 3, 4, 5, 6, 7, 8],
]

function probesOf(numbering: TreeNumbering): readonly (readonly number[])[] {
   return typeof numbering === 'string' ? OUTLINE_PROBES : [...OUTLINE_PROBES, ...RULE_PROBES]
}

interface TreeCase {
   folder:   string
   options:  TreeInvoiceOptions
   envelope: TypstEnvelope
}

// The caret marker the preview prints in an empty cell.
const MARKER = '#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])'

const CASES: TreeCase[] = [
   { folder: 'tree-invoice', options: { sceneRules: true }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-hidden-and-filtered', options: { builtInRules: true, activeSample: TREE_SAMPLES.full }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-empty-null', options: { emptySamples: true }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-deep', options: { activeSample: TREE_SAMPLES.deep }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-fr', options: { language: 'fr', numbering: 'letters', sceneRules: true }, envelope: treeInvoiceEnvelope('fr') },
   // TR4: the sweep's tree with each pair of keeps; the native gate steps the page height over them.
   { folder: 'tree-sweep-keep', options: { sweep: true, sceneRules: true }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-sweep-plain', options: { sweep: true, sceneRules: true, keeps: { withFirstChild: false } }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-sweep-open', options: { sweep: true, sceneRules: true, keeps: { repeatOpen: true } }, envelope: treeInvoiceEnvelope() },
   { folder: 'tree-sweep-open-only', options: { sweep: true, sceneRules: true, keeps: { withFirstChild: false, repeatOpen: true } }, envelope: treeInvoiceEnvelope() },
   // An items filter beside a hide rule, on the tree and on a flat table.
   { folder: 'tree-filter-and-rule', options: { filterAndRule: true }, envelope: treeInvoiceEnvelope() },
   // TR10: no stroke at all, so the page's only edges are the preview's probes.
   { folder: 'tree-no-strokes', options: { sceneRules: true, lines: 'none' }, envelope: treeInvoiceEnvelope() },
   // Rules per level over the deep sample, a rule on the outline testing the decimal path.
   { folder: 'tree-numbering', options: { numbering: CUSTOM_NUMBERING, outlineRule: true, activeSample: TREE_SAMPLES.deep }, envelope: treeInvoiceEnvelope() },
]

// ###########
// # HELPERS #
// ###########

function documentOf(treeCase: TreeCase): TypstDocument {
   return buildTreeInvoiceDocument(treeCase.options)
}

function previewBundle(treeCase: TreeCase): ReturnType<typeof emitTypstDocument> {
   return emitTypstDocument(documentOf(treeCase), treeCase.envelope, previewEmitOptions(() => null))
}

function exportFolder(treeCase: TreeCase): Promise<TypstFolder> {
   return buildTypstFolder(documentOf(treeCase), treeCase.envelope, { fonts: FONT_FILES })
}

function treeBinding(document: TypstDocument): TableRowBinding {
   const table = document.flow.find(node => node.id === TREE_TABLE_ID)
   const binding = table?.kind === 'block' ? table.rowBindings?.[0] : undefined
   if (binding === undefined) throw new Error('the tree table holds its binding')
   return binding
}

function sampleValue(json: string): JsonValue {
   const read = readJsonText(json)
   if (!read.ok) throw new Error('the sample is JSON')
   return read.value
}

function labelOf(item: JsonValue | undefined): string {
   if (item === null || item === undefined || typeof item !== 'object' || Array.isArray(item)) return ''
   const label = item.label
   return typeof label === 'string' ? label : ''
}

/** Every label a sample holds, at any depth. */
function everyLabel(items: JsonValue | undefined): string[] {
   if (!Array.isArray(items)) return []
   return items.flatMap(item => {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) return []
      return [labelOf(item), ...everyLabel(item.sub_lines)].filter(label => label !== '')
   })
}

/** What the twin says a sample prints in the tree table: each line's trail, outline and label in order, and the
 *  labels that never print. */
function twinOfSample(document: TypstDocument, json: string): { rows: [string, string, string][]; absent: string[] } {
   const root = sampleValue(json)
   const printed = printedItems(document.press?.fields ?? [], treeBinding(document), root)
   const rows = printed.map((context): [string, string, string] => [(context.trail ?? []).join('.'), context.outline ?? '', labelOf(context.item)])
   const shown = new Set(rows.map(row => row[2]))
   const all = root !== null && typeof root === 'object' && !Array.isArray(root) ? everyLabel(root.lines) : []
   return { rows, absent: [...new Set(all.filter(label => !shown.has(label)))] }
}

/** The Typst source printing each probe's outline under `rules`, one line each between bars. */
function outlineProbe(rules: NumberingRules): string {
   const lines = probesOf(rules).map(numbers => `#block("|" + ${treeNumberCall(`(${numbers.join(', ')},)`, rules)} + "|")`)
   return `${TREE_NUMBER}\n#set page(width: 12cm, height: auto)\n${lines.join('\n')}\n`
}

/** twin.json: the table, its header line as the pages read it, the Folder's source, the active sample's file and, per
 *  sample file, what the twin prints. */
async function twinFile(treeCase: TreeCase): Promise<string> {
   const document = documentOf(treeCase)
   const folder = await exportFolder(treeCase)
   const press = document.press
   if (press === undefined) throw new Error('the invoice has a Press')
   const files = folder.dataFiles.filter(file => file.path.startsWith('samples/')).map(file => file.path.slice('samples/'.length))
   const samples: Record<string, ReturnType<typeof twinOfSample>> = {}
   press.samples.forEach((sample, index) => { samples[files[index]] = twinOfSample(document, sample.json) })
   const numbering: TreeNumbering = treeBinding(document).numbering ?? 'numbers'
   const table = document.flow.find(node => node.id === TREE_TABLE_ID)
   const headers = table?.kind === 'block' ? table.richHeaders ?? [] : []
   const header = headers.map(cell => cell.map(run => run.text).join('')).join(' | ')
   const binding = treeBinding(document)
   const twin = {
      table:     TREE_TABLE_ID,
      header,
      source:    `${typstExportSlug(treeCase.envelope.title)}.typ`,
      active:    files[press.samples.findIndex(sample => sample.id === press.activeSample)],
      columns:   headers.length,
      ...(binding.keeps === undefined ? {} : { keeps: treeKeepsOf(binding) }),
      ...(typeof numbering === 'string' ? { pattern: outlinePattern(numbering) } : {}),
      samples,
      outlines:  probesOf(numbering).map(numbers => [numbers, outlineText(numbers, numbering)]),
      ...(typeof numbering === 'string' ? {} : { probe: outlineProbe(numbering) }),
   }
   return `${JSON.stringify(twin, null, 2)}\n`
}

/** Every file of a case's golden folder, by path. */
async function caseFiles(treeCase: TreeCase): Promise<Map<string, Uint8Array>> {
   const document = documentOf(treeCase)
   const slug = typstExportSlug(treeCase.envelope.title)
   const bundle = previewBundle(treeCase)
   const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`preview${file.path}`, encoder.encode(file.text)]))
   files.set(`single/${slug}.typ`, encoder.encode(typstDocumentSource(document, treeCase.envelope)))
   files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
   const folder = await exportFolder(treeCase)
   files.set(`folder/${slug}.typ`, encoder.encode(folder.source))
   for (const file of [...folder.dataFiles, ...folder.assets]) files.set(`folder/${file.path}`, file.bytes)
   files.set('twin.json', encoder.encode(await twinFile(treeCase)))
   return files
}

/** The exported sources of a case: every `.typ` that leaves the app. */
async function exportedSources(treeCase: TreeCase): Promise<string[]> {
   const document = documentOf(treeCase)
   return [
      typstDocumentSource(document, treeCase.envelope),
      typstDocumentSource(document, treeCase.envelope, undefined, false),
      (await exportFolder(treeCase)).source,
   ]
}

// #########
// # TESTS #
// #########

describe.each(CASES)('the tree golden folder $folder', treeCase => {
   it('is the checked-in folder: the preview bundle, the Single .typ, the Folder export, the node table and the twin', async () => {
      expectGolden(new URL(`${treeCase.folder}/`, GATE_FOLDER), await caseFiles(treeCase))
   })

   it('writes no copy label into any source that leaves the app, only the open rows\' markers', async () => {
      for (const source of await exportedSources(treeCase)) {
         // The markers decide what an open row prints, so the export has them too: `label(key)` in `open-cell`.
         expect(source.replaceAll('label(key)', '')).not.toContain('label(')
         expect(source).not.toContain('rep-')
         expect(source.includes('#let open-cell(')).toBe(treeCase.options.keeps?.repeatOpen === true)
      }
   })
})

describe('the tree golden folders', () => {
   it('walk the tree as one range of the table, its lines labeled by their path in the preview', () => {
      const main = previewBundle(CASES[0]).main
      expect(main).toContain([
         '  ..for entry in tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => not not-printed(item), keep: true) {',
         '    let row = entry.line',
         '    let row-number = entry.number.last()',
         '    let row-level = entry.depth + 1',
         '    let row-outline = numbering("1.1.1", ..entry.number)',
         `    let row-copy = label("rep-${TREE_TABLE_ID}-" + entry.path.map(str).join("."))`,
         '    (',
         '    ..tree-keep(entry),',
      ].join('\n'))
      expect(main).toContain(`table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#${breakableOutline('row-outline', 'row-level')}]]#row-copy]`)
      expect(main).toContain('[#block[#pad(left: calc.min(entry.depth, 5) * 5mm)[#when(top-level(row, row-level), bold: true)[#field("label", from: row)]]]#row-copy]')
   })

   it('write the helper into press.typ, and the outline in letters for a French invoice in 1.a.i', () => {
      const press = bundleFiles(previewBundle(CASES[0])).find(file => file.path === '/press.typ')?.text ?? ''
      expect(press).toContain('#let tree-rows(items, key: "sub_lines", shown: (item, depth) => true, open-depth: 0, keep: false, run-cap: 6, height: 1, keep-last: false) = {')
      expect(press).toContain('#let tree-keep(entry) = ')
      expect(press).not.toContain('#let open-cell(')
      expect(previewBundle(CASES[4]).main).toContain('let row-outline = numbering("1.a.i", ..entry.number)')
      expect(previewBundle(CASES[4]).main).toContain('let row-outline-path = numbering("1.1.1", ..entry.number)')
      expect(previewBundle(CASES[0]).main).not.toContain('row-outline-path')
      expect(press).not.toContain('#let tree-number(')
   })

   it('print the outline by rules per level through the helper, and test the decimal path in the outline\'s rule', () => {
      const numberingCase = CASES.find(entry => entry.folder === 'tree-numbering') as TreeCase
      const bundle = previewBundle(numberingCase)
      const press = bundleFiles(bundle).find(file => file.path === '/press.typ')?.text ?? ''
      expect(press.match(/#let tree-number\(/g)).toHaveLength(1)
      expect(bundle.main).toContain(`    let row-outline = ${treeNumberCall('entry.number', CUSTOM_NUMBERING)}\n    let row-outline-path = numbering("1.1.1", ..entry.number)\n`)
      expect(bundle.main).toContain(`#when(second-branch(row, row-outline-path), fill: rgb("#b3261e"))[#${breakableShown('row-outline')}]`)
      expect(bundle.main).not.toContain(breakableOutline('row-outline', 'row-level'))
   })

   it('test the level in the filter by the depth, and in a flat table as 1, with one condition', () => {
      const main = previewBundle(CASES[1]).main
      expect(main).toContain('shown: (item, depth) => not two-levels(item, depth + 1)')
      expect(main).toContain('..for (row-number, row) in rows("lines").filter(item => not two-levels(item, 1)).enumerate(start: 1) {(')
      expect(main).toContain(`#when(second-branch(row, row-outline), fill: rgb("#b3261e"))[#${breakableOutline('row-outline', 'row-level')}]`)
      expect(main).toContain('#when(second-branch(row, str(row-number)), fill: rgb("#b3261e"))[#str(row-number)]')
      expect(main).toContain('#when(first-of-its-level(row, row-number), italic: true)')
      const press = bundleFiles(previewBundle(CASES[1])).find(file => file.path === '/press.typ')?.text ?? ''
      expect(press).toContain('#let two-levels(item, level) = number-at("total", from: item) == 0 or above(level, 2)')
      expect(press).toContain('#let second-branch(item, outline) = outline in ("2", "2.1",)')
      expect(press).toContain('// number, level or outline when it reads them.')
   })

   it('print the level and the outline of a flat table: 1, and the row number', () => {
      const main = previewBundle(CASES[1]).main
      expect(main).toContain('fill: rgb("#b3261e"))[#"1"]],')
      expect(main.match(/\[#str\(row-number\)\]\],/g)).toHaveLength(2)
   })

   it('mark the tree table in the node table, and no flat table', () => {
      const rows = nodeTable(previewBundle(CASES[1]).sourceMap)
      expect(rows.filter(row => row.repeat === true).map(row => row.id)).toEqual([TREE_TABLE_ID])
      expect(rows.map(row => row.id)).toContain(SUMMARY_TABLE_ID)
   })

   it('write a table that stops nesting as a flat range, with no helper and no entry', () => {
      const document = documentOf(CASES[0])
      const table = document.flow.find(node => node.id === TREE_TABLE_ID)
      if (table?.kind !== 'block') throw new Error('the tree table')
      const flat: TypstDocument = { ...document, flow: document.flow.map(node => (node === table ? { ...table, rowBindings: table.rowBindings?.map(withoutTree) } : node)) }
      const bundle = emitTypstDocument(flat, CASES[0].envelope, previewEmitOptions(() => null))
      const text = bundleFiles(bundle).map(file => file.text).join('\n')
      expect(text).not.toContain('tree-rows')
      expect(text).not.toContain('entry')
      expect(text).not.toContain('rep-')
      expect(text).not.toContain('tree-keep')
      expect(text).not.toContain('columns: (0pt')
      expect(bundle.main).toContain('..for (row-number, row) in rows("lines").filter(item => not not-printed(item)).enumerate(start: 1) {(')
      expect(nodeTable(bundle.sourceMap).some(row => row.repeat === true)).toBe(false)
   })

   it('keep a parent with its first sub-line through the keep column, the model\'s columns behind it', () => {
      const main = previewBundle(CASES[0]).main
      expect(main).toContain('  columns: (0pt, auto, 1fr, auto, auto),\n  align: (left, left, left, right, right),')
      expect(main).toContain('  table.header(table.cell(stroke: none)[], [No.], [Description], [Qty], [Total], table.hline(stroke: 1pt + table-ink)),')
   })

   it('keep the total row with the last line, and write it its own keep cell when no line prints', () => {
      const main = previewBundle(CASES[5]).main
      expect(main).toContain('shown: (item, depth) => not not-printed(item), keep: true, keep-last: true) {')
      expect(main).toContain(`\n  ..if rows("lines").any(item => ((item, depth) => not not-printed(item))(item, 0)) {()} else {(table.cell(stroke: none)[],)}, [${MARKER}], [Total due], [${MARKER}],\n)`)
   })

   it('write the old form when a parent is not kept with its first sub-line', () => {
      const main = previewBundle(CASES[6]).main
      expect(main).toContain('  columns: (auto, 1fr, auto),')
      expect(main).toContain('..for entry in tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => not not-printed(item)) {')
      expect(main).toContain(`\n  [${MARKER}], [Total due], [${MARKER}],\n)`)
      expect(main).not.toContain('tree-keep')
      expect(bundleFiles(previewBundle(CASES[6])).find(file => file.path === '/press.typ')?.text).not.toContain('#let tree-keep(')
   })

   it('write an open row as a subheader of its cells, after the header closing the rows it is not under', () => {
      const main = previewBundle(CASES[7]).main
      expect(main).toContain([
         '    let row-open = "tree-open-invoice-lines-" + entry.path.map(str).join(".")',
         '    let row-top = if entry.close == none { (:) } else { (top: none) }',
         '    let row-cells = (',
      ].join('\n'))
      expect(main).toContain(`table.cell(breakable: false, stroke: row-top)[#block[#open-cell(entry, row-open + "/0")[#when(top-level(row, row-level), bold: true)[#${breakableOutline('row-outline', 'row-level')}]]]#row-copy]`)
      expect(main).toContain('[#block[#open-cell(entry, row-open + "/2", repeat: none)[#when(')
      expect(main).toContain([
         '    (',
         '    ..tree-close(entry, 4),',
         '    ..if entry.open {(table.header(level: entry.depth + 2, table.cell(stroke: none)[], ..row-cells),)} else {tree-keep(entry) + row-cells},',
         '  )},',
      ].join('\n'))
   })

   it('close the open rows before the total row when the total row is not kept', () => {
      const main = previewBundle(CASES[8]).main
      expect(main).toContain('..if entry.open {(table.header(level: entry.depth + 2, ..row-cells),)} else {row-cells},')
      expect(main).toContain([
         '  table.header(level: 2, table.cell(colspan: 3, inset: 0pt, stroke: none)[]),',
         `  table.cell(stroke: (top: none))[${MARKER}], table.cell(stroke: (top: none))[Total due], table.cell(stroke: (top: none))[${MARKER}],`,
      ].join('\n'))
   })

   it('write the README line for the tree', async () => {
      const folder = await exportFolder(CASES[0])
      const readme = new TextDecoder().decode(folder.dataFiles.find(file => file.path === 'README.md')?.bytes)
      expect(readme).toContain('## Trees')
      expect(readme).toContain('- `lines[].sub_lines` holds more items of `lines`: it repeats their shape, itself included, to any depth.')
      expect(readme).toContain('Typst reads data nested up to 127 JSON levels, about 62 levels of items under one another.')
   })
})

describe('an items filter beside a row rule', () => {
   const filterCase = CASES.find(entry => entry.folder === 'tree-filter-and-rule') as TreeCase

   function tableBinding(document: TypstDocument, tableId: string): TableRowBinding {
      const table = document.flow.find(node => node.id === tableId)
      const binding = table?.kind === 'block' ? table.rowBindings?.[0] : undefined
      if (binding === undefined) throw new Error('the table holds its binding')
      return binding
   }

   it('keep an item of the tree only when the filter keeps it and the rule shows it, in the one keep test', () => {
      const main = previewBundle(filterCase).main
      expect(main).toContain('tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => billed-lines(item) and not bills-nothing(item), keep: true)')
      expect(main).toContain('..for (row-number, row) in rows("lines").filter(item => large-orders(item, 1) and not over-a-thousand(item)).enumerate(start: 1) {(')
      const press = bundleFiles(previewBundle(filterCase)).find(file => file.path === '/press.typ')?.text ?? ''
      expect(press).toContain('#let billed-lines(item) = ')
      expect(press).toContain('#let bills-nothing(item) = ')
      expect(press).toContain('#let large-orders(item, level) = ')
   })

   it('drop a filtered line and a hidden one with their sub-lines, the lines left numbered again', () => {
      const document = documentOf(filterCase)
      const fields = document.press?.fields ?? []
      const march = sampleValue(document.press?.samples.find(sample => sample.id === TREE_SAMPLES.march)?.json ?? '')
      const printed = printedItems(fields, treeBinding(document), march).map(context => `${context.outline ?? ''} ${labelOf(context.item)}`)
      // The die engraving is not billed (the filter), the proofs bill nothing (the rule): each goes with its sub-lines.
      expect(printed).toContain('2.2.1 Stamping run')
      expect(printed).not.toContain('2.2.1 Die engraving')
      expect(printed).toContain('3 Delivery, two pickups')
      expect(printed.some(line => line.includes('Proof'))).toBe(false)
   })

   it('filter a flat table on the level and the quantity, hide a line by its rule, and number the lines left', () => {
      const document = documentOf(filterCase)
      const fields = document.press?.fields ?? []
      const full = sampleValue(document.press?.samples.find(sample => sample.id === TREE_SAMPLES.full)?.json ?? '')
      const printed = printedItems(fields, tableBinding(document, LARGE_ORDERS_TABLE_ID), full)
      expect(printed.map(context => [context.itemNumber, labelOf(context.item)])).toEqual([
         [1, 'Slipcases'], [2, 'Boxes, made to order'], [3, 'Portfolios'], [4, 'Repairs'],
      ])
   })
})
