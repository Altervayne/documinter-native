import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource, type TypstEnvelope } from './emitDocument'
import { buildTypstFolder, type TypstFolder, type TypstFolderAsset } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import {
   BADGE_ID, buildEmptyCellDocument, buildExhibitorDocument, buildPapersDocument, buildPapersWithoutRowGapDocument, CARDS_ID, EMPTY_SAMPLE_JSON, EXHIBITOR_SAMPLES, exhibitorEnvelope, LONG_SAMPLE_JSON,
   PAPERS_ID, papersTitle, SPRING_SAMPLE_JSON,
} from './pressGate/exhibitorDocument'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { TypstDocument } from './model/types'

// The repeat pass test, first half: the exhibitor guide (a Repeat of cards, then a grid row repeated
// over the papers) and its variants, each written to a checked-in folder that the native suite
// (typst_repeat_gate_tests.rs) compiles the way stock Typst does and with the app's own compile. Each folder holds
// the preview bundle (copy labels and line probes on, the active sample as data.json) and the Single .typ with its
// sample; the cards, the papers, the French guide and the cards with a badge placed in their template add their Folder
// export, the first two the Single .typ without its sample, and those two and the badge the preview's node table. Run with UPDATE_PRESS_GATE=1 to write the folders again after a
// deliberate change.

const encoder = new TextEncoder()
const decoder = new TextDecoder()

// The fonts folder is packed by the app from the native side; only the names reach the source's opening comment.
const FONT_FILES: TypstFolderAsset[] = [
   { path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/Inter-OFL.txt', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono[wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono-OFL.txt', bytes: new Uint8Array() },
]

/** One golden folder: its document, its envelope, and which forms beside the preview and the Single .typ it holds. */
interface RepeatCase {
   folder:      string
   document:    TypstDocument
   envelope:    TypstEnvelope
   folderForm?: boolean
   inputForm?:  boolean
   /** The preview's node table, which the native suite reads the click map with. */
   nodes?:      boolean
}

const CASES: RepeatCase[] = [
   { folder: 'repeat-cards', document: buildExhibitorDocument(), envelope: exhibitorEnvelope(), folderForm: true, inputForm: true },
   { folder: 'repeat-stacked', document: buildExhibitorDocument({ columns: 1 }), envelope: exhibitorEnvelope() },
   { folder: 'repeat-filter', document: buildExhibitorDocument({ filtered: true }), envelope: exhibitorEnvelope() },
   { folder: 'repeat-empty', document: buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.empty }), envelope: exhibitorEnvelope() },
   { folder: 'repeat-no-array', document: buildExhibitorDocument({ noArray: true }), envelope: exhibitorEnvelope() },
   { folder: 'repeat-grid-row', document: buildPapersDocument(), envelope: exhibitorEnvelope('en', papersTitle()), folderForm: true, inputForm: true },
   { folder: 'repeat-french', document: buildExhibitorDocument({ language: 'fr' }), envelope: exhibitorEnvelope('fr'), folderForm: true },
   { folder: 'repeat-auto-cell', document: buildEmptyCellDocument(), envelope: exhibitorEnvelope('en', papersTitle()) },
   { folder: 'repeat-placed', document: buildExhibitorDocument({ badge: true }), envelope: exhibitorEnvelope(), folderForm: true, nodes: true },
   { folder: 'repeat-placed-behind', document: buildExhibitorDocument({ badge: true, badgeLayer: 'background' }), envelope: exhibitorEnvelope(), folderForm: true, nodes: true },
   { folder: 'repeat-grid-behind', document: buildPapersDocument('en', true), envelope: exhibitorEnvelope('en', papersTitle()), folderForm: true, nodes: true },
   { folder: 'repeat-grid-no-row-gap', document: buildPapersWithoutRowGapDocument(), envelope: exhibitorEnvelope('en', papersTitle()), nodes: true },
]

// ###########
// # HELPERS #
// ###########

function previewBundle(repeatCase: RepeatCase): ReturnType<typeof emitTypstDocument> {
   return emitTypstDocument(repeatCase.document, repeatCase.envelope, previewEmitOptions(() => null))
}

function exportFolder(repeatCase: RepeatCase): Promise<TypstFolder> {
   return buildTypstFolder(repeatCase.document, repeatCase.envelope, { fonts: FONT_FILES })
}

/** Every file of a case's golden folder, by path. */
async function caseFiles(repeatCase: RepeatCase): Promise<Map<string, Uint8Array>> {
   const slug = typstExportSlug(repeatCase.envelope.title)
   const bundle = previewBundle(repeatCase)
   const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`preview${file.path}`, encoder.encode(file.text)]))
   files.set(`single/${slug}.typ`, encoder.encode(typstDocumentSource(repeatCase.document, repeatCase.envelope)))
   if (repeatCase.inputForm === true) {
      files.set(`single-input/${slug}.typ`, encoder.encode(typstDocumentSource(repeatCase.document, repeatCase.envelope, undefined, false)))
   }
   if (repeatCase.inputForm === true || repeatCase.nodes === true) {
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
   }
   if (repeatCase.folderForm === true) {
      const folder = await exportFolder(repeatCase)
      files.set(`folder/${slug}.typ`, encoder.encode(folder.source))
      for (const file of [...folder.dataFiles, ...folder.assets]) files.set(`folder/${file.path}`, file.bytes)
   }
   return files
}

/** The exported sources of a case: every `.typ` that leaves the app. */
async function exportedSources(repeatCase: RepeatCase): Promise<string[]> {
   const sources = [typstDocumentSource(repeatCase.document, repeatCase.envelope), typstDocumentSource(repeatCase.document, repeatCase.envelope, undefined, false)]
   if (repeatCase.folderForm === true) sources.push((await exportFolder(repeatCase)).source)
   return sources
}

// #########
// # TESTS #
// #########

describe.each(CASES)('the repeat golden folder $folder', repeatCase => {
   it('is the checked-in folder: the preview bundle, the Single .typ and, where it applies, the Folder export', async () => {
      expectGolden(new URL(`${repeatCase.folder}/`, GATE_FOLDER), await caseFiles(repeatCase))
   })

   it('writes no copy label into any source that leaves the app', async () => {
      for (const source of await exportedSources(repeatCase)) {
         expect(source).not.toContain('label(')
         expect(source).not.toContain('rep-')
      }
   })
})

describe('the repeat golden folders', () => {
   it('label each copy in the preview only, by the Repeat or the grid and the item index', () => {
      const cards = previewBundle(CASES[0]).main
      expect(cards).toContain(`#label("rep-${CARDS_ID}-" + str(row-index))]`)
      expect(cards).toContain(`let row-copy = label("rep-${PAPERS_ID}-" + str(row-index))`)
      expect(cards).toContain('let printed-rows = rows("exhibitors").enumerate()\n')
      expect(previewBundle(CASES[2]).main).toContain('let printed-rows = rows("exhibitors").enumerate().filter(((_, item)) => hall-a(item))\n')
   })

   it('print a repeated grid row whose items take a background as one band: the gaps moved into the cells, its ends past the grid', () => {
      const papers = previewBundle(CASES[5]).main
      expect(papers).toContain('[#pad(x: -2mm, y: -2mm / 2)[#grid(\n  columns: (2mm, auto, auto, 1fr, auto, 2mm),\n  column-gutter: 0pt,\n  inset: (x: 4mm / 2, y: 2mm / 2),\n  row-gutter: 0pt,')
      expect(papers).toContain('grid.cell(inset: 0pt, stroke: (left: none, top: none, bottom: none), ..if premium(row) { (fill: rgb("#eef1f0")) })[],')
      expect(papers).toContain('grid.cell(inset: 0pt, stroke: (right: none, top: none, bottom: none), ..if premium(row) { (fill: rgb("#eef1f0")) })[],\n    )\n  },\n)]]')
      expect(papers).not.toContain('column-gutter: 4mm')
      const plain = buildPapersDocument()
      const grid = plain.flow[1]
      const untinted: TypstDocument = { ...plain, flow: [plain.flow[0], grid.kind === 'grid' && grid.repeat !== undefined ? { ...grid, repeat: { array: grid.repeat.array } } : grid] }
      const source = emitTypstDocument(untinted, CASES[5].envelope, previewEmitOptions(() => null)).main
      expect(source).toContain('column-gutter: 4mm')
      expect(source).toContain('columns: (auto, auto, 1fr, auto),')
      expect(source).not.toContain('inset: (')
      expect(source).not.toContain('#pad(')
   })

   it('count the band\'s ends out of a share of the grid\'s width', () => {
      const document = buildPapersDocument()
      const grid = document.flow[1]
      if (grid.kind !== 'grid') throw new Error('the papers row is a grid')
      const shared: TypstDocument = { ...document, flow: [document.flow[0], { ...grid, columns: [{ kind: 'percent', value: 20 }, { kind: 'length', length: { unit: 'mm', value: 30 } }, { kind: 'fr', value: 1 }, { kind: 'auto' }] }] }
      const source = emitTypstDocument(shared, CASES[5].envelope, previewEmitOptions(() => null)).main
      expect(source).toContain('columns: (2mm, 20% - 20% * 2 * 2mm, 30mm, 1fr, auto, 2mm),')
   })

   it('keep each repeated row on one page unless the grid lets its rows split', () => {
      const papers = previewBundle(CASES[5]).main
      expect(papers.match(/#block\(breakable: false\)\[/g)).toHaveLength(4)
      expect(papers).not.toContain('#block[')
      const document = buildPapersDocument()
      const grid = document.flow[1]
      if (grid.kind !== 'grid') throw new Error('the papers row is a grid')
      const split: TypstDocument = { ...document, flow: [document.flow[0], { ...grid, splitRows: true }] }
      const source = emitTypstDocument(split, CASES[5].envelope, previewEmitOptions(() => null)).main
      expect(source).not.toContain('breakable: false')
      expect(source.match(/#block\[/g)).toHaveLength(4)
   })

   it('keep the flow\'s block spacing between the copies of a repeated grid row with no row gap, and leave a plain grid as it is', async () => {
      const gapless = CASES[11]
      for (const source of [previewBundle(gapless).main, ...await exportedSources(gapless)]) {
         expect(source).toContain('[#pad(x: -2mm, y: -1.2em / 2)[#grid(')
         expect(source).toContain('  column-gutter: 0pt,\n  inset: (x: 4mm / 2, y: 1.2em / 2),\n  row-gutter: 0pt,')
      }
      const papers = previewBundle(CASES[5]).main
      expect(papers).toContain('inset: (x: 4mm / 2, y: 2mm / 2),')
      expect(papers).not.toContain('1.2em')
      const document = buildPapersWithoutRowGapDocument()
      const grid = document.flow[1]
      if (grid.kind !== 'grid') throw new Error('the papers row is a grid')
      const { repeat: _repeat, ...plainGrid } = grid
      const untinted: TypstDocument = { ...document, flow: [document.flow[0], { ...grid, repeat: { array: 'papers' } }] }
      expect(emitTypstDocument(untinted, gapless.envelope, previewEmitOptions(() => null)).main).toContain('  column-gutter: 4mm,\n  row-gutter: 1.2em,')
      const plain: TypstDocument = { ...document, flow: [document.flow[0], plainGrid] }
      expect(emitTypstDocument(plain, gapless.envelope, previewEmitOptions(() => null)).main).not.toContain('row-gutter')
   })

   it('wrap a flow item of the template in a box carrying its copy label in the preview, and write it bare in an export', async () => {
      const badgeCase = CASES[8]
      const marker = '#flow-item-marker(left, dx: 56mm, dy: 0.5mm)['
      const preview = previewBundle(badgeCase).main
      expect(preview).toContain(`${marker}#box[#box[#box(width: 20mm`)
      expect(preview).toContain(`] <place-${BADGE_ID}>]#label("rep-${CARDS_ID}-" + str(row-index))]`)
      for (const source of await exportedSources(badgeCase)) {
         expect(source).toContain(`${marker}#box[#box(width: 20mm`)
         expect(source).not.toContain(`${marker}#box[#box[`)
      }
   })

   it('hold a flow item behind the text in its copy, above the background of the copy, in the preview and every export alike', async () => {
      const behindCase = CASES[9]
      const held = '#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 56mm, dy: 0.5mm)[#box[#box(width: 20mm'
      const preview = previewBundle(behindCase).main
      expect(preview).toContain(held)
      expect(preview).toContain(`] <place-${BADGE_ID}>]]`)
      for (const source of [preview, ...await exportedSources(behindCase)]) {
         expect(source).toContain(held)
         // No marker is left, so no page draws flow items and the helpers are not written.
         expect(source).not.toContain('flow-item-marker')
         expect(source).not.toContain('flow-items(')
      }
   })

   it('hold a flow item behind the text in an `auto` cell of a repeated row at the width of its content, and in a copy at the full width', () => {
      const cell = previewBundle(CASES[10]).main
      expect(cell).toContain('#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#box(width: 9mm')
      expect(cell).not.toContain('#block(sticky: true, below: 0pt, width: 100%)')
      expect(previewBundle(CASES[9]).main).toContain('#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 56mm')
   })

   it('mark the Repeat and the repeated grid in the node table, and no other row', () => {
      const rows = nodeTable(previewBundle(CASES[0]).sourceMap).filter(row => row.repeat === true).map(row => row.id)
      expect(rows).toEqual([CARDS_ID, PAPERS_ID])
   })

   it('write nothing for a Repeat with no array', () => {
      const bundle = previewBundle(CASES[4])
      expect(bundle.main).not.toContain('rows("exhibitors")')
      expect(nodeTable(bundle.sourceMap).map(row => row.id)).not.toContain(CARDS_ID)
   })

   it('give the preview the active sample, and the Folder every sample', async () => {
      const data = (repeatCase: RepeatCase): string | undefined => bundleFiles(previewBundle(repeatCase)).find(file => file.path === '/data.json')?.text
      expect(data(CASES[0])).toBe(SPRING_SAMPLE_JSON)
      expect(data(CASES[3])).toBe(EMPTY_SAMPLE_JSON)
      const folder = await exportFolder(CASES[0])
      expect(folder.dataFiles.map(file => file.path)).toEqual([
         'data.json', 'data.schema.json', 'samples/spring-fair.json', 'samples/long-texts.json', 'samples/no-exhibitors.json', 'README.md',
      ])
      expect(decoder.decode(folder.dataFiles[3].bytes)).toBe(LONG_SAMPLE_JSON)
   })
})
