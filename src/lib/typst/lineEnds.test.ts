import { describe, expect, it } from 'vitest'

import { draggedLineEnds, lineEndsOf, lineFrameOf, lineGeometry, MIN_LINE_LENGTH_PT } from './lineEnds'
import { pageItemReference } from './placedGeometry'

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const LEVEL = { centerX: 300, centerY: 200, width: 120, height: 0, rotation: 0 }
const HELD = { shiftKey: false, free: false, targets: [], thresholdPt: 4 }

describe('a line\'s ends', () => {
   it('sit at the left and right ends of its frame, turned with it', () => {
      expect(lineEndsOf(LEVEL)).toEqual({ start: { x: 240, y: 200 }, end: { x: 360, y: 200 } })
      const turned = lineEndsOf({ ...LEVEL, rotation: 90 })
      expect(turned.start.x).toBeCloseTo(300)
      expect(turned.start.y).toBeCloseTo(140)
      expect(turned.end.y).toBeCloseTo(260)
   })

   it('make back the frame they came from, with no height', () => {
      for (const rotation of [0, 30, 90, -45, 180]) {
         const frame = lineFrameOf(lineEndsOf({ ...LEVEL, rotation }))
         expect(frame.centerX).toBeCloseTo(300)
         expect(frame.centerY).toBeCloseTo(200)
         expect(frame.width).toBeCloseTo(120)
         expect(frame.height).toBe(0)
         expect(frame.rotation).toBeCloseTo(rotation)
      }
   })
})

describe('dragging a line\'s end', () => {
   it('moves that end and keeps the other where it is', () => {
      const { ends, guides } = draggedLineEnds(lineEndsOf(LEVEL), 'end', { x: 400, y: 260 }, HELD)
      expect(ends).toEqual({ start: { x: 240, y: 200 }, end: { x: 400, y: 260 } })
      expect(guides).toEqual([])
      const fromStart = draggedLineEnds(lineEndsOf(LEVEL), 'start', { x: 200, y: 150 }, HELD)
      expect(fromStart.ends.end).toEqual({ x: 360, y: 200 })
   })

   it('steps the angle by 45 degrees about the fixed end with Shift, keeping the pointer\'s distance', () => {
      const { ends } = draggedLineEnds(lineEndsOf(LEVEL), 'end', { x: 340, y: 210 }, { ...HELD, shiftKey: true })
      expect(ends.end.y).toBeCloseTo(200)
      expect(ends.end.x).toBeCloseTo(240 + Math.hypot(100, 10))
      const diagonal = draggedLineEnds(lineEndsOf(LEVEL), 'end', { x: 330, y: 280 }, { ...HELD, shiftKey: true })
      expect(diagonal.ends.end.x - 240).toBeCloseTo(diagonal.ends.end.y - 200)
   })

   it('snaps the dragged end to a guide, and Alt frees it', () => {
      const guide = { x: 420, y: 0, width: 0, height: A4.heightPt }
      const caught = draggedLineEnds(lineEndsOf(LEVEL), 'end', { x: 418, y: 230 }, { ...HELD, targets: [guide] })
      expect(caught.ends.end).toEqual({ x: 420, y: 230 })
      expect(caught.guides).toContainEqual({ orientation: 'vertical', position: 420 })
      const free = draggedLineEnds(lineEndsOf(LEVEL), 'end', { x: 418, y: 230 }, { ...HELD, targets: [guide], free: true })
      expect(free.ends.end).toEqual({ x: 418, y: 230 })
   })

   it('never makes the line shorter than its least length', () => {
      const { ends } = draggedLineEnds(lineEndsOf(LEVEL), 'end', { x: 240, y: 200 }, HELD)
      expect(Math.hypot(ends.end.x - 240, ends.end.y - 200)).toBeCloseTo(MIN_LINE_LENGTH_PT)
   })
})

describe('what a released end drag writes', () => {
   it('writes the offsets, the length and the angle, and clears the rotation of a level line', () => {
      const reference = pageItemReference('top-left', A4)
      const turned = lineGeometry(reference, lineFrameOf({ start: { x: 0, y: 0 }, end: { x: 100, y: 100 } }))
      expect(turned.rotation).toBe(45)
      expect(turned.width?.value).toBeCloseTo(Math.hypot(100, 100) / (72 / 25.4), 1)
      const level = lineGeometry(reference, LEVEL)
      expect(level).toEqual({ dx: { unit: 'mm', value: 84.7 }, dy: { unit: 'mm', value: 70.6 }, width: { unit: 'mm', value: 42.3 }, rotation: null })
   })
})
