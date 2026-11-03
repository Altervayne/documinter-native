import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { BlockNode, Length, PageMaster, PlacedFrame, PlacedNode, PlacedShape, TilingPreset, TypstDocument } from './model/types'

// The shape paints pass test, first half: a letterhead whose template fills its decor with gradients and tilings (a
// header band in a linear gradient, a star seal in a radial one with a light border, a conic halo at half opacity on
// the band, a side strip of stripes, and a swatch of each other tiling preset) over a page of text. Its preview bundle,
// node table and standalone .typ are written to a checked-in folder the native suite (typst_shape_paints_tests.rs)
// compiles: each fill's kind, stops and angle, the tilings, and a stop's alpha scaled by the opacity. The stock check
// compiles the export with the official binary and probes its pixels and its PDF. Run with UPDATE_PRESS_GATE=1 to
// write the folder again after a deliberate change.

const SHAPE_PAINTS_FOLDER = new URL('shape-paints/', GATE_FOLDER)

const encoder = new TextEncoder()

const WORDS = ['band', 'seal', 'halo', 'strip', 'stop', 'tile', 'paper', 'letter', 'margin', 'gradient', 'stripe', 'color']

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

/** A shape page item behind the text at (x, y) mm from the page's top left, `width` x `height` mm. */
function shape(id: string, kind: PlacedShape, x: number, y: number, width: number, height: number, frame: PlacedFrame, fields: Partial<PlacedNode> = {}): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: millimetres(x), dy: millimetres(y), width: millimetres(width), height: millimetres(height),
      layer: 'background', frame, shape: kind, body: [], ...fields,
   }
}

function swatch(preset: TilingPreset, x: number): PlacedNode {
   return shape(`swatch-${preset}`, { kind: 'rectangle' }, x, 255, 20, 20, { fill: { kind: 'tiling', preset, color: '#1b365d', spacing: millimetres(4) } })
}

function letterhead(): PageMaster {
   return {
      id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 45, right: 25, bottom: 50, left: 25 },
      items: [
         shape('band', { kind: 'rectangle' }, 0, 0, 210, 30, {
            fill: { kind: 'gradient', type: 'linear', stops: [{ color: '#1b365d', at: 0 }, { color: '#25527f', at: 0.55 }, { color: '#3f8fb5', at: 1 }] },
         }, { lock: 'position' }),
         shape('halo', { kind: 'ellipse' }, 13.5, 2, 26, 26, {
            fill: { kind: 'gradient', type: 'conic', stops: [{ color: '#ffffff00', at: 0 }, { color: '#ffffff80', at: 0.5 }, { color: '#ffffff00', at: 1 }], angle: 90 },
         }, { opacity: 0.5 }),
         shape('seal', { kind: 'star', points: 5, innerRatio: 0.5 }, 158, 3.5, 24, 22.8, {
            fill: { kind: 'gradient', type: 'radial', stops: [{ color: '#fbe9a8', at: 0 }, { color: '#e5b84c', at: 0.6 }, { color: '#b8862b', at: 1 }] },
            stroke: { widthPt: 0.75, color: '#fff8e1' },
         }),
         shape('strip', { kind: 'rectangle' }, 0, 30, 9, 247, { fill: { kind: 'tiling', preset: 'stripes', color: '#8fa9c7', spacing: millimetres(2.5) } }),
         swatch('dots', 25), swatch('grid', 50), swatch('hatch', 75), swatch('checks', 100),
      ],
   }
}

function letterFlow(): BlockNode[] {
   return Array.from({ length: 4 }, (_, index) => leaf(`text-${index + 1}`, 'p', { richText: [{ text: words(index + 1, 60) }] }))
}

function shapePaintsDocument(): TypstDocument {
   return flowDocument(letterFlow(), { masters: [letterhead()], styles: { base: 'plain', headingNumbering: 'none' } })
}

describe('the shape paints pass test', () => {
   it('writes the preview bundle, its node table and the export to the checked-in golden folder', () => {
      const document = shapePaintsDocument()
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      expectGolden(SHAPE_PAINTS_FOLDER, files)
   })

   it('writes native gradients and tilings only, with no clip, no label of the app and no helper in the export', () => {
      const source = typstDocumentSource(shapePaintsDocument(), TEST_ENVELOPE)
      expect(source).not.toMatch(/<place-|clip|shrink-fit|flow-item/)
      expect(source).toContain('fill: gradient.linear((rgb("#1b365d"), 0%), (rgb("#25527f"), 55%), (rgb("#3f8fb5"), 100%))')
      expect(source).toContain('fill: gradient.conic((rgb("#ffffff00"), 0%), (rgb("#ffffff40"), 50%), (rgb("#ffffff00"), 100%), angle: 90deg)')
      expect(source).toContain('fill: gradient.radial((rgb("#fbe9a8"), 0%), (rgb("#e5b84c"), 60%), (rgb("#b8862b"), 100%))')
      expect(source.match(/fill: tiling\(size: /g)).toHaveLength(5)
   })
})
