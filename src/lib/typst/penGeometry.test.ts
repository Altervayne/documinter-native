import { describe, expect, it } from 'vitest'

import { aimPoint, draggedNode, isNearPoint, pathFrameLength, penPath } from './penGeometry'
import { isPathOnGrid, isSoundPath } from './model/pathModel'
import { PT_PER_MM } from './pageContentArea'
import type { PathNode } from './model/types'

// An A4 page in points with a 20 mm margin: its text area and the paper are what a point snaps to.
const MARGIN = 20 * PT_PER_MM
const TEXT_AREA = { x: MARGIN, y: MARGIN, width: 170 * PT_PER_MM, height: 257 * PT_PER_MM }
const HELD = { shiftKey: false, free: false, targets: [TEXT_AREA], thresholdPt: 4, closeReachPt: 8 }

const TRIANGLE: PathNode[] = [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 150, y: 180 }]

describe('a point placed by the pen', () => {
   it('is a corner on a click and a smooth point once the press travels, its handles mirrored', () => {
      expect(draggedNode({ x: 100, y: 100 }, { x: 102, y: 101 }, false, 3)).toEqual({ x: 100, y: 100 })
      expect(draggedNode({ x: 100, y: 100 }, { x: 130, y: 90 }, false, 3)).toEqual({
         x: 100, y: 100, in: { x: 70, y: 110 }, out: { x: 130, y: 90 }, smooth: true,
      })
   })

   it('steps by 45 degrees with Shift: its direction from the last point, a handle\'s from its point', () => {
      const aim = aimPoint([{ x: 100, y: 100 }], { x: 200, y: 140 }, { ...HELD, shiftKey: true })
      expect(aim.point.x).toBeCloseTo(100 + Math.hypot(100, 40))
      expect(aim.point.y).toBeCloseTo(100)
      const diagonal = aimPoint([{ x: 100, y: 100 }], { x: 160, y: 150 }, { ...HELD, shiftKey: true })
      expect(diagonal.point.x - 100).toBeCloseTo(diagonal.point.y - 100)
      expect(Math.hypot(diagonal.point.x - 100, diagonal.point.y - 100)).toBeCloseTo(Math.hypot(60, 50))
      const smooth = draggedNode({ x: 100, y: 100 }, { x: 103, y: 130 }, true, 3)
      expect(smooth.out?.x).toBeCloseTo(100)
      expect(smooth.out?.y).toBeCloseTo(100 + Math.hypot(3, 30))
      expect(smooth.in?.y).toBeCloseTo(100 - Math.hypot(3, 30))
   })

   it('snaps to the margins within reach and reports the line it caught, unless freed', () => {
      const snapped = aimPoint([], { x: MARGIN + 3, y: 300 }, HELD)
      expect(snapped.point).toEqual({ x: MARGIN, y: 300 })
      expect(snapped.guides).toEqual([{ orientation: 'vertical', position: MARGIN }])
      expect(aimPoint([], { x: MARGIN + 3, y: 300 }, { ...HELD, free: true }).point).toEqual({ x: MARGIN + 3, y: 300 })
      expect(aimPoint([], { x: MARGIN + 10, y: 300 }, HELD).guides).toEqual([])
   })

   it('closes the path on the first point within reach, once there are two points to close', () => {
      const closing = aimPoint(TRIANGLE, { x: 104, y: 97 }, HELD)
      expect(closing).toEqual({ point: { x: 100, y: 100 }, guides: [], closes: true })
      expect(aimPoint(TRIANGLE, { x: 112, y: 100 }, HELD).closes).toBe(false)
      expect(aimPoint(TRIANGLE.slice(0, 1), { x: 101, y: 100 }, HELD).closes).toBe(false)
      expect(isNearPoint({ x: 0, y: 0 }, { x: 3, y: 4 }, 5)).toBe(true)
      expect(isNearPoint({ x: 0, y: 0 }, { x: 3, y: 4 }, 4.9)).toBe(false)
   })
})

describe('the path the pen finishes', () => {
   it('needs two points', () => {
      expect(penPath([], false)).toBeNull()
      expect(penPath(TRIANGLE.slice(0, 1), true)).toBeNull()
   })

   it('is framed by its points\' bounds on the page, its points fractions of that frame on the grid', () => {
      const framed = penPath(TRIANGLE, true)
      expect(framed?.frame).toEqual({ centerX: 150, centerY: 140, width: 100, height: 80, rotation: 0 })
      expect(framed?.closed).toBe(true)
      expect(framed?.nodes).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }])
   })

   it('frames a curve by where it turns, not by its handles, and stays a sound path', () => {
      const arch: PathNode[] = [
         { x: 100, y: 200, out: { x: 100, y: 100 } },
         { x: 200, y: 200, in: { x: 200, y: 100 } },
      ]
      const framed = penPath(arch, false)
      if (framed === null) throw new Error('no path')
      // The cubic's top sits three quarters of the way to its control points.
      expect(framed.frame.height).toBeCloseTo(75)
      expect(framed.frame.centerY).toBeCloseTo(162.5)
      const shape = { kind: 'path' as const, closed: framed.closed, nodes: framed.nodes }
      expect(isSoundPath(shape)).toBe(true)
      expect(isPathOnGrid(shape.nodes)).toBe(true)
   })

   it('keeps a level path flat: no height', () => {
      expect(penPath([{ x: 100, y: 300 }, { x: 250, y: 300 }], false)?.frame).toEqual({ centerX: 175, centerY: 300, width: 150, height: 0, rotation: 0 })
   })

   it('writes its frame in millimetres to the ten-thousandth', () => {
      expect(pathFrameLength(100)).toEqual({ unit: 'mm', value: 35.2778 })
      expect(pathFrameLength(0)).toEqual({ unit: 'mm', value: 0 })
   })
})
