import { describe, expect, it } from 'vitest'

import { isPointOnShape } from './shapeHitTest'

import type { OrientedFrame } from './compilePreview'
import type { PlacedFrame, PlacedNode, PlacedShape } from './model/types'

// A 100 x 100 pt frame at the top left of the page, drawn at one pixel per point unless a test zooms.
const FRAME: OrientedFrame = { centerX: 50, centerY: 50, width: 100, height: 100, rotation: 0 }
const FILLED: PlacedFrame = { fill: '#c9a227' }

function shapeItem(shape: PlacedShape, frame: PlacedFrame | undefined = FILLED): PlacedNode {
   return { kind: 'placed', id: 'shape', align: 'top-left', dx: { unit: 'pt', value: 0 }, dy: { unit: 'pt', value: 0 }, ...(frame === undefined ? {} : { frame }), shape, body: [] }
}

function hits(node: PlacedNode, x: number, y: number, frame: OrientedFrame = FRAME, scale = 1): boolean {
   return isPointOnShape(node, frame, { x, y }, scale)
}

describe('isPointOnShape', () => {
   it('hits a filled rectangle inside and misses outside, its rounded corners cut off', () => {
      const square = shapeItem({ kind: 'rectangle' })
      expect(hits(square, 50, 50)).toBe(true)
      expect(hits(square, 2, 2)).toBe(true)
      expect(hits(square, 105, 50)).toBe(false)
      const rounded = shapeItem({ kind: 'rectangle' }, { ...FILLED, radius: { unit: 'pt', value: 30 } })
      expect(hits(rounded, 3, 3)).toBe(false)
      expect(hits(rounded, 15, 15)).toBe(true)
      expect(hits(rounded, 50, 2)).toBe(true)
   })

   it('hits an ellipse inside and misses the corners of its frame', () => {
      const ellipse = shapeItem({ kind: 'ellipse' })
      expect(hits(ellipse, 50, 50)).toBe(true)
      expect(hits(ellipse, 50, 3)).toBe(true)
      expect(hits(ellipse, 8, 8)).toBe(false)
      const flat = { ...FRAME, centerY: 25, height: 50 }
      expect(hits(ellipse, 95, 25, flat)).toBe(true)
      expect(hits(ellipse, 50, 45, flat)).toBe(true)
      expect(hits(ellipse, 90, 45, flat)).toBe(false)
   })

   it('hits a polygon inside and misses the corners its sides cut', () => {
      const hexagon = shapeItem({ kind: 'polygon', sides: 6 })
      expect(hits(hexagon, 50, 50)).toBe(true)
      expect(hits(hexagon, 3, 3)).toBe(false)
      expect(hits(hexagon, 50, 2)).toBe(true)
   })

   it('hits a star on its points and core, and misses its frame corners and notches', () => {
      const star = shapeItem({ kind: 'star', points: 5, innerRatio: 0.45 })
      expect(hits(star, 50, 55)).toBe(true)
      expect(hits(star, 50, 3)).toBe(true)
      expect(hits(star, 5, 5)).toBe(false)
      expect(hits(star, 95, 95)).toBe(false)
      expect(hits(star, 50, 97)).toBe(false)
   })

   it('turns the point with the frame', () => {
      const star = shapeItem({ kind: 'star', points: 5, innerRatio: 0.45 })
      const upsideDown = { ...FRAME, rotation: 180 }
      expect(hits(star, 50, 97, upsideDown)).toBe(true)
      expect(hits(star, 50, 3, upsideDown)).toBe(false)
      const bar = { centerX: 50, centerY: 50, width: 100, height: 10, rotation: 45 }
      const filledBar = shapeItem({ kind: 'rectangle' })
      expect(hits(filledBar, 80, 80, bar)).toBe(true)
      expect(hits(filledBar, 80, 50, bar)).toBe(false)
   })

   it('hits an unfilled shape along a band of half its border plus a few pixels, not inside', () => {
      const ring = shapeItem({ kind: 'rectangle' }, { stroke: { widthPt: 2, color: '#1f2a44' } })
      expect(hits(ring, 50, 50)).toBe(false)
      expect(hits(ring, 50, 0)).toBe(true)
      expect(hits(ring, 50, -3.5)).toBe(true)
      expect(hits(ring, 50, 4.5)).toBe(false)
      const dashed = shapeItem({ kind: 'rectangle' }, { stroke: { widthPt: 2, color: '#1f2a44', dash: 'dashed' } })
      expect(hits(dashed, 50, -3.5)).toBe(true)
      const filledRing = shapeItem({ kind: 'ellipse' }, { ...FILLED, stroke: { widthPt: 2, color: '#1f2a44' } })
      expect(hits(filledRing, 50, -3.5)).toBe(true)
      expect(hits(filledRing, 50, 50)).toBe(true)
   })

   it('narrows the border band as the page zooms in', () => {
      const ring = shapeItem({ kind: 'ellipse' }, { stroke: { widthPt: 2, color: '#1f2a44' } })
      expect(hits(ring, 50, -3, FRAME, 1)).toBe(true)
      expect(hits(ring, 50, -3, FRAME, 4)).toBe(false)
   })

   it('hits a line along a halo that keeps its screen size at any zoom', () => {
      const line = shapeItem({ kind: 'line' }, { stroke: { widthPt: 0.5, color: '#1f2a44' } })
      const level = { centerX: 50, centerY: 50, width: 100, height: 0, rotation: 0 }
      expect(hits(line, 50, 54, level, 1)).toBe(true)
      expect(hits(line, 50, 55, level, 1)).toBe(false)
      expect(hits(line, 50, 54, level, 4)).toBe(false)
      expect(hits(line, 50, 51, level, 4)).toBe(true)
      expect(hits(line, 105, 50, level, 1)).toBe(false)
      const thick = shapeItem({ kind: 'line' }, { stroke: { widthPt: 20, color: '#1f2a44' } })
      expect(hits(thick, 50, 60, level, 1)).toBe(true)
   })

   it('hits a turned line along its own direction', () => {
      const line = shapeItem({ kind: 'line' }, { stroke: { widthPt: 1, color: '#1f2a44' } })
      const diagonal = { centerX: 50, centerY: 50, width: 100, height: 0, rotation: 45 }
      expect(hits(line, 70, 70, diagonal)).toBe(true)
      expect(hits(line, 70, 30, diagonal)).toBe(false)
   })

   it('hits a shape that paints nothing inside, so it can still be picked', () => {
      const bare = shapeItem({ kind: 'ellipse' }, undefined)
      expect(hits(bare, 50, 50)).toBe(true)
      expect(hits(bare, 5, 5)).toBe(false)
   })

   it('never hits an item that draws no shape', () => {
      const frame: PlacedNode = { kind: 'placed', id: 'frame', dx: { unit: 'pt', value: 0 }, dy: { unit: 'pt', value: 0 }, body: [] }
      expect(hits(frame, 50, 50)).toBe(false)
   })
})
