import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { lengthToPt } from './pageContentArea'
import { pathFromStar, renormalizePath } from './model/pathModel'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { OrientedFrame } from './compilePreview'
import type { BlockNode, Length, PageMaster, PathNode, PathShape, PlacedFrame, PlacedNode, PlacedShape, TypstDocument } from './model/types'

// The shape paths pass test, first half: a letterhead whose template draws paths over a page of text: the wave at its
// foot (closed, its first segment rising past both of its nodes, filled with a gradient), an open swoosh stroked only,
// a star converted to a path beside the parametric star it came from, and a path turned by its frame. Its preview
// bundle, node table and standalone .typ are written to a checked-in folder with each item's frame and the wave's
// stored nodes (expected.json); the native suite (typst_shape_paths_tests.rs) compiles them and holds each box to its
// frame and the wave's curve to its nodes. The stock check compiles the export with the official binary and probes
// its pixels. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const SHAPE_PATHS_FOLDER = new URL('shape-paths/', GATE_FOLDER)

const encoder = new TextEncoder()

const WORDS = ['wave', 'curve', 'point', 'handle', 'star', 'path', 'paper', 'letter', 'margin', 'segment', 'frame', 'bound']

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

function points(value: number): Length {
   return { unit: 'pt', value }
}

/** A value to the ten-thousandth, as the model stores a path's frame. */
function fine(value: number): number {
   return Math.round(value * 10000) / 10000
}

/** A shape page item behind the text, its frame's top left at (x, y) from the page's. */
function shape(id: string, kind: PlacedShape, x: Length, y: Length, width: Length, height: Length, frame: PlacedFrame, fields: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', dx: x, dy: y, width, height, layer: 'background', frame, shape: kind, body: [], ...fields }
}

/** A path in fractions of `frame` (millimetres from the page's top left, turned about its center) as a shape item:
 *  renormalized into its tight bounds, which become its frame. */
function framedPath(id: string, closed: boolean, nodes: PathNode[], frame: OrientedFrame, paint: PlacedFrame): PlacedNode {
   const framed = renormalizePath({ frame, closed, nodes })
   const { centerX, centerY, width, height, rotation } = framed.frame
   const path: PathShape = { kind: 'path', closed, nodes: framed.nodes }
   const turned = rotation === 0 ? {} : { rotation }
   return shape(id, path, millimetres(fine(centerX - width / 2)), millimetres(fine(centerY - height / 2)), millimetres(fine(width)), millimetres(fine(height)), paint, turned)
}

/** A path drawn through page points in millimetres, each node with its handles as offsets from it, as the
 *  letterhead's wave is sketched. */
function drawnPath(id: string, closed: boolean, drawn: readonly { x: number; y: number; in?: [number, number]; out?: [number, number]; smooth?: true }[], paint: PlacedFrame): PlacedNode {
   const nodes: PathNode[] = drawn.map(point => ({
      x: point.x,
      y: point.y,
      ...(point.in === undefined ? {} : { in: { x: point.x + point.in[0], y: point.y + point.in[1] } }),
      ...(point.out === undefined ? {} : { out: { x: point.x + point.out[0], y: point.y + point.out[1] } }),
      ...(point.smooth === undefined ? {} : { smooth: point.smooth }),
   }))
   return framedPath(id, closed, nodes, { centerX: 0.5, centerY: 0.5, width: 1, height: 1, rotation: 0 }, paint)
}

// The letterhead's wave, in page millimetres: up from the left edge, over two crests, down to the right edge and back
// along the foot of the page.
const WAVE = drawnPath('wave', true, [
   { x: 0, y: 285, out: [14, -8] },
   { x: 52, y: 280, in: [-14, 0], out: [14, 0], smooth: true },
   { x: 105, y: 290, in: [-14, 0], out: [14, 0], smooth: true },
   { x: 158, y: 280, in: [-14, 0], out: [14, 0], smooth: true },
   { x: 210, y: 287, in: [-14, -5] },
   { x: 210, y: 297 },
   { x: 0, y: 297 },
], { fill: { kind: 'gradient', type: 'linear', stops: [{ color: '#c9dcec', at: 0 }, { color: '#9fbfdc', at: 1 }], angle: 90 } })

const SWOOSH = drawnPath('swoosh', false, [
   { x: 25, y: 70, out: [20, -18] },
   { x: 75, y: 62, in: [-15, 12], out: [15, -12], smooth: true },
   { x: 120, y: 66, in: [-12, -6] },
], { stroke: { widthPt: 2, color: '#1b365d', cap: 'round' } })

// The two stars share a size, a paint and a whole number of points' offset, so the stock check compares them pixel for
// pixel.
const STAR_PAINT: PlacedFrame = { fill: '#e5b84c', stroke: { widthPt: 1, color: '#8a6417' } }
const STAR_SHAPE = shape('star-shape', { kind: 'star', points: 5, innerRatio: 0.45 }, points(120), points(420), points(86), points(82), STAR_PAINT)
const STAR_PATH = shape('star-path', pathFromStar(5, 0.45), points(340), points(420), points(86), points(82), STAR_PAINT)

// A drop of two nodes, turned: its closing segment is a curve, drawn back to its first node before the close.
const TURNED = framedPath('turned', true, [
   { x: 0.5, y: 0, in: { x: -0.2, y: 0.4 }, out: { x: 1.2, y: 0.4 } },
   { x: 0.5, y: 1, in: { x: 1, y: 1 }, out: { x: 0, y: 1 } },
], { centerX: 165, centerY: 210, width: 30, height: 40, rotation: 30 }, { fill: '#2f8f83', stroke: { widthPt: 1, color: '#1b365d', join: 'round' } })

const ITEMS: PlacedNode[] = [WAVE, SWOOSH, STAR_SHAPE, STAR_PATH, TURNED]

function letterhead(): PageMaster {
   return { id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 45, right: 25, bottom: 50, left: 25 }, items: ITEMS }
}

function letterFlow(): BlockNode[] {
   return Array.from({ length: 3 }, (_, index) => leaf(`text-${index + 1}`, 'p', { richText: [{ text: words(index + 1, 50) }] }))
}

function shapePathsDocument(): TypstDocument {
   return flowDocument(letterFlow(), { masters: [letterhead()], styles: { base: 'plain', headingNumbering: 'none' } })
}

/** Each item's frame in points, and the wave's stored nodes, for the native suite to hold the compile to. */
function expected(): string {
   const frames = ITEMS.map(item => ({
      id:     item.id,
      x:      lengthToPt(item.dx),
      y:      lengthToPt(item.dy),
      width:  lengthToPt(item.width ?? points(0)),
      height: lengthToPt(item.height ?? points(0)),
   }))
   const wave = WAVE.shape as PathShape
   return `${JSON.stringify({ frames, wave: { id: WAVE.id, closed: wave.closed, nodes: wave.nodes.map(node => [node.x, node.y]) } }, null, 2)}\n`
}

describe('the shape paths pass test', () => {
   it('writes the preview bundle, its node table, the export and the expected frames to the checked-in golden folder', () => {
      const document = shapePathsDocument()
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      files.set('expected.json', encoder.encode(expected()))
      expectGolden(SHAPE_PATHS_FOLDER, files)
   })

   it('bounds the wave by its curve, which rises above both of its first nodes', () => {
      const wave = WAVE.shape as PathShape
      expect(lengthToPt(WAVE.dy)).toBeLessThan(280 * 72 / 25.4)
      expect(wave.nodes[1].y).toBeGreaterThan(0)
      expect(wave.nodes.at(-1)).toEqual({ x: 0, y: 1 })
   })

   it('writes native curves only, with a straight close, no clip and no label of the app in the export', () => {
      const source = typstDocumentSource(shapePathsDocument(), TEST_ENVELOPE)
      expect(source).not.toMatch(/<place-|clip|shrink-fit|flow-item/)
      expect(source.match(/curve\(/g)).toHaveLength(4)
      expect(source.match(/curve\.close\(mode: "straight"\)/g)).toHaveLength(3)
      expect(source).toContain('curve.cubic(')
      expect(source).toContain('polygon(')
   })
})
