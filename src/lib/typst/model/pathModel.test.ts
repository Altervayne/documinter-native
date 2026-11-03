import { describe, it, expect } from 'vitest'
import {
   PATH_GRID, editablePath, editedPath, flattenedPath, framePointToPage, isPathOnGrid, movePathHandle, movePathNode, nearestSegmentTime, pagePointToFrame,
   pathBounds, pathFromPolygon, pathFromStar, pathNodesOnPage, pathSegments, removePathNode, renormalizePath, segmentPointAt, setPathNodeSmooth,
   splitPathSegment,
} from './pathModel'
import { findNode } from './nodeIndex'
import { placedPathOf, setPlacedPath } from './placedOperations'
import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { lengthToPt } from '../pageContentArea'
import { regularPolygonPoints, starPoints } from '../shapeGeometry'
import type { OrientedFrame } from '../compilePreview'
import type { PathNode, PathPoint, PathShape, PlacedNode, TypstDocument } from './types'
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

// ###############
// # POINT EDITS #
// ###############

/** A page item drawing `shape`, top left at 100, 120 pt, 200 by 150 pt, turned by `rotation` degrees. */
function placedPathDocument(shape: PathShape, rotation: number): TypstDocument {
   const item: PlacedNode = {
      kind: 'placed', id: 'decor', align: 'top-left', dx: { unit: 'pt', value: 100 }, dy: { unit: 'pt', value: 120 },
      width: { unit: 'pt', value: 200 }, height: { unit: 'pt', value: 150 }, rotation, layer: 'background', frame: { fill: '#e5b84c' }, shape, body: [],
   }
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [item] })] })
}

function decorOf(document: TypstDocument): PlacedNode {
   return findNode(document, 'decor')?.node as PlacedNode
}

/** The item's path in its frame on the page: a top-left item's offsets are its frame's top left. */
function pathOnPage(document: TypstDocument): FramedPath {
   const node = decorOf(document)
   const path = placedPathOf(node)
   if (path === null) throw new Error('no path')
   const frame = { ...path.frame, centerX: lengthToPt(node.dx) + path.frame.width / 2, centerY: lengthToPt(node.dy) + path.frame.height / 2 }
   return { frame, closed: path.closed, nodes: path.nodes }
}

/** Commits `edit` of the item's path as point editing does; throws when it is refused. */
function committed(document: TypstDocument, edit: (shape: PathShape) => PathShape | null): TypstDocument {
   const path = placedPathOf(decorOf(document))
   const edited = path === null ? null : editedPath(path, edit)
   if (edited === null) throw new Error('refused')
   const result = setPlacedPath(document, 'decor', edited)
   if (result.touched.length === 0) throw new Error('nothing committed')
   return result.document
}

describe('point edits on a placed path', () => {
   function waveShape(): PathShape {
      const path = renormalizePath({ frame: { centerX: 0, centerY: 0, width: 200, height: 150, rotation: 0 }, closed: true, nodes: WAVE })
      return { kind: 'path', closed: true, nodes: path.nodes }
   }

   it('keeps the curve where it was within 0.01 pt when a segment is split, the item turned', () => {
      const document = placedPathDocument(waveShape(), 30)
      const before = pathOnPage(document)
      const after = pathOnPage(committed(document, shape => splitPathSegment(shape, 0, 0.4)))
      expect(after.nodes).toHaveLength(6)
      const original = pathSegments(before.nodes, true)[0]
      const [first, second] = pathSegments(after.nodes, true)
      for (let step = 0; step <= 20; step += 1) {
         const t = step / 20
         const expected = framePointToPage(before.frame, segmentPointAt(original, t))
         const onHalf = t <= 0.4 ? segmentPointAt(first, t / 0.4) : segmentPointAt(second, (t - 0.4) / 0.6)
         expect(distance(expected, framePointToPage(after.frame, onHalf))).toBeLessThan(0.01)
      }
   })

   it('keeps a closed path closed when a point is deleted, the other points staying on the page within 0.01 pt', () => {
      const document = placedPathDocument(waveShape(), 30)
      const before = pathOnPage(document)
      const after = pathOnPage(committed(document, shape => removePathNode(shape, 3)))
      expect(after.closed).toBe(true)
      expect(after.nodes).toHaveLength(4)
      const kept = pathNodesOnPage(before).filter((_, index) => index !== 3)
      pathNodesOnPage(after).forEach((node, index) => expect(distance(node, kept[index])).toBeLessThan(0.01))
   })

   it('moves only the point dragged on a turned path: every other point stays on the page within 0.01 pt', () => {
      const document = placedPathDocument(waveShape(), -50)
      const start = pathOnPage(document)
      const end = pathOnPage(committed(document, shape => movePathNode(shape, 1, { x: 1.4, y: -0.3 })))
      const before = pathNodesOnPage(start)
      const after = pathNodesOnPage(end)
      before.forEach((node, index) => {
         if (index !== 1) expect(distance(node, after[index])).toBeLessThan(0.01)
      })
      // The dragged point and the handles sit far out in the grown frame: each stays within the stored grid's step at
      // the new frame's size.
      const gridStepPt = PATH_GRID * Math.max(end.frame.width, end.frame.height)
      expect(distance(after[1], framePointToPage(start.frame, { x: 1.4, y: -0.3 }))).toBeLessThan(gridStepPt)
      const handles = (nodes: readonly PathNode[]): PathPoint[] => nodes.filter((_, index) => index !== 1).flatMap(node => [node.in, node.out].filter((point): point is PathPoint => point !== undefined))
      const handlesAfter = handles(after)
      handles(before).forEach((point, index) => expect(distance(point, handlesAfter[index])).toBeLessThan(gridStepPt))
   })
})

describe('movePathNode and movePathHandle', () => {
   const shape: PathShape = { kind: 'path', closed: false, nodes: WAVE.slice(0, 3) }

   it('carries a point with its handles', () => {
      const moved = movePathNode(shape, 1, { x: 0.6, y: 0.4 })?.nodes[1]
      expect(moved?.smooth).toBe(true)
      expect(moved?.in?.x).toBeCloseTo(0.4, 12)
      expect(moved?.in?.y).toBeCloseTo(0.4, 12)
      expect(moved?.out?.x).toBeCloseTo(0.8, 12)
      expect(moved?.out?.y).toBeCloseTo(0.4, 12)
      expect(movePathNode(shape, 3, { x: 0, y: 0 })).toBeNull()
   })

   it('mirrors the other handle of a smooth point through it, and leaves a corner\'s other handle alone', () => {
      const smooth = movePathHandle(shape, 1, 'out', { x: 0.6, y: 0 })?.nodes[1]
      expect(smooth?.out).toEqual({ x: 0.6, y: 0 })
      expect(smooth?.in?.x).toBeCloseTo(0.4, 12)
      expect(smooth?.in?.y).toBeCloseTo(0.4, 12)
      const cusp: PathShape = { kind: 'path', closed: false, nodes: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5, in: { x: 0.4, y: 0.5 }, out: { x: 0.6, y: 0.5 } }, { x: 1, y: 1 }] }
      expect(movePathHandle(cusp, 1, 'in', { x: 0.5, y: 0.2 })?.nodes[1]).toEqual({ x: 0.5, y: 0.5, in: { x: 0.5, y: 0.2 }, out: { x: 0.6, y: 0.5 } })
      expect(movePathHandle(shape, 0, 'in', { x: 0, y: 0 })).toBeNull()
   })
})

describe('setPathNodeSmooth', () => {
   const square: PathShape = { kind: 'path', closed: true, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] }

   it('gives a point with no handles mirrored ones along the line between its neighbours, a sixth of it each way', () => {
      const node = setPathNodeSmooth(square, 1, true)?.nodes[1]
      expect(node?.smooth).toBe(true)
      expect(node?.in?.x).toBeCloseTo(1 - 1 / 6, 12)
      expect(node?.in?.y).toBeCloseTo(-1 / 6, 12)
      expect(node?.out?.x).toBeCloseTo(1 + 1 / 6, 12)
      expect(node?.out?.y).toBeCloseTo(1 / 6, 12)
   })

   it('mirrors the handles a point had about it, half their span each way', () => {
      const cusp: PathShape = { kind: 'path', closed: false, nodes: [{ x: 0, y: 1 }, { x: 0.5, y: 0.5, in: { x: 0.3, y: 0.5 }, out: { x: 0.5, y: 0.1 } }, { x: 1, y: 1 }] }
      const node = setPathNodeSmooth(cusp, 1, true)?.nodes[1]
      expect(node?.smooth).toBe(true)
      expect(node?.in?.x).toBeCloseTo(0.4, 12)
      expect(node?.in?.y).toBeCloseTo(0.7, 12)
      expect(node?.out?.x).toBeCloseTo(0.6, 12)
      expect(node?.out?.y).toBeCloseTo(0.3, 12)
   })

   it('keeps only the handle that bends a segment at either end of an open path', () => {
      const open: PathShape = { ...square, closed: false }
      const first = setPathNodeSmooth(open, 0, true)?.nodes[0]
      expect(first?.in).toBeUndefined()
      expect(first?.out?.x).toBeCloseTo(1 / 3, 12)
      expect(first?.out?.y).toBeCloseTo(0, 12)
      const last = setPathNodeSmooth(open, 3, true)?.nodes[3]
      expect(last?.out).toBeUndefined()
      expect(last?.in?.x).toBeCloseTo(1 / 3, 12)
      expect(last?.in?.y).toBeCloseTo(1, 12)
   })

   it('turns a smooth point into a corner with no handles, and refuses an index out of range', () => {
      expect(setPathNodeSmooth({ kind: 'path', closed: true, nodes: WAVE }, 1, false)?.nodes[1]).toEqual({ x: 0.5, y: 0.2 })
      expect(setPathNodeSmooth(square, 4, true)).toBeNull()
   })
})

describe('nearestSegmentTime', () => {
   it('finds where a curve passes nearest a point', () => {
      const [segment] = pathSegments(WAVE, false)
      for (const t of [0.1, 0.37, 0.8]) {
         expect(nearestSegmentTime(segment, segmentPointAt(segment, t))).toBeCloseTo(t, 4)
      }
   })
})
