import { describe, expect, it } from 'vitest'

import { readJsonText, type JsonValue } from '../model/jsonText'
import { printedItems } from '../model/ruleEvaluation'
import { buildTreeInvoiceDocument, generatedInvoiceLines, invoiceSampleJson, TREE_TABLE_ID, type InvoiceLine } from '../pressGate/invoiceTreeDocument'
import { hiddenTreeCues, treePrintedLines } from './repeatChrome'
import { sampleTreeProblems } from './sampleProblems'
import type { TableRowBinding, TypstDocument } from '../model/types'

// The TypeScript side of a keystroke in a tree: the twin's flatten (what prints, with its trail and outline), the
// hidden-row cues and the Sample data window's two checks, at the large real invoice (136 lines, 5 levels) and at the
// 550-line table. The bounds are loose on purpose (a slow CI machine must not flake); the numbers go to the console
// and into docs/reports/nested-repeats-tr10.md. The native walk and compile are timed in the Rust suite.

function documentWith(lines: InvoiceLine[]): { document: TypstDocument; json: string; root: JsonValue } {
   const base = buildTreeInvoiceDocument({ sceneRules: true })
   if (base.press === undefined) throw new Error('the invoice has a Press')
   const json = invoiceSampleJson(lines)
   const read = readJsonText(json)
   if (!read.ok) throw new Error('the generated sample is JSON')
   const sample = { ...base.press.samples[0], json }
   return { document: { ...base, press: { ...base.press, samples: [sample], activeSample: sample.id } }, json, root: read.value }
}

function median(values: number[]): number {
   return [...values].sort((first, second) => first - second)[Math.floor(values.length / 2)]
}

function timed(runs: number, work: () => void): number {
   work()
   const times: number[] = []
   for (let run = 0; run < runs; run += 1) {
      const started = performance.now()
      work()
      times.push(performance.now() - started)
   }
   return median(times)
}

describe.each([
   { name: '136 lines', tops: 8, children: 4, grandchildren: 3, rows: 136 },
   { name: '550 lines', tops: 25, children: 3, grandchildren: 6, rows: 25 * (1 + 3 * (1 + 6)) },
])('the tree\'s TypeScript work at $name', ({ name, tops, children, grandchildren, rows }) => {
   const { document, json, root } = documentWith(generatedInvoiceLines(tops, children, grandchildren))
   const table = document.flow.find(node => node.id === TREE_TABLE_ID)
   const binding: TableRowBinding | undefined = table?.kind === 'block' ? table.rowBindings?.[0] : undefined

   it('flattens, finds the hidden rows and checks the sample in well under a frame each', () => {
      if (binding === undefined || document.press === undefined) throw new Error('the tree table holds its binding')
      expect(printedItems(document.press.fields, binding, root)).toHaveLength(rows)
      const flatten = timed(15, () => { printedItems(document.press?.fields ?? [], binding, root) })
      const lines = timed(15, () => { treePrintedLines(document, TREE_TABLE_ID) })
      const hidden = timed(15, () => { hiddenTreeCues(document, TREE_TABLE_ID) })
      const problems = timed(15, () => { sampleTreeProblems(document.press as NonNullable<typeof document.press>, json) })
      console.log(`${name}: printedItems ${flatten.toFixed(2)} ms, treePrintedLines ${lines.toFixed(2)} ms, hiddenTreeCues ${hidden.toFixed(2)} ms, sampleTreeProblems ${problems.toFixed(2)} ms`)
      expect(flatten).toBeLessThan(100)
      expect(lines).toBeLessThan(150)
      expect(hidden).toBeLessThan(150)
      expect(problems).toBeLessThan(150)
   })
})
