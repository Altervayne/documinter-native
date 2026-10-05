import { describe, it, expect } from 'vitest'

import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { BlockNode, FlowNode, PageMaster, PlacedNode, SlotOverflow } from './model/types'

// The page template pass test, first half: a three-page letter whose master fills every page, the first page and
// the following pages, with page numbers in a page item, address windows of every overflow rule, a first-page
// content start, and a turned, framed stamp anchored in the flow before a right-aligned table. Its preview bundle,
// node table and standalone .typ are written to a checked-in folder the native suite (typst_master_forms_tests.rs)
// compiles: the side-file masters against the same lists written in place, the page scopes, the content start,
// the stamp across a page end, and the overflow of each window. A second document switches to a landscape master
// mid-flow, with a flow item in front of the text and one behind it on the new master's page, so every page rule
// is shown to draw them. Run with UPDATE_PRESS_GATE=1 to write the folders again after a deliberate change.

const MASTERS_FOLDER = new URL('masters/', GATE_FOLDER)
const SWITCH_FOLDER = new URL('master-switch/', GATE_FOLDER)

const encoder = new TextEncoder()

const WORDS = [
   'label', 'harvest', 'vintage', 'print', 'proof', 'paper', 'colour', 'bottle', 'cellar', 'estate', 'press', 'ink',
   'design', 'layout', 'margin', 'letter', 'invoice', 'client', 'order', 'panel', 'gold', 'foil', 'embossed', 'run',
]

// ###########
// # HELPERS #
// ###########

/** `count` words picked by a fixed linear sequence from `seed`, so the text never changes between runs. */
function words(seed: number, count: number): string {
   const picked: string[] = []
   let state = seed
   for (let index = 0; index < count; index += 1) {
      state = (state * 1103515245 + 12345) % 2147483648
      picked.push(WORDS[Math.floor(state / 65536) % WORDS.length])
   }
   const sentence = picked.join(' ')
   return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
}

function paragraph(id: string, text: string): BlockNode {
   return leaf(id, 'p', { richText: [{ text }] })
}

function millimetres(value: number): { unit: 'mm'; value: number } {
   return { unit: 'mm', value }
}

/** An address window on the first page: a slot of `text` in a 85 x 12 mm frame under its overflow rule. */
function addressWindow(id: string, top: number, overflow: SlotOverflow, text: string): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: millimetres(110), dy: millimetres(top), width: millimetres(85), height: millimetres(12),
      body: [{ kind: 'block', id: `${id}-slot`, type: 'p', richText: [{ text }], slot: { label: 'Address', placeholder: '', overflow } }],
   }
}

function letterMaster(): PageMaster {
   const address = 'Domaine des Aubiers\nClaire Vasseur\n12 chemin des Aubiers\n69430 Beaujeu, France'
   return {
      id: 'letter', name: 'Letter', paper: 'a4', margins: { top: 29, right: 20, bottom: 25, left: 25 },
      firstContentTop: millimetres(51),
      header: [paragraph('running-header', 'Atelier Moreau, running header')],
      footer: [{ kind: 'pageNumber', id: 'footer-number', style: 'pageOf' }],
      items: [
         { kind: 'placed', id: 'logo', align: 'top-left', dx: millimetres(18), dy: millimetres(8), width: millimetres(30), layer: 'background', body: [paragraph('logo-text', 'LOGO')] },
         { kind: 'placed', id: 'corner', align: 'bottom-right', dx: millimetres(-10), dy: millimetres(-8), body: [{ kind: 'pageNumber', id: 'corner-number', style: 'slash' }] },
      ],
      first: {
         header: [paragraph('first-header', 'First page header')],
         items: [
            { kind: 'placed', id: 'watermark', align: 'center', dx: millimetres(0), dy: millimetres(0), rotation: -30, layer: 'background', body: [paragraph('watermark-text', 'WATERMARK')] },
            addressWindow('window-clip', 45, 'clip', address),
            addressWindow('window-warn', 60, 'warn', address),
            addressWindow('window-shrink', 75, 'shrink', 'Domaine des Aubiers\nClaire Vasseur\n12 chemin des Aubiers'),
            addressWindow('window-floor', 90, 'shrink', `${address}\n${address}`),
            addressWindow('window-fits', 105, 'warn', 'Claire Vasseur'),
         ],
      },
      following: {
         header: [paragraph('following-header', 'Following pages header')],
         items: [{ kind: 'placed', id: 'copy', align: 'top-right', dx: millimetres(-20), dy: millimetres(12), body: [paragraph('copy-text', 'COPY')] }],
      },
   }
}

function letterFlow(): FlowNode[] {
   const filler = (from: number, count: number): BlockNode[] => Array.from({ length: count }, (_, index) => paragraph(`filler-${from + index}`, words(from + index, 60)))
   return [
      paragraph('intro', 'First line of the flow.'),
      ...filler(1, 11),
      {
         kind: 'placed', id: 'stamp', dx: millimetres(20), dy: millimetres(4), rotation: -10, width: millimetres(44), height: millimetres(20),
         frame: { stroke: { widthPt: 2, color: '#c0392b' }, radius: millimetres(3) },
         body: [leaf('stamp-text', 'p', { richText: [{ text: 'PAID', bold: true, color: '#c0392b' }], align: 'center' })],
      },
      leaf('totals', 'table', {
         align: 'right',
         richRows: [[[{ text: 'Subtotal' }], [{ text: '16,575.00' }]], [[{ text: 'Total due' }], [{ text: '19,890.00' }]]],
         columnWidths: [{ kind: 'auto' }, { kind: 'auto' }],
      }),
      ...filler(12, 8),
   ]
}

/** A portrait master, then a landscape one with a badge in front of the text. */
function switchMasters(): PageMaster[] {
   const margins = { top: 20, right: 20, bottom: 20, left: 20 }
   return [
      { id: 'portrait', name: 'Portrait', paper: 'a4', margins, items: [] },
      {
         id: 'landscape', name: 'Landscape', paper: 'a4', landscape: true, margins,
         items: [{ kind: 'placed', id: 'badge', align: 'top-left', dx: millimetres(60), dy: millimetres(28), body: [paragraph('badge-text', 'BADGE')] }],
      },
   ]
}

/** A framed flow item over the paragraph it is anchored to. */
function coveringItem(id: string, text: string, fields: Partial<PlacedNode> = {}): PlacedNode {
   return {
      kind: 'placed', id, dx: millimetres(10), dy: millimetres(0), width: millimetres(90), height: millimetres(24),
      frame: { fill: '#ff0000' }, body: [paragraph(`${id}-text`, text)], ...fields,
   }
}

function switchFlow(): FlowNode[] {
   return [
      paragraph('opening', 'Opening line on the portrait page.'),
      { kind: 'break', id: 'switch', break: 'page', master: 'landscape' },
      coveringItem('late', 'LATE'),
      paragraph('late-anchor', words(40, 90)),
      coveringItem('under', 'UNDER', { layer: 'background' }),
      paragraph('under-anchor', words(41, 90)),
   ]
}

// #########
// # TESTS #
// #########

describe('the page template pass test', () => {
   const document = flowDocument(letterFlow(), { masters: [letterMaster()] })

   it('writes the letter to the checked-in golden folder: its preview bundle, node table and standalone .typ', () => {
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      expectGolden(MASTERS_FOLDER, files)
   })

   it('writes one side file per list of the master, and asks the native side to measure each sized frame', () => {
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))
      expect(bundle.sideFiles.map(file => file.path)).toEqual([
         '/master/letter/every/background.typ', '/master/letter/every/footer.typ', '/master/letter/every/foreground.typ',
         '/master/letter/every/header.typ', '/master/letter/first/background.typ', '/master/letter/first/foreground.typ',
         '/master/letter/first/header.typ', '/master/letter/following/foreground.typ', '/master/letter/following/header.typ',
         '/template.typ',
      ])
      const measured = nodeTable(bundle.sourceMap).filter(row => row.measuresOverflow === true).map(row => row.id)
      expect(measured).toEqual(['stamp', 'window-clip', 'window-warn', 'window-shrink', 'window-floor', 'window-fits'])
   })

   it('writes a document switching masters mid-flow to the checked-in golden folder, each page rule drawing the flow items', () => {
      const switched = flowDocument(switchFlow(), { masters: switchMasters() })
      const bundle = emitTypstDocument(switched, TEST_ENVELOPE, projectEmitOptions(() => null))
      const rules = bundle.main.split('\n').filter(line => line.includes('#set page('))
      expect(rules).toHaveLength(2)
      for (const rule of rules) expect(rule).toMatch(/flow-items\("behind"\).*flow-items\("front"\) ?\}?\)$/)
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      expectGolden(SWITCH_FOLDER, files)
   })
})
