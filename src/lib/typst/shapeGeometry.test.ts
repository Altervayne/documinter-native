import { describe, it, expect } from 'vitest'
import { regularPolygonPoints, starPoints, type ShapePoint } from './shapeGeometry'

function bounds(points: readonly ShapePoint[]): [number, number, number, number] {
   const xs = points.map(point => point.x)
   const ys = points.map(point => point.y)
   return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
}

function distance(first: ShapePoint, second: ShapePoint): number {
   return Math.hypot(first.x - second.x, first.y - second.y)
}

describe('regularPolygonPoints', () => {
   it('fills its frame exactly, from 0 to 1 on both axes, for every side count', () => {
      for (const sides of [3, 4, 5, 6, 7, 8, 12, 64]) {
         const points = regularPolygonPoints(sides)
         expect(points).toHaveLength(sides)
         expect(bounds(points)).toEqual([0, 1, 0, 1])
      }
   })

   it('starts with its vertex straight up, centered', () => {
      for (const sides of [3, 5, 6, 9]) {
         const [first] = regularPolygonPoints(sides)
         expect(first.y).toBe(0)
         expect(first.x).toBeCloseTo(0.5, 12)
      }
   })

   it('gives a hexagon its two upright sides at the frame edges', () => {
      const points = regularPolygonPoints(6)
      expect(points[1].x).toBeCloseTo(1, 12)
      expect(points[2].x).toBeCloseTo(1, 12)
      expect(points[1].y).toBeCloseTo(0.25, 12)
      expect(points[2].y).toBeCloseTo(0.75, 12)
      expect(points[4].x).toBeCloseTo(0, 12)
   })
})

describe('starPoints', () => {
   it('alternates outer points and notches, outer first and up, filling its frame exactly', () => {
      const points = starPoints(5, 0.45)
      expect(points).toHaveLength(10)
      expect(bounds(points)).toEqual([0, 1, 0, 1])
      expect(points[0].y).toBe(0)
      expect(points[0].x).toBeCloseTo(0.5, 12)
   })

   it('sets its notches at the inner ratio of the outer radius, measured before the stretch', () => {
      for (const innerRatio of [0.2, 0.45, 0.8]) {
         // A four-point star's outer points span the same width as height, so its stretch is the same on both axes.
         const points = starPoints(4, innerRatio)
         const center = { x: 0.5, y: 0.5 }
         expect(distance(points[1], center) / distance(points[0], center)).toBeCloseTo(innerRatio, 10)
      }
   })

   it('puts a deeper notch closer to the center than a shallow one', () => {
      const center = { x: 0.5, y: 0.5 }
      expect(distance(starPoints(5, 0.3)[1], center)).toBeLessThan(distance(starPoints(5, 0.6)[1], center))
   })
})
