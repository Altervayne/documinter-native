import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { BlockNode, Length, PageMaster, PlacedFrame, PlacedNode, PlacedShape, TypstDocument } from './model/types'

// The shapes pass test, first half: a letterhead whose template draws its decor with shape items of every kind (a
// header band, a translucent halo on it, a rule, a star seal at 40 % opacity, a dashed hexagon with round caps and
// joins, a rounded card, a turned star, two rectangles overlapping behind the text, one in front of it, and an ellipse
// on the first page only) over two pages of text. Its preview bundle, node table and standalone .typ are written to a
// checked-in folder the native suite (typst_shapes_tests.rs) compiles: each item's box against its frame, the frame
// items each kind draws, the stroke parts, the scaled alpha and the paint order. The stock check compiles the export
// with the official binary and probes its pixels. Run with UPDATE_PRESS_GATE=1 to write the folder again after a
// deliberate change.

const SHAPES_FOLDER = new URL('shapes/', GATE_FOLDER)

const encoder = new TextEncoder()

const WORDS = ['band', 'seal', 'rule', 'halo', 'paper', 'letter', 'margin', 'stroke', 'fill', 'layer', 'order', 'frame', 'page', 'decor']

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

function millimetres(value: number): Length {
   return { unit: 'mm', value }
}

/** A shape page item at (x, y) mm from the page's top left, `width` x `height` mm (no height for a line). */
function shape(id: string, kind: PlacedShape, x: number, y: number, width: number, height: number | null, frame: PlacedFrame, fields: Partial<PlacedNode> = {}): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: millimetres(x), dy: millimetres(y), width: millimetres(width),
      ...(height === null ? {} : { height: millimetres(height) }), layer: 'background', frame, shape: kind, body: [], ...fields,
   }
}

/** The item in front of the text, which stores no layer. */
function inFront(item: PlacedNode): PlacedNode {
   const { layer: _layer, ...front } = item
   return front
}

function letterhead(): PageMaster {
   return {
      id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 45, right: 75, bottom: 25, left: 25 },
      items: [
         shape('band', { kind: 'rectangle' }, 0, 0, 210, 30, { fill: '#1b365d' }, { lock: 'position' }),
         shape('halo', { kind: 'ellipse' }, 13.5, 2, 26, 26, { fill: '#ffffff33' }),
         shape('rule', { kind: 'line' }, 25, 38, 160, null, { stroke: { widthPt: 0.75, color: '#7d8a9c' } }),
         shape('seal', { kind: 'star', points: 5, innerRatio: 0.45 }, 160, 40, 30, 28.5, { fill: '#e5b84c' }, { opacity: 0.4 }),
         shape('hexagon', { kind: 'polygon', sides: 6 }, 160, 80, 26, 30, {
            fill: '#e8eef6', stroke: { widthPt: 1.5, color: '#1b365d', dash: 'dashed', cap: 'round', join: 'round' },
         }),
         shape('card', { kind: 'rectangle' }, 150, 120, 50, 30, { fill: '#e8eef6', stroke: { widthPt: 1, color: '#7d8a9c' }, radius: millimetres(4) }),
         shape('turned', { kind: 'star', points: 5, innerRatio: 0.5 }, 165, 160, 20, 19, { fill: '#1b365d' }, { rotation: 20 }),
         shape('under-a', { kind: 'rectangle' }, 150, 200, 30, 20, { fill: '#c0392b' }),
         shape('under-b', { kind: 'rectangle' }, 165, 210, 30, 20, { fill: '#2980b9' }),
         inFront(shape('front', { kind: 'rectangle' }, 25, 60, 40, 10, { fill: '#e67e22' })),
      ],
      first: { items: [shape('first-mark', { kind: 'ellipse' }, 150, 250, 40, 15, { fill: '#2dcea8' })] },
   }
}

function letterFlow(): BlockNode[] {
   return Array.from({ length: 16 }, (_, index) => leaf(`text-${index + 1}`, 'p', { richText: [{ text: words(index + 1, 70) }] }))
}

function shapesDocument(): TypstDocument {
   return flowDocument(letterFlow(), { masters: [letterhead()], styles: { base: 'plain', headingNumbering: 'none' } })
}

describe('the shapes pass test', () => {
   it('writes the preview bundle, its node table and the export to the checked-in golden folder', () => {
      const document = shapesDocument()
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      expectGolden(SHAPES_FOLDER, files)
   })

   it('writes native shapes only, with no clip, no label of the app and no helper in the export', () => {
      const source = typstDocumentSource(shapesDocument(), TEST_ENVELOPE)
      expect(source).not.toMatch(/<place-|clip|shrink-fit|flow-item/)
      expect(source.match(/#rect\(/g)).toHaveLength(5)
      expect(source.match(/#ellipse\(/g)).toHaveLength(2)
      expect(source.match(/line\(length: 100%/g)).toHaveLength(1)
      expect(source.match(/polygon\(/g)).toHaveLength(3)
      expect(source).toContain('stroke: (paint: rgb("#1b365d"), thickness: 1.5pt, dash: "dashed", cap: "round", join: "round")')
      expect(source).toContain('fill: rgb("#e5b84c66")')
   })

   it('asks the native side to measure no shape for overflow', () => {
      const bundle = emitTypstDocument(shapesDocument(), TEST_ENVELOPE, previewEmitOptions(() => null))
      expect(nodeTable(bundle.sourceMap).filter(row => row.measuresOverflow === true)).toEqual([])
   })
})
