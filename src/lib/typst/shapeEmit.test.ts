import { describe, it, expect } from 'vitest'
import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, testMaster, TEST_ENVELOPE } from './emitTestDocuments'
import { scaledAlpha, shapeSource, strokeArgument, transparentized } from './shapeEmit'
import type { Length, PlacedNode, PlacedShape, TypstDocument } from './model/types'

const mm = (value: number): Length => ({ unit: 'mm', value })

function shapeItem(id: string, shape: PlacedShape, fields: Partial<PlacedNode> = {}): PlacedNode {
   const height = shape.kind === 'line' ? {} : { height: mm(20) }
   return { kind: 'placed', id, align: 'top-left', dx: mm(10), dy: mm(10), width: mm(40), ...height, layer: 'background', shape, body: [], ...fields }
}

function sourceOf(item: PlacedNode, document: Partial<TypstDocument> = {}): string {
   const base = flowDocument([leaf('text', 'p', { richText: [{ text: 'Text' }] })], { masters: [testMaster({ items: [item] })] })
   return typstDocumentSource({ ...base, ...document }, TEST_ENVELOPE)
}

const NAVY = { fill: 'rgb("#1b365d")', stroke: null }

describe('shapeSource', () => {
   it('writes a rectangle and an ellipse at the frame size, with no border written as none', () => {
      expect(shapeSource(shapeItem('band', { kind: 'rectangle' }), { kind: 'rectangle' }, NAVY))
         .toBe('#rect(width: 40mm, height: 20mm, fill: rgb("#1b365d"), stroke: none)')
      expect(shapeSource(shapeItem('halo', { kind: 'ellipse' }), { kind: 'ellipse' }, NAVY))
         .toBe('#ellipse(width: 40mm, height: 20mm, fill: rgb("#1b365d"), stroke: none)')
   })

   it('rounds a rectangle by the frame radius, a stored length that no frame size scales', () => {
      const card = shapeItem('card', { kind: 'rectangle' }, { frame: { radius: mm(4) } })
      expect(shapeSource(card, { kind: 'rectangle' }, { fill: null, stroke: '1pt + rgb("#7d8a9c")' }))
         .toBe('#rect(width: 40mm, height: 20mm, stroke: 1pt + rgb("#7d8a9c"), radius: 4mm)')
   })

   it('writes a line in a box of no height as long as the frame is wide, and nothing to draw without a border', () => {
      const rule = shapeItem('rule', { kind: 'line' })
      expect(shapeSource(rule, { kind: 'line' }, { fill: null, stroke: '0.75pt + rgb("#7d8a9c")' }))
         .toBe('#box(width: 40mm, height: 0pt, line(length: 100%, stroke: 0.75pt + rgb("#7d8a9c")))')
      expect(shapeSource(rule, { kind: 'line' }, { fill: 'rgb("#000000")', stroke: null })).toBe('#box(width: 40mm, height: 0pt)')
   })

   it('writes a polygon and a star as percent points of a box the frame size', () => {
      const diamond = shapeItem('diamond', { kind: 'polygon', sides: 4 })
      expect(shapeSource(diamond, { kind: 'polygon', sides: 4 }, NAVY))
         .toBe('#box(width: 40mm, height: 20mm, polygon(fill: rgb("#1b365d"), stroke: none, (50%, 0%), (100%, 50%), (50%, 100%), (0%, 50%)))')
      const star = shapeSource(shapeItem('star', { kind: 'star', points: 5, innerRatio: 0.45 }), { kind: 'star', points: 5, innerRatio: 0.45 }, NAVY)
      expect(star).toMatch(/^#box\(width: 40mm, height: 20mm, polygon\(fill: rgb\("#1b365d"\), stroke: none, \(50%, 0%\)(, \(\d+(\.\d{1,2})?%, \d+(\.\d{1,2})?%\)){9}\)\)$/)
   })
})

describe('strokeArgument', () => {
   it('keeps the plain width-plus-paint form while no dash, cap or join is set', () => {
      expect(strokeArgument({ widthPt: 1.5, color: '#000000' }, 'rgb("#000000")')).toBe('1.5pt + rgb("#000000")')
   })

   it('writes the stroke dictionary with only the parts that are set', () => {
      expect(strokeArgument({ widthPt: 1.5, color: '#1b365d', dash: 'dashed', cap: 'round', join: 'round' }, 'rgb("#1b365d")'))
         .toBe('(paint: rgb("#1b365d"), thickness: 1.5pt, dash: "dashed", cap: "round", join: "round")')
      expect(strokeArgument({ widthPt: 2, color: '#1b365d', join: 'bevel' }, 'paint')).toBe('(paint: paint, thickness: 2pt, join: "bevel")')
   })
})

describe('opacity', () => {
   it('scales a stored alpha, six or eight digits, and leaves a color alone with no opacity', () => {
      expect(scaledAlpha('#e5b84c', 0.4)).toBe('#e5b84c66')
      expect(scaledAlpha('#FFFFFF33', 0.5)).toBe('#FFFFFF1a')
      expect(scaledAlpha('#ffffff00', 0.5)).toBe('#ffffff00')
      expect(scaledAlpha('#e5b84c', undefined)).toBe('#e5b84c')
      expect(scaledAlpha('#e5b84c80', undefined)).toBe('#e5b84c80')
   })

   it('makes a color expression transparent by what the opacity leaves out, testing one that may print none', () => {
      expect(transparentized('color-at("a", fallback: rgb("#000000"))', 0.4, false)).toBe('color-at("a", fallback: rgb("#000000")).transparentize(60%)')
      expect(transparentized('color-at("a")', 0.25, true)).toBe('{ let paint = color-at("a"); if paint == none { none } else { paint.transparentize(75%) } }')
      expect(transparentized('color-at("a")', undefined, true)).toBe('color-at("a")')
   })

   it('scales the fill and the border of an emitted shape', () => {
      const seal = shapeItem('seal', { kind: 'star', points: 5, innerRatio: 0.45 }, {
         frame: { fill: '#e5b84c', stroke: { widthPt: 1, color: '#ffffff80' } }, opacity: 0.4,
      })
      const source = sourceOf(seal)
      expect(source).toContain('polygon(fill: rgb("#e5b84c66"), stroke: 1pt + rgb("#ffffff33"), (50%, 0%)')
   })
})

describe('a shape item in the emitted document', () => {
   it('keeps its outer box and rotation, with no clip and no frame box around the shape', () => {
      const turned = shapeItem('turned', { kind: 'rectangle' }, { rotation: 20, frame: { fill: '#1b365d' } })
      const source = sourceOf(turned)
      expect(source).toContain('#place(top + left, dx: 10mm, dy: 10mm)[#box[#rotate(20deg, reflow: false)[#rect(width: 40mm, height: 20mm, fill: rgb("#1b365d"), stroke: none)]]]')
      expect(source).not.toContain('clip')
   })

   it('carries its label in the preview, and asks for no overflow measure', () => {
      const bundle = emitTypstDocument(
         flowDocument([leaf('text', 'p', { richText: [{ text: 'Text' }] })], { masters: [testMaster({ items: [shapeItem('band', { kind: 'rectangle' }, { frame: { fill: '#1b365d' } })] })] }),
         TEST_ENVELOPE, previewEmitOptions(() => null),
      )
      const files = [bundle.main, ...bundle.sideFiles.map(file => file.text)].join('\n')
      expect(files).toContain('#box[#rect(width: 40mm, height: 20mm, fill: rgb("#1b365d"), stroke: none)] <place-band>')
      expect(files).not.toContain('#hide[')
   })

   it('reads its colors from the data, the stored ones as fallbacks, each transparentized once by its opacity', () => {
      const bound = shapeItem('bound', { kind: 'ellipse' }, {
         frame: { fill: '#e5b84c' }, from: { fill: 'sheet.accent', strokeColor: 'sheet.accent' }, opacity: 0.4,
      })
      const press: TypstDocument['press'] = {
         fields: [{ key: 'sheet', type: 'object', fields: [{ key: 'accent', type: 'color' }] }],
         samples: [{ id: 'sample', name: 'Sample', json: '{"sheet": {"accent": "#2980b9"}}' }],
         activeSample: 'sample',
      }
      const source = sourceOf(bound, { press })
      expect(source).toContain('fill: color-at("sheet.accent", fallback: rgb("#e5b84c")).transparentize(60%)')
      expect(source).toContain('stroke: { let paint = { let paint = color-at("sheet.accent"); if paint == none { none } else { paint.transparentize(60%) } }; if paint == none { none } else { 1pt + paint } }')
   })
})
