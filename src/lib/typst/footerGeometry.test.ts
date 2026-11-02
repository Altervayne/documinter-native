import { describe, expect, it } from 'vitest'

import { flowWidthPercentForMm, flowWidthRangeMm, placedOffsetsForPagePosition } from './footerGeometry'
import { flowItemReference, orientedFrameOf, pageItemReference, placedFrameRect, unrotatedRect, type PlacedReference } from './placedGeometry'
import { lengthToPt, PT_PER_MM } from './pageContentArea'
import type { Length, PlaceAlign, PlacedNode } from './model/types'
import type { PageRect } from './pageContentArea'

// A typed page position comes back as the stored offset that draws the frame there: for every alignment, for an item
// anchored in the flow, in the offset's own unit, and counted from the offsets the page drew, never twice.

const PAGE = { widthPt: 210 * PT_PER_MM, heightPt: 297 * PT_PER_MM }

const ALIGNS: readonly PlaceAlign[] = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']

function item(dx: Length, dy: Length, align?: PlaceAlign): PlacedNode {
   return {
      kind: 'placed', id: 'stamp', dx, dy, width: { unit: 'mm', value: 60 }, height: { unit: 'mm', value: 40 }, body: [],
      ...(align === undefined ? {} : { align }),
   }
}

/** Where the page draws the item's unrotated frame from its reference. */
function frameOf(node: PlacedNode, reference: PlacedReference): PageRect {
   return placedFrameRect(reference, lengthToPt(node.dx), lengthToPt(node.dy), lengthToPt(node.width!), lengthToPt(node.height!))
}

/** The frame the typed position draws: the item drawn, the offsets the footer writes, the item drawn again. */
function retyped(node: PlacedNode, reference: PlacedReference, target: { xMm?: number; yMm?: number }): { moved: PageRect; next: PlacedNode } {
   const frame = frameOf(node, reference)
   const geometry = placedOffsetsForPagePosition(node, [reference.fractionX, reference.fractionY], { frame, dx: node.dx, dy: node.dy }, target)
   const next = { ...node, ...geometry }
   return { moved: frameOf(next, reference), next }
}

describe('placedOffsetsForPagePosition', () => {
   it('puts the frame\'s left and top edges at the typed position, whatever the alignment', () => {
      for (const align of ALIGNS) {
         const node = item({ unit: 'mm', value: 12 }, { unit: 'mm', value: -18 }, align)
         const { moved, next } = retyped(node, pageItemReference(align, PAGE), { xMm: 38.1, yMm: 118 })
         expect(moved.x / PT_PER_MM, align).toBeCloseTo(38.1, 1)
         expect(moved.y / PT_PER_MM, align).toBeCloseTo(118, 1)
         expect(next.dx.unit).toBe('mm')
      }
   })

   it('moves an item anchored in the flow from its anchor\'s corner', () => {
      const anchor = { x: 57, y: 300, width: 481, height: 40 }
      const node = item({ unit: 'mm', value: 12 }, { unit: 'mm', value: 18 })
      const { moved, next } = retyped(node, flowItemReference('right', anchor), { xMm: 100 })
      expect(moved.x / PT_PER_MM).toBeCloseTo(100, 1)
      expect(next.dy).toEqual({ unit: 'mm', value: 18 })
   })

   it('keeps each offset in its own unit', () => {
      const reference = pageItemReference('top-left', PAGE)
      const inPoints = retyped(item({ unit: 'pt', value: 10 }, { unit: 'em', value: 2 }), reference, { xMm: 50, yMm: 70 })
      expect(inPoints.next.dx.unit).toBe('pt')
      expect(inPoints.next.dy.unit).toBe('em')
      expect(inPoints.moved.x / PT_PER_MM).toBeCloseTo(50, 1)
      expect(inPoints.moved.y / PT_PER_MM).toBeCloseTo(70, 1)
   })

   it('returns only the axis typed', () => {
      const node = item({ unit: 'mm', value: 0 }, { unit: 'mm', value: 0 })
      const frame = frameOf(node, pageItemReference('top-left', PAGE))
      expect(placedOffsetsForPagePosition(node, [0, 0], { frame, dx: node.dx, dy: node.dy }, { yMm: 30 })).toEqual({ dy: { unit: 'mm', value: 30 } })
   })

   it('places the unrotated frame of a turned item', () => {
      const node = { ...item({ unit: 'mm', value: 20 }, { unit: 'mm', value: 30 }), rotation: 30 }
      const reference = pageItemReference('top-left', PAGE)
      const drawn = orientedFrameOf(frameOf(node, reference), 30)
      const geometry = placedOffsetsForPagePosition(node, [0, 0], { frame: unrotatedRect(drawn), dx: node.dx, dy: node.dy }, { xMm: 25 })
      expect(geometry.dx).toEqual({ unit: 'mm', value: 25 })
   })

   it('counts from the offsets the page drew, so an edit not yet on the page is not applied twice', () => {
      const drawnNode = item({ unit: 'mm', value: 10 }, { unit: 'mm', value: 10 })
      const reference = pageItemReference('top-left', PAGE)
      const frame = frameOf(drawnNode, reference)
      const ahead = { ...drawnNode, dx: { unit: 'mm' as const, value: 40 } }
      const geometry = placedOffsetsForPagePosition(ahead, [0, 0], { frame, dx: drawnNode.dx, dy: drawnNode.dy }, { xMm: 45 })
      expect(geometry.dx).toEqual({ unit: 'mm', value: 45 })
   })

   it('makes up for a size changed since the page was drawn, on an item that grows from its right edge', () => {
      const drawnNode = item({ unit: 'mm', value: -10 }, { unit: 'mm', value: 10 }, 'top-right')
      const reference = pageItemReference('top-right', PAGE)
      const frame = frameOf(drawnNode, reference)
      const wider = { ...drawnNode, width: { unit: 'mm' as const, value: 80 } }
      const geometry = placedOffsetsForPagePosition(wider, [1, 0], { frame, dx: drawnNode.dx, dy: drawnNode.dy }, { xMm: 100 })
      expect(frameOf({ ...wider, ...geometry }, reference).x / PT_PER_MM).toBeCloseTo(100, 1)
   })
})

describe('flowWidthPercentForMm', () => {
   const columnPt = 160 * PT_PER_MM

   it('turns a width into the column percent, to the tenth', () => {
      expect(flowWidthPercentForMm(80, columnPt)).toBe(50)
      expect(flowWidthPercentForMm(53.33, columnPt)).toBe(33.3)
   })

   it('stays within the Width field\'s range', () => {
      expect(flowWidthPercentForMm(1, columnPt)).toBe(10)
      expect(flowWidthPercentForMm(400, columnPt)).toBe(100)
      const range = flowWidthRangeMm(columnPt)
      expect(range.minMm).toBeCloseTo(16)
      expect(range.maxMm).toBeCloseTo(160)
   })
})
