import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE, testMaster } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { buildPressFixture, compare, visibility } from './model/fixtures'
import { insertAnchoredShape } from './model/placedOperations'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { NewShape } from './model/placedOperations'
import type { BlockNode, Length, NodeId, TypstDocument } from './model/types'

// The anchored shapes pass test, first half: shapes of the main flow, each anchored to a paragraph and behind the text:
// a card under its paragraph, a line, an open and a closed path, a badge on a right-aligned paragraph, and a panel on
// a paragraph of a later page. The preview bundle, its node table, the standalone .typ and each shape's anchor,
// offsets and size (expected.json) are written to a checked-in folder the native suite (typst_anchored_shapes_tests.rs)
// compiles. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const ANCHORED_SHAPES_FOLDER = new URL('anchored-shapes/', GATE_FOLDER)

const encoder = new TextEncoder()

const SENTENCE = 'A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.'

function millimetres(value: number): Length {
   return { unit: 'mm', value }
}

/** Each shape: its id, its anchor, the page and side it lands on, and what it draws. */
const SHAPES: readonly { id: NodeId; anchorId: NodeId; page: number; side: 'left' | 'right'; drop: NewShape }[] = [
   {
      id: 'card', anchorId: 'text-1', page: 0, side: 'left',
      drop: { shape: { kind: 'rectangle' }, at: { dx: millimetres(-2), dy: millimetres(-2) }, width: millimetres(120), height: millimetres(16), frame: { fill: '#e8eef6', radius: millimetres(3) } },
   },
   {
      id: 'rule', anchorId: 'text-2', page: 0, side: 'left',
      drop: { shape: { kind: 'line' }, at: { dx: millimetres(0), dy: millimetres(-3) }, width: millimetres(60), frame: { stroke: { widthPt: 1, color: '#7d8a9c' } } },
   },
   {
      id: 'swoosh', anchorId: 'text-2', page: 0, side: 'left',
      drop: {
         shape: { kind: 'path', closed: false, nodes: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }] },
         at: { dx: millimetres(70), dy: millimetres(4) }, width: millimetres(30), height: millimetres(10), frame: { stroke: { widthPt: 1, color: '#7d8a9c' } },
      },
   },
   {
      id: 'flag', anchorId: 'text-3', page: 0, side: 'left',
      drop: {
         shape: { kind: 'path', closed: true, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0.5 }, { x: 0, y: 1 }] },
         at: { dx: millimetres(10), dy: millimetres(1) }, width: millimetres(20), height: millimetres(12), frame: { fill: '#e5b84c' },
      },
   },
   {
      id: 'badge', anchorId: 'totals', page: 0, side: 'right',
      drop: { shape: { kind: 'star', points: 5, innerRatio: 0.45 }, at: { dx: millimetres(-5), dy: millimetres(-1) }, width: millimetres(30), height: millimetres(28.5), frame: { fill: '#e5b84c' } },
   },
   {
      id: 'panel', anchorId: 'later', page: 1, side: 'left',
      drop: { shape: { kind: 'ellipse' }, at: { dx: millimetres(5), dy: millimetres(0) }, width: millimetres(50), height: millimetres(20), frame: { fill: '#c0392b' } },
   },
]

function report(): TypstDocument {
   const paragraph = (id: NodeId, fields: Partial<BlockNode> = {}): BlockNode => leaf(id, 'p', { richText: [{ text: `${SENTENCE} ${SENTENCE}` }], ...fields })
   const document = flowDocument([
      paragraph('text-1'), paragraph('text-2'), paragraph('text-3'),
      // One line only: the box of right-aligned text that wraps reaches past the margin, which moves the drop's reference.
      leaf('totals', 'p', { richText: [{ text: 'Total due' }], align: 'right' }),
      { kind: 'break', id: 'break', break: 'page' }, paragraph('opening'), paragraph('later'),
   ], { masters: [testMaster()], styles: { base: 'plain', headingNumbering: 'none' } })
   return SHAPES.reduce((current, { id, anchorId, drop }) => insertAnchoredShape(current, anchorId, id, drop).document, document)
}

describe('the anchored shapes pass test', () => {
   it('writes the preview bundle, its node table, the export and each shape\'s anchor to the checked-in golden folder', () => {
      const document = report()
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null))
      const expected = SHAPES.map(({ id, anchorId, page, side, drop }) => ({
         id, anchor: anchorId, page, side, dx: drop.at.dx.value, dy: drop.at.dy.value, width: drop.width.value, height: drop.height?.value ?? 0,
      }))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      files.set('expected.json', encoder.encode(`${JSON.stringify(expected, null, 2)}\n`))
      expectGolden(ANCHORED_SHAPES_FOLDER, files)
   })

   it('leaves each shape\'s marker right before its anchor, on the layer behind the text', () => {
      const source = typstDocumentSource(report(), TEST_ENVELOPE)
      expect(source.match(/#flow-item-marker\([^\n]*layer: "behind"\)/g)).toHaveLength(SHAPES.length)
      expect(source).toMatch(/#flow-item-marker\(right, dx: -5mm, dy: -1mm, layer: "behind"\)\[[^\n]*\n\n#align\(right\)/)
   })

   it('writes a Show when on an anchored shape around its marker, its anchor printing either way', () => {
      const fixture = buildPressFixture()
      const placed = insertAnchoredShape({ ...fixture, flow: [leaf('note', 'p', { richText: [{ text: 'Note' }] })] }, 'note', 'card', SHAPES[0].drop).document
      const flow = placed.flow.map(node => (node.kind === 'placed' ? { ...node, rules: visibility('showWhen', compare('total', 'greater', 10), 'large') } : node))
      const { main } = emitTypstDocument({ ...placed, flow }, TEST_ENVELOPE, projectEmitOptions(() => null))
      expect(main).toMatch(/#if large \[\s*#flow-item-marker\(left, dx: -2mm, dy: -2mm, layer: "behind"\)\[[^\n]*#rect\([^\n]*\s*\]\n\nNote/)
   })
})
