import { describe, expect, it } from 'vitest'

import { flowDocument, testMaster } from './emitTestDocuments'
import { insertCatalogNode } from './catalogInsertion'
import { parseTypstDocument } from './model/parse'
import { isPathOnGrid, isSoundPath, pathBounds, renormalizePath } from './model/pathModel'
import { serializeTypstDocument } from './model/serialize'
import { lengthToPt } from './pageContentArea'
import { translations } from '../i18n'
import {
   SHAPE_PRESETS, newPresetNode, presetCardKind, presetDropSizeMm, presetDropSizePt, presetFitBox, presetHoverTemplate, presetLandingText, presetOutlineData,
} from './shapePresets'
import type { PathShape } from './model/types'
import type { ShapePreset } from './shapePresets'

// The sixteen library presets: five polygons, three stars and eight paths. A path preset is stored closed, on the
// grid and in the frame of its curve's bounds, so it is exactly what the pen would have left behind.

const en = translations.en
const fr = translations.fr

const pathPresets = SHAPE_PRESETS.filter(preset => preset.shape.kind === 'path')

function pathOf(preset: ShapePreset): PathShape {
   if (preset.shape.kind !== 'path') throw new Error(`${preset.id} is not a path`)
   return preset.shape
}

describe('the preset list', () => {
   it('holds sixteen presets with unique ids, polygons first, then stars, then paths', () => {
      expect(SHAPE_PRESETS).toHaveLength(16)
      expect(new Set(SHAPE_PRESETS.map(preset => preset.id)).size).toBe(16)
      expect(SHAPE_PRESETS.map(preset => preset.shape.kind)).toEqual([
         ...Array(5).fill('polygon'), ...Array(3).fill('star'), ...Array(8).fill('path'),
      ])
   })

   it('names every preset in both languages, French with its accents', () => {
      expect(SHAPE_PRESETS.map(preset => en[preset.nameKey])).toEqual([
         'Triangle', 'Diamond', 'Pentagon', 'Hexagon', 'Octagon', 'Star', 'Six-point star', 'Burst',
         'Heart', 'Drop', 'Leaf', 'Cloud', 'Speech bubble', 'Arrow', 'Chevron', 'Wave',
      ])
      expect(SHAPE_PRESETS.map(preset => fr[preset.nameKey])).toEqual([
         'Triangle', 'Losange', 'Pentagone', 'Hexagone', 'Octogone', 'Étoile', 'Étoile à six branches', 'Éclat',
         'Cœur', 'Goutte', 'Feuille', 'Nuage', 'Bulle', 'Flèche', 'Chevron', 'Vague',
      ])
   })
})

describe('the parametric presets', () => {
   it('carry the sides of their polygon and the points and notch of their star', () => {
      expect(SHAPE_PRESETS.slice(0, 5).map(preset => preset.shape)).toEqual([
         { kind: 'polygon', sides: 3 }, { kind: 'polygon', sides: 4 }, { kind: 'polygon', sides: 5 },
         { kind: 'polygon', sides: 6 }, { kind: 'polygon', sides: 8 },
      ])
      expect(SHAPE_PRESETS.slice(5, 8).map(preset => preset.shape)).toEqual([
         { kind: 'star', points: 5, innerRatio: 0.45 }, { kind: 'star', points: 6, innerRatio: 0.58 }, { kind: 'star', points: 12, innerRatio: 0.7 },
      ])
   })

   it('route a drop as the Shapes card of their kind, and a path as a polygon', () => {
      expect(SHAPE_PRESETS.map(presetCardKind)).toEqual([
         ...Array(5).fill('polygon'), ...Array(3).fill('star'), ...Array(8).fill('polygon'),
      ])
   })

   it('draw at the proportions the unstretched shape has', () => {
      const [triangle, diamond] = SHAPE_PRESETS
      expect(triangle.aspect).toBeCloseTo(1.5 / Math.sqrt(3), 6)
      expect(diamond.aspect).toBeCloseTo(1, 6)
   })
})

describe('the path presets', () => {
   it('are eight closed paths of sound nodes on the stored grid', () => {
      expect(pathPresets).toHaveLength(8)
      for (const preset of pathPresets) {
         const shape = pathOf(preset)
         expect(shape.closed, preset.id).toBe(true)
         expect(isSoundPath(shape), preset.id).toBe(true)
         expect(isPathOnGrid(shape.nodes), preset.id).toBe(true)
      }
   })

   it('fill their frame: the curve reaches 0 and 1 on both axes, and renormalizing changes nothing', () => {
      for (const preset of pathPresets) {
         const shape = pathOf(preset)
         const bounds = pathBounds(shape.nodes, shape.closed)
         expect([bounds.minX, bounds.minY], preset.id).toEqual([expect.closeTo(0, 3), expect.closeTo(0, 3)])
         expect([bounds.maxX, bounds.maxY], preset.id).toEqual([expect.closeTo(1, 3), expect.closeTo(1, 3)])
         const frame = { centerX: 50, centerY: 50 * preset.aspect, width: 100, height: 100 * preset.aspect, rotation: 0 }
         expect(renormalizePath({ frame, closed: true, nodes: shape.nodes }).nodes, preset.id).toEqual(shape.nodes)
      }
   })

   it('keep the node counts of their outlines', () => {
      const counts = Object.fromEntries(pathPresets.map(preset => [preset.id, pathOf(preset).nodes.length]))
      expect(counts).toEqual({ heart: 6, drop: 4, leaf: 2, cloud: 6, bubble: 7, arrow: 7, chevron: 6, wave: 5 })
   })

   it('give a node whose handles are in line the smooth flag, and a corner none', () => {
      const heart = pathOf(SHAPE_PRESETS.find(preset => preset.id === 'heart') as ShapePreset)
      expect(heart.nodes.some(node => node.smooth === true)).toBe(true)
      const bubble = pathOf(SHAPE_PRESETS.find(preset => preset.id === 'bubble') as ShapePreset)
      expect(bubble.nodes.every(node => node.in === undefined && node.out === undefined && node.smooth === undefined)).toBe(true)
   })
})

describe('the item a preset makes', () => {
   it('drops with its longest side at 30 mm, behind the text, filled and holding nothing', () => {
      for (const preset of SHAPE_PRESETS) {
         const { width, height } = presetDropSizeMm(preset)
         expect(Math.max(width.value, height.value), preset.id).toBeCloseTo(30, 2)
         expect(height.value / width.value, preset.id).toBeCloseTo(preset.aspect, 1)
         const node = newPresetNode(preset, () => 'seal')
         expect(node).toMatchObject({ kind: 'placed', id: 'seal', layer: 'background', frame: { fill: '#e8eef6' }, body: [] })
         expect(node.shape).toEqual(preset.shape)
         expect(node.shape).not.toBe(preset.shape)
      }
      const { widthPt, heightPt } = presetDropSizePt(SHAPE_PRESETS[0])
      expect([widthPt, heightPt]).toEqual([lengthToPt(presetDropSizeMm(SHAPE_PRESETS[0]).width), lengthToPt(presetDropSizeMm(SHAPE_PRESETS[0]).height)])
   })

   it('parses back from a saved document, each one placed on a template list', () => {
      for (const preset of SHAPE_PRESETS) {
         const document = flowDocument([], { masters: [testMaster({ id: 'master' })] })
         const place = { kind: 'pageShape', masterId: 'master', pages: null, dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 20 }, lock: null } as const
         const inserted = insertCatalogNode(document, newPresetNode(preset, () => 'seal'), place)
         expect(inserted.touched, preset.id).toEqual(['seal'])
         const saved = JSON.parse(JSON.stringify(serializeTypstDocument(inserted.document)))
         const parsed = parseTypstDocument(saved)
         if (parsed.status !== 'ok') throw new Error(`${preset.id}: ${JSON.stringify(parsed)}`)
         expect(parsed.document.masters[0].items[0].shape, preset.id).toEqual(preset.shape)
      }
   })
})

describe('the outline', () => {
   it('is a closed run of straight segments for a polygon and a star, one point per vertex', () => {
      const hexagon = presetOutlineData(SHAPE_PRESETS[3], 40, 46)
      expect(hexagon.match(/L/g)).toHaveLength(5)
      expect(hexagon.startsWith('M')).toBe(true)
      expect(hexagon.endsWith('Z')).toBe(true)
      expect(presetOutlineData(SHAPE_PRESETS[5], 40, 40).match(/[ML]/g)).toHaveLength(10)
   })

   it('is cubic where the path curves and straight where it does not', () => {
      const find = (id: string) => SHAPE_PRESETS.find(preset => preset.id === id) as ShapePreset
      expect(presetOutlineData(find('heart'), 40, 40)).toContain('C')
      expect(presetOutlineData(find('bubble'), 40, 40)).not.toContain('C')
      expect(presetOutlineData(find('wave'), 40, 40).endsWith('Z')).toBe(true)
   })

   it('fits a square by its longest side', () => {
      const arrow = SHAPE_PRESETS.find(preset => preset.id === 'arrow') as ShapePreset
      const box = presetFitBox(arrow, 46)
      expect(Math.max(box.width, box.height)).toBe(46)
      expect(box.height / box.width).toBeCloseTo(arrow.aspect, 6)
   })
})

describe('what a preset says it lands as', () => {
   it('names a polygon by its sides, a star by its points and a path plainly, in both languages', () => {
      const [triangle, , pentagon] = SHAPE_PRESETS
      const star = SHAPE_PRESETS[5]
      const heart = SHAPE_PRESETS[8]
      expect([triangle, star, heart].map(preset => presetLandingText(preset, en))).toEqual(['Polygon, 3 sides', 'Star, 5 points', 'Path'])
      expect([triangle, star, heart].map(preset => presetLandingText(preset, fr))).toEqual(['Polygone, 3 côtés', 'Étoile, 5 branches', 'Tracé'])
      expect(presetHoverTemplate(pentagon, en)).toBe('{name} lands as a Polygon with 5 sides, editable by number.')
      expect(presetHoverTemplate(star, fr)).toBe('{name} arrive comme une étoile à 5 branches, modifiable par un nombre.')
      expect(presetHoverTemplate(heart, en)).toContain('lands as a Path')
   })
})
