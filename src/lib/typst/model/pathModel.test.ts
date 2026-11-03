import { describe, it, expect } from 'vitest'
import {
   editablePath, flattenedPath, framePointToPage, isPathOnGrid, pagePointToFrame, pathBounds, pathFromPolygon, pathFromStar, pathSegments,
   removePathNode, renormalizePath, splitPathSegment,
} from './pathModel'
import { regularPolygonPoints, starPoints } from '../shapeGeometry'
import type { OrientedFrame } from '../compilePreview'
import type { PathNode, PathPoint, PathShape } from './types'
import type { FramedPath } from './pathModel'

// A wave like the letterhead's: its first segment rises past both of its nodes before it settles, so its top edge is a
// turning point of the curve, not a node.
const WAVE: PathNode[] = [
   { x: 0, y: 0.5, out: { x: 0.2, y: -0.3 } },
   { x: 0.5, y: 0.2, in: { x: 0.3, y: 0.2 }, out: { x: 0.7, y: 0.2 }, smooth: true },
   { x: 1, y: 0.6, in: { x: 0.9, y: 0.6 } },
   { x: 1, y: 1 },
   { x: 0, y: 1 },
]

function distance(first: PathPoint, second: PathPoint): number {
   return Math.hypot(first.x - second.x, first.y - second.y)
}

/** Points along every segment of a path, in fractions of its frame, at fixed steps. */
function curvePoints(nodes: readonly PathNode[], closed: boolean): PathPoint[] {
   return flattenedPath(nodes, closed, 16)
}

/** The farthest any point of `before` moves on the page once renormalized into `after`. */
function pageDrift(before: FramedPath, after: FramedPath): number {
   const from = curvePoints(before.nodes, before.closed).map(point => framePointToPage(before.frame, point))
   const to = curvePoints(after.nodes, after.closed).map(point => framePointToPage(after.frame, point))
   return Math.max(...from.map((point, index) => distance(point, to[index])))
}

describe('pathSegments', () => {
   it('runs a cubic between each pair of nodes, the closing one last, straight where neither end has a handle', () => {
      const open = pathSegments(WAVE, false)
      expect(open).toHaveLength(4)
      expect(open[0]).toEqual({ start: { x: 0, y: 0.5 }, controlStart: { x: 0.2, y: -0.3 }, controlEnd: { x: 0.3, y: 0.2 }, end: { x: 0.5, y: 0.2 }, isStraight: false })
      expect(open[1].isStraight).toBe(false)
      expect(open[2].isStraight).toBe(true)
      const closed = pathSegments(WAVE, true)
      expect(closed).toHaveLength(5)
      expect(closed[4]).toMatchObject({ start: { x: 0, y: 1 }, end: { x: 0, y: 0.5 }, isStraight: true })
   })
})

describe('pathBounds', () => {
   it('reaches where a curve turns past the hull of its nodes, not where its handles are', () => {
      const bounds = pathBounds(WAVE, true)
      expect(bounds.minX).toBe(0)
      expect(bounds.maxX).toBe(1)
      expect(bounds.maxY).toBe(1)
      // The first segment rises above both of its ends (0.5 and 0.2) but nowhere near its handle at -0.3.
      expect(bounds.minY).toBeLessThan(0.2)
      expect(bounds.minY).toBeGreaterThan(-0.3)
      const sampled = Math.min(...flattenedPath(WAVE, true, 2000).map(point => point.y))
      expect(Math.abs(bounds.minY - sampled)).toBeLessThan(1e-6)
   })

   it('bounds a curve that bulges sideways past both of its nodes', () => {
      const bulge: PathNode[] = [{ x: 0.5, y: 0, out: { x: 1.5, y: 0.3 } }, { x: 0.5, y: 1, in: { x: 1.5, y: 0.7 } }]
      const bounds = pathBounds(bulge, false)
      expect(bounds.maxX).toBeCloseTo(1.25, 10)
      expect(bounds.minX).toBe(0.5)
   })
})

describe('renormalizePath', () => {
   const FRAME: OrientedFrame = { centerX: 300, centerY: 400, width: 120, height: 80, rotation: 30 }

   it('fits the frame to the curve, keeping every point where it was on the page within 0.01 pt under rotation', () => {
      // A drag pulled the wave's middle node up and out past the frame on two sides.
      const dragged: PathNode[] = WAVE.map((node, index) => (index === 1 ? { ...node, x: 0.5, y: -0.4, in: { x: 0.3, y: -0.4 }, out: { x: 0.7, y: -0.4 } } : node))
      for (const rotation of [0, 30, -135, 180]) {
         const before: FramedPath = { frame: { ...FRAME, rotation }, closed: true, nodes: dragged }
         const after = renormalizePath(before)
         expect(after.frame.rotation).toBe(rotation)
         expect(pageDrift(before, after)).toBeLessThan(0.01)
         const bounds = pathBounds(after.nodes, true)
         expect(Math.abs(bounds.minX)).toBeLessThan(1e-4)
         expect(Math.abs(bounds.minY)).toBeLessThan(1e-4)
         expect(Math.abs(bounds.maxX - 1)).toBeLessThan(1e-4)
         expect(Math.abs(bounds.maxY - 1)).toBeLessThan(1e-4)
      }
   })

   it('stores every coordinate on the grid, and gives back the same path when renormalized again', () => {
      const once = renormalizePath({ frame: FRAME, closed: true, nodes: WAVE })
      expect(isPathOnGrid(once.nodes)).toBe(true)
      const twice = renormalizePath(once)
      expect(twice.frame).toEqual(once.frame)
      expect(twice.nodes).toEqual(once.nodes)
   })

   it('round-trips a path already on the grid in its own bounds, frame and nodes unchanged', () => {
      const star = pathFromStar(5, 0.45)
      const framed: FramedPath = { frame: FRAME, closed: true, nodes: star.nodes }
      expect(renormalizePath(framed)).toEqual(framed)
   })

   it('stores 0 on an axis the path is flat along, the frame of no size there, the line kept in place', () => {
      const flat: FramedPath = { frame: FRAME, closed: false, nodes: [{ x: 0.1, y: 0.25 }, { x: 0.6, y: 0.25 }, { x: 0.9, y: 0.25 }] }
      const after = renormalizePath(flat)
      expect(after.frame.height).toBe(0)
      expect(after.frame.width).toBeCloseTo(0.8 * FRAME.width, 9)
      expect(after.nodes.map(node => node.y)).toEqual([0, 0, 0])
      expect(after.nodes.map(node => node.x)).toEqual([0, 0.625, 1])
      expect(pageDrift(flat, after)).toBeLessThan(0.01)
      expect(renormalizePath(after)).toEqual(after)
   })

   it('places a path drawn in page points: a frame of one point at the page origin reads them as they are', () => {
      const unit: OrientedFrame = { centerX: 0.5, centerY: 0.5, width: 1, height: 1, rotation: 0 }
      const drawn: PathNode[] = [{ x: 100, y: 200 }, { x: 160, y: 200 }, { x: 160, y: 240 }]
      const after = renormalizePath({ frame: unit, closed: true, nodes: drawn })
      expect(after.frame).toEqual({ centerX: 130, centerY: 220, width: 60, height: 40, rotation: 0 })
      expect(after.nodes).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])
   })
})

describe('frame points', () => {
   it('turn a point onto the page and back', () => {
      const frame: OrientedFrame = { centerX: 50, centerY: 70, width: 40, height: 20, rotation: 90 }
      expect(framePointToPage(frame, { x: 1, y: 0.5 }).x).toBeCloseTo(50, 9)
      expect(framePointToPage(frame, { x: 1, y: 0.5 }).y).toBeCloseTo(90, 9)
      const back = pagePointToFrame(frame, framePointToPage(frame, { x: 0.25, y: 0.75 }))
      expect(back.x).toBeCloseTo(0.25, 9)
      expect(back.y).toBeCloseTo(0.75, 9)
   })

   it('give a flat path an axis it can be edited along, about the same center', () => {
      const flat: FramedPath = { frame: { centerX: 50, centerY: 70, width: 40, height: 0, rotation: 20 }, closed: false, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }
      const editable = editablePath(flat)
      expect(editable.frame.height).toBeGreaterThan(0)
      expect(editable.nodes.map(node => node.y)).toEqual([0.5, 0.5])
      for (const [index, node] of flat.nodes.entries()) {
         expect(distance(framePointToPage(flat.frame, node), framePointToPage(editable.frame, editable.nodes[index]))).toBeLessThan(1e-9)
      }
      expect(editablePath(renormalizePath(editable))).toEqual(editable)
   })
})

describe('Convert to path', () => {
   it('gives a star its own points, outer point first, on the grid and closed', () => {
      const path = pathFromStar(5, 0.45)
      expect(path.closed).toBe(true)
      const expected = starPoints(5, 0.45)
      expect(path.nodes).toHaveLength(10)
      path.nodes.forEach((node, index) => {
         expect(Object.keys(node)).toEqual(['x', 'y'])
         expect(Math.abs(node.x - expected[index].x)).toBeLessThanOrEqual(0.5e-4)
         expect(Math.abs(node.y - expected[index].y)).toBeLessThanOrEqual(0.5e-4)
      })
      expect(isPathOnGrid(path.nodes)).toBe(true)
      expect(pathBounds(path.nodes, true)).toEqual({ minX: 0, minY: 0, maxX: 1, maxY: 1 })
   })

   it('gives a polygon its corners', () => {
      const path = pathFromPolygon(6)
      expect(path.nodes.map(node => [node.x, node.y])).toEqual(regularPolygonPoints(6).map(point => [Math.round(point.x * 1e4) / 1e4, Math.round(point.y * 1e4) / 1e4]))
   })
})

describe('splitPathSegment', () => {
   const shape: PathShape = { kind: 'path', closed: true, nodes: WAVE }

   it('adds a smooth node on a curved segment, the curve unchanged within 0.01 pt', () => {
      const split = splitPathSegment(shape, 0, 0.4)
      if (split === null) throw new Error('no split')
      expect(split.nodes).toHaveLength(6)
      expect(split.nodes[1].smooth).toBe(true)
      const frame: OrientedFrame = { centerX: 0, centerY: 0, width: 400, height: 300, rotation: 0 }
      // The original segment at t = step / 20: up to 0.4 the first half at step / 8, past it the second at (step - 8) / 12.
      const original = flattenedPath(WAVE.slice(0, 2), false, 20)
      const first = flattenedPath(split.nodes.slice(0, 2), false, 8)
      const second = flattenedPath(split.nodes.slice(1, 3), false, 12)
      original.forEach((point, step) => {
         const onHalf = step <= 8 ? first[step] : second[step - 8]
         expect(distance(framePointToPage(frame, point), framePointToPage(frame, onHalf))).toBeLessThan(0.01)
      })
   })

   it('adds a corner on a straight segment and refuses a segment or a position out of range', () => {
      const split = splitPathSegment(shape, 3, 0.5)
      expect(split?.nodes[4]).toEqual({ x: 0.5, y: 1 })
      expect(splitPathSegment(shape, 5, 0.5)).toBeNull()
      expect(splitPathSegment(shape, 0, 1)).toBeNull()
      expect(splitPathSegment({ ...shape, closed: false }, 4, 0.5)).toBeNull()
   })

   it('splits the closing segment of a closed path at the end of the list', () => {
      const split = splitPathSegment(shape, 4, 0.5)
      expect(split?.nodes.at(-1)).toEqual({ x: 0, y: 0.75 })
   })
})

describe('removePathNode', () => {
   it('keeps a closed path closed and joined, its neighbours keeping their handles', () => {
      const removed = removePathNode({ kind: 'path', closed: true, nodes: WAVE }, 1)
      expect(removed?.closed).toBe(true)
      expect(removed?.nodes).toEqual([WAVE[0], WAVE[2], WAVE[3], WAVE[4]])
   })

   it('drops the handle that pointed past a new end of an open path, and keeps two nodes at least', () => {
      const open: PathShape = { kind: 'path', closed: false, nodes: WAVE.slice(0, 3) }
      expect(removePathNode(open, 0)?.nodes[0]).toEqual({ x: 0.5, y: 0.2, out: { x: 0.7, y: 0.2 }, smooth: true })
      expect(removePathNode(open, 2)?.nodes.at(-1)).toEqual({ x: 0.5, y: 0.2, in: { x: 0.3, y: 0.2 }, smooth: true })
      expect(removePathNode({ kind: 'path', closed: true, nodes: WAVE.slice(0, 2) }, 0)).toBeNull()
      expect(removePathNode(open, 3)).toBeNull()
   })
})
