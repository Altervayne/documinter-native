import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, type QuarantinedNode, type TypstEmitOptions, type TypstEnvelope } from './emitDocument'
import { TEST_ENVELOPE, promotedDocument } from './emitTestDocuments'
import { buildPressFixture, buildRepeatFixture, buildRichDocumintSource, buildTypstFixture } from './model/fixtures'
import { walkDocument } from './model/nodeIndex'
import { editText } from './model/textEdits'
import { bandOverflowDocument } from './pressGate/bandOverflowDocument'
import { cellDropsDocument } from './pressGate/cellDropsDocument'
import { buildColorsDocument } from './pressGate/colorsDocument'
import { buildEmptyCellDocument, buildExhibitorDocument, buildPapersDocument, buildPapersWithoutRowGapDocument } from './pressGate/exhibitorDocument'
import { buildImagesDocument } from './pressGate/imagesDocument'
import { buildInvoiceDocument } from './pressGate/invoiceDocument'
import { buildTreeInvoiceDocument } from './pressGate/invoiceTreeDocument'
import { buildReminderDocument } from './pressGate/reminderDocument'
import { buildSampleCellsDocument } from './pressGate/sampleCellsDocument'
import { buildStatementDocument } from './pressGate/statementDocument'
import { typingFixture } from './typingFixtures'
import type { FlowNode, NodeId, TypstDocument } from './model/types'

// The emit cache against the emitter written afresh: every test document, under every option set the app emits
// with, cold, warm, and after a run of edits (typed text with markup characters, a removed node, a reordered flow,
// a new style, the dark theme, quarantined nodes, image paths that move). Each emit must equal the uncached one,
// files and source map alike.

const ENVELOPE: TypstEnvelope = { ...TEST_ENVELOPE, pageWords: { page: 'Page', of: 'of' }, missingImage: 'Missing image' }

const TEXT_EDITS_PER_DOCUMENT = 6

// Characters whose escape depends on their neighbours, typed into the middle of a leaf.
const TYPED = '*/#_ $'

function assetPaths(prefix: string): (dataUrl: string) => string | null {
   return dataUrl => (dataUrl.startsWith('data:image/png') ? `/assets/${prefix}-${dataUrl.length}.png` : null)
}

const OPTION_SETS: { name: string; options: () => TypstEmitOptions }[] = [
   { name: 'standalone',         options: () => ({}) },
   { name: 'standalone, input',  options: () => ({ layout: 'standalone', pressData: 'input' }) },
   { name: 'project',            options: () => projectEmitOptions(assetPaths('project')) },
   { name: 'preview',            options: () => previewEmitOptions(assetPaths('preview'), new Map()) },
]

async function testDocuments(): Promise<{ name: string; document: TypstDocument }[]> {
   return [
      { name: 'typst fixture', document: buildTypstFixture() },
      { name: 'press fixture', document: buildPressFixture() },
      { name: 'repeat fixture', document: buildRepeatFixture() },
      { name: 'promoted documint', document: promotedDocument(buildRichDocumintSource()) },
      { name: 'invoice en', document: buildInvoiceDocument('en') },
      { name: 'invoice fr', document: buildInvoiceDocument('fr') },
      { name: 'tree invoice', document: buildTreeInvoiceDocument() },
      { name: 'tree invoice, scene rules', document: buildTreeInvoiceDocument({ sceneRules: true }) },
      { name: 'exhibitor', document: buildExhibitorDocument() },
      { name: 'papers', document: buildPapersDocument() },
      { name: 'papers without row gap', document: buildPapersWithoutRowGapDocument() },
      { name: 'empty cell', document: buildEmptyCellDocument() },
      { name: 'colors', document: buildColorsDocument() },
      { name: 'images', document: buildImagesDocument() },
      { name: 'reminder', document: buildReminderDocument() },
      { name: 'sample cells', document: buildSampleCellsDocument() },
      { name: 'statement', document: buildStatementDocument() },
      { name: 'cell drops', document: cellDropsDocument() },
      { name: 'band overflow', document: await bandOverflowDocument() },
      { name: 'letter', document: typingFixture('letter').document },
      { name: 'typing tree', document: typingFixture('tree').document },
      { name: 'memoir 20', document: typingFixture('memoir-20').document },
      { name: 'styled', document: typingFixture('styled').document },
      { name: 'styled-data', document: typingFixture('styled-data').document },
      { name: 'styled-own', document: typingFixture('styled-own').document },
      { name: 'styled-captions', document: typingFixture('styled-captions').document },
      { name: 'contents', document: typingFixture('contents').document },
   ]
}

function expectSameEmit(document: TypstDocument, options: TypstEmitOptions, envelope: TypstEnvelope = ENVELOPE): void {
   const cached = emitTypstDocument(document, envelope, options)
   const fresh = emitTypstDocument(document, envelope, { ...options, cache: false })
   expect(cached).toStrictEqual(fresh)
}

/** The ids of the leaves holding rich text, in document order. */
function richTextLeaves(document: TypstDocument): { id: NodeId; length: number }[] {
   const found: { id: NodeId; length: number }[] = []
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block' && Array.isArray(node.richText)) found.push({ id: node.id, length: node.richText.reduce((total, run) => total + run.text.length, 0) })
   })
   return found
}

function typedInto(document: TypstDocument, leaf: { id: NodeId; length: number }): TypstDocument {
   return editText(document, { nodeId: leaf.id, field: { kind: 'richText' }, splice: { offset: Math.floor(leaf.length / 2), deleteLength: 0, insert: TYPED } }).document
}

function firstRemovable(flow: readonly FlowNode[]): number {
   return flow.findIndex(node => node.kind !== 'break')
}

/** The first top-level node holding a rule: removing it renames the generated conditions the others test. */
function firstWithRule(flow: readonly FlowNode[]): number {
   return flow.findIndex(node => JSON.stringify(node).includes('"condition"'))
}

function editSequence(start: TypstDocument): TypstDocument[] {
   const documents: TypstDocument[] = []
   let document = start
   const ruled = firstWithRule(document.flow)
   if (ruled !== -1) {
      document = { ...document, flow: document.flow.filter((_node, index) => index !== ruled) }
      documents.push(document)
   }
   for (const leaf of richTextLeaves(start).slice(0, TEXT_EDITS_PER_DOCUMENT)) {
      document = typedInto(document, leaf)
      documents.push(document)
   }
   const removable = firstRemovable(document.flow)
   if (removable !== -1) {
      document = { ...document, flow: document.flow.filter((_node, index) => index !== removable) }
      documents.push(document)
   }
   if (document.flow.length > 1) {
      document = { ...document, flow: [document.flow[document.flow.length - 1], ...document.flow.slice(0, -1)] }
      documents.push(document)
   }
   document = { ...document, styles: { ...document.styles, base: document.styles.base === 'documint' ? 'plain' : 'documint' } }
   documents.push(document)
   // Only what a node reads of the styles is in its key: the space a style gives a heading, the title's look, Body's
   // Justify.
   for (const styles of [
      { text: { ...document.styles.text, justify: true } },
      { named: { h1: { spaceAbovePt: 21 }, h2: { spaceBelowPt: 5 }, title: { sizePt: 23 } } },
      { named: { h1: { color: '#1f2a44' }, quote: { spaceAbovePt: 8 } }, accent: '#8a3b12' },
   ]) {
      document = { ...document, styles: { ...document.styles, ...styles } }
      documents.push(document)
   }
   return documents
}

/** A quarantine holding the first top-level node as a stub, the second as its own last good version and the
 *  third as an error panel. */
function quarantineOf(document: TypstDocument): Map<NodeId, QuarantinedNode> {
   const nodes = document.flow.filter(node => node.kind !== 'break')
   const quarantine = new Map<NodeId, QuarantinedNode>()
   if (nodes[0] !== undefined) quarantine.set(nodes[0].id, { kind: 'stub', heightPt: 20 })
   if (nodes[1] !== undefined) quarantine.set(nodes[1].id, { kind: 'lastGood', node: nodes[1] })
   if (nodes[2] !== undefined) quarantine.set(nodes[2].id, { kind: 'errorPanel', header: 'Error', message: 'Broken', hints: [], hintPrefix: 'Hint: ', moreErrors: null })
   return quarantine
}

describe('the emit cache', () => {
   it('writes what the emitter writes afresh, cold, warm and after every edit', async () => {
      for (const { name, document } of await testDocuments()) {
         for (const set of OPTION_SETS) {
            const context = `${name}, ${set.name}`
            expect(() => {
               expectSameEmit(document, set.options())
               expectSameEmit(document, set.options())
               for (const edited of editSequence(document)) expectSameEmit(edited, set.options())
            }, context).not.toThrow()
         }
      }
   }, 60000)

   it('follows the theme and the page words of the envelope', async () => {
      for (const { document } of await testDocuments()) {
         expectSameEmit(document, previewEmitOptions(assetPaths('preview'), new Map()))
         expectSameEmit(document, previewEmitOptions(assetPaths('preview'), new Map()), { ...ENVELOPE, docTheme: 'dark' })
         expectSameEmit(document, previewEmitOptions(assetPaths('preview'), new Map()), { ...ENVELOPE, pageWords: { page: 'Seite', of: 'von' } })
      }
   })

   it('writes quarantined nodes afresh, and the others again once the quarantine lifts', async () => {
      for (const { document } of await testDocuments()) {
         expectSameEmit(document, previewEmitOptions(assetPaths('preview'), new Map()))
         expectSameEmit(document, previewEmitOptions(assetPaths('preview'), quarantineOf(document)))
         expectSameEmit(document, { ...projectEmitOptions(assetPaths('project'), quarantineOf(document)) })
         expectSameEmit(document, previewEmitOptions(assetPaths('preview'), new Map()))
      }
   })

   it('asks the asset resolver again and writes a node afresh when its answer moved', async () => {
      for (const { document } of await testDocuments()) {
         expectSameEmit(document, previewEmitOptions(assetPaths('first'), new Map()))
         expectSameEmit(document, previewEmitOptions(assetPaths('second'), new Map()))
         expectSameEmit(document, previewEmitOptions(() => null, new Map()))
      }
   })

   it('reuses an unchanged node of the main flow by identity', () => {
      const { document, envelope, edit } = typingFixture('memoir-20')
      const options = previewEmitOptions(() => null, new Map())
      const before = emitTypstDocument(document, envelope, options)
      const edited = editText(document, edit).document
      const after = emitTypstDocument(edited, envelope, options)
      expect(after).toStrictEqual(emitTypstDocument(edited, envelope, { ...options, cache: false }))
      const untouched = before.sourceMap.leaves.find(leaf => leaf.nodeId === 'chapter-3-p4')
      expect(after.sourceMap.leaves.find(leaf => leaf.nodeId === 'chapter-3-p4')?.modelText).toBe(untouched?.modelText)
   })
})
