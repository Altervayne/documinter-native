import { describe, expect, it } from 'vitest'

import { readMint, serializeStandaloneMint } from '../filesystem/mintFile'
import { expectGolden } from './pressGate/goldenFolder'
import {
   buildTreeInvoiceDocument, chainInvoiceLines, generatedInvoiceLines, invoiceSampleJson, TREE_SAMPLES, TREE_TABLE_ID,
} from './pressGate/invoiceTreeDocument'
import { treePrintedLines } from './press/repeatChrome'
import type { DataField, DataSample, FlowNode, TypstDocument } from './model/types'

// The Overseer's tree fixtures (.ai/docs/testing/tree-fixtures/): documents the app opens and sample files the Sample data
// window imports, built from the same invoice as the golden folders (pressGate/invoiceTreeDocument.ts) so the full pass
// (.ai/docs/testing/tree-full-pass.md) starts from the data it was written against. They are checked in; run with
// UPDATE_PRESS_GATE=1 to write them again after a deliberate change.

const FIXTURE_FOLDER = new URL('../../../.ai/docs/testing/tree-fixtures/', import.meta.url)
const encoder = new TextEncoder()

const LARGE_SAMPLES: DataSample[] = [
   { id: 'large-136', name: 'Large invoice (136)', json: invoiceSampleJson(generatedInvoiceLines(8, 4, 3)) },
   { id: 'table-550', name: 'Table (550)', json: invoiceSampleJson(generatedInvoiceLines(25, 3, 6)) },
   { id: 'chain-62', name: 'Chain (62)', json: invoiceSampleJson(chainInvoiceLines(62)) },
]

/** The invoice before anything nests: the `sub_lines` field has the fields of a line of its own (nothing says it is the
 *  same), and the table prints the top-level lines only. */
function flatInvoice(): TypstDocument {
   const nested = buildTreeInvoiceDocument({ sceneRules: true })
   if (nested.press === undefined) throw new Error('the invoice has a Press')
   const fields: DataField[] = nested.press.fields.map(field => {
      if (field.key !== 'lines' || field.fields === undefined) return field
      const own = field.fields.filter(child => child.key !== 'sub_lines')
      return { ...field, fields: [...own, { key: 'sub_lines', type: 'array', itemType: 'object', fields: own.map(child => ({ ...child })) }] }
   })
   // The number cell reads the item number (a flat repeat has no outline to print yet).
   const flow: FlowNode[] = nested.flow.map(node => {
      if (node.id !== TREE_TABLE_ID || node.kind !== 'block') return node
      const richRows = node.richRows?.map(row => row.map(cell => cell.map(run => (run.field === 'lines[].#outline' ? { ...run, field: 'lines[].#' } : run))))
      return { ...node, richRows, rowBindings: node.rowBindings?.map(({ nested: _nested, ...binding }) => binding) }
   })
   return { ...nested, flow, press: { ...nested.press, fields } }
}

/** The nested invoice with the large samples first and the large invoice active. */
function largeInvoice(): TypstDocument {
   const nested = buildTreeInvoiceDocument({ sceneRules: true })
   if (nested.press === undefined) throw new Error('the invoice has a Press')
   return { ...nested, press: { ...nested.press, samples: [...LARGE_SAMPLES, ...nested.press.samples], activeSample: LARGE_SAMPLES[0].id } }
}

function mintOf(title: string, document: TypstDocument): string {
   return `${serializeStandaloneMint({ meta: { title, fields: [] }, kind: 'typst', typst: document, docTheme: 'light', docAccent: '#2dcea8' })}\n`
}

function fixtureFiles(): Map<string, Uint8Array> {
   const march = buildTreeInvoiceDocument({ sceneRules: true })
   const samples = march.press?.samples ?? []
   const named = (id: string) => samples.find(sample => sample.id === id)?.json ?? ''
   const files: [string, string][] = [
      ['tree-invoice.mint', mintOf('Tree invoice', march)],
      ['tree-invoice-flat.mint', mintOf('Tree invoice, not nested yet', flatInvoice())],
      ['tree-invoice-filter.mint', mintOf('Tree invoice, items filter and row rule', buildTreeInvoiceDocument({ filterAndRule: true }))],
      ['tree-invoice-builtins.mint', mintOf('Tree invoice, level and outline rules', buildTreeInvoiceDocument({ builtInRules: true, activeSample: TREE_SAMPLES.full }))],
      ['tree-invoice-fr.mint', mintOf('Facture en arbre', buildTreeInvoiceDocument({ language: 'fr', numbering: 'letters', sceneRules: true }))],
      ['tree-invoice-large.mint', mintOf('Tree invoice, large samples', largeInvoice())],
      ['march-invoice.json', named(TREE_SAMPLES.march)],
      ['full-order.json', named(TREE_SAMPLES.full)],
      ['deep-scope.json', named(TREE_SAMPLES.deep)],
      ['large-invoice-136.json', LARGE_SAMPLES[0].json],
      ['large-table-550.json', LARGE_SAMPLES[1].json],
      ['deep-chain-62.json', LARGE_SAMPLES[2].json],
      ['odd-sub-lines.json', buildTreeInvoiceDocument({ emptySamples: true }).press?.samples.find(sample => sample.id === TREE_SAMPLES.odd)?.json ?? ''],
      ['no-lines.json', buildTreeInvoiceDocument({ emptySamples: true }).press?.samples.find(sample => sample.id === TREE_SAMPLES.noLines)?.json ?? ''],
   ]
   return new Map(files.map(([name, text]) => [name, encoder.encode(text)]))
}

describe('the tree fixtures', () => {
   it('are the checked-in files', () => {
      expectGolden(FIXTURE_FOLDER, fixtureFiles())
   })

   it('open as Typst documents, the nested one printing its tree and the flat one not nesting', () => {
      for (const name of ['tree-invoice.mint', 'tree-invoice-flat.mint', 'tree-invoice-filter.mint', 'tree-invoice-builtins.mint', 'tree-invoice-fr.mint', 'tree-invoice-large.mint']) {
         const read = readMint(new TextDecoder().decode(fixtureFiles().get(name)))
         expect(read.status, name).toBe('ok')
         if (read.status !== 'ok' || read.parsed.loaded.kind !== 'typst') throw new Error(`${name} opens as a Typst document`)
         const document = read.parsed.loaded.typst
         const printed = treePrintedLines(document, TREE_TABLE_ID)
         if (name === 'tree-invoice-flat.mint') expect(printed, name).toBeNull()
         else expect(printed?.length, name).toBeGreaterThan(10)
      }
   })

   it('hold the large samples at 136 lines, 550 lines and 62 levels', () => {
      const read = readMint(new TextDecoder().decode(fixtureFiles().get('tree-invoice-large.mint')))
      if (read.status !== 'ok' || read.parsed.loaded.kind !== 'typst') throw new Error('the large invoice opens')
      const document = read.parsed.loaded.typst
      expect(treePrintedLines(document, TREE_TABLE_ID)).toHaveLength(136)
      const counts = (document.press?.samples ?? []).slice(0, 3).map(sample => {
         const swapped = { ...document, press: { ...document.press!, activeSample: sample.id } }
         return treePrintedLines(swapped, TREE_TABLE_ID)?.length
      })
      expect(counts).toEqual([136, 550, 62])
   })
})
