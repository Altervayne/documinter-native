import { describe, it, expect } from 'vitest'

import {
   WIDTH_STOPS_PERCENT, edgeStopsPercent, handleEdge, leafContainerSpan, percentAtEdge, snapThresholdPercent,
   snapWidthPercent, spanAtPercent, storedWidthPercent, widthHandlesOf, widthReadout,
} from './widthResize'
import { PT_PER_MM } from './pageContentArea'

// A content area 100 pt from the page edge, 400 pt wide.
const CONTAINER = { x: 100, width: 400 }

describe('which width handles a leaf shows', () => {
   it('puts the handle on the edge that follows the width, both edges for a centered leaf', () => {
      expect(widthHandlesOf('left')).toEqual(['east'])
      expect(widthHandlesOf('right')).toEqual(['west'])
      expect(widthHandlesOf('center')).toEqual(['west', 'east'])
   })
})

describe('the container a leaf is laid out in', () => {
   it('reads it back from the region at the leaf alignment', () => {
      const region = { x: 300, width: 200, containerWidth: 400 }
      expect(leafContainerSpan(region, 'right', 50)).toEqual(CONTAINER)
      expect(leafContainerSpan({ ...region, x: 100 }, 'left', 50)).toEqual(CONTAINER)
      expect(leafContainerSpan({ ...region, x: 200 }, 'center', 50)).toEqual(CONTAINER)
   })

   it('reads the width back from the percentage when the region does not know it', () => {
      expect(leafContainerSpan({ x: 100, width: 200 }, 'left', 50)).toEqual(CONTAINER)
   })
})

describe('what a dragged edge makes of the width', () => {
   it('keeps the aligned edge in place, so the dragged edge stays under the pointer', () => {
      const left = spanAtPercent(CONTAINER, 'left', percentAtEdge(350, 'east', 'left', CONTAINER))
      expect(handleEdge(left, 'east')).toBe(350)
      expect(left.x).toBe(100)
      const right = spanAtPercent(CONTAINER, 'right', percentAtEdge(250, 'west', 'right', CONTAINER))
      expect(handleEdge(right, 'west')).toBe(250)
      expect(right.x + right.width).toBe(500)
   })

   it('mirrors a centered leaf: both edges move by the distance the dragged one moved', () => {
      expect(percentAtEdge(400, 'east', 'center', CONTAINER)).toBe(50)
      expect(percentAtEdge(200, 'west', 'center', CONTAINER)).toBe(50)
      const span = spanAtPercent(CONTAINER, 'center', 50)
      expect([span.x, span.x + span.width]).toEqual([200, 400])
   })
})

describe('snapping a dragged width', () => {
   it('catches the common fractions within the threshold and rounds to the tenth', () => {
      expect(snapWidthPercent(49, WIDTH_STOPS_PERCENT, 2, false, 10, 100)).toEqual({ percent: 50, snapped: true })
      expect(snapWidthPercent(34.5, WIDTH_STOPS_PERCENT, 2, false, 10, 100)).toEqual({ percent: 33.3, snapped: true })
      expect(snapWidthPercent(99, WIDTH_STOPS_PERCENT, 2, false, 10, 100)).toEqual({ percent: 100, snapped: true })
   })

   it('takes whole percents between stops, and anywhere with Alt held', () => {
      expect(snapWidthPercent(41.4, WIDTH_STOPS_PERCENT, 2, false, 10, 100)).toEqual({ percent: 41, snapped: false })
      expect(snapWidthPercent(49, WIDTH_STOPS_PERCENT, 2, true, 10, 100)).toEqual({ percent: 49, snapped: false })
   })

   it('clamps to the bounds', () => {
      expect(snapWidthPercent(130, WIDTH_STOPS_PERCENT, 2, true, 10, 100).percent).toBe(100)
      expect(snapWidthPercent(-5, WIDTH_STOPS_PERCENT, 2, false, 10, 100).percent).toBe(10)
   })

   it('lines the dragged edge up with the edges of other boxes', () => {
      const stops = edgeStopsPercent([{ x: 150, width: 262 }], 'east', 'left', CONTAINER)
      expect(stops).toEqual([12.5, 78])
      expect(snapWidthPercent(77.2, stops, 2, false, 10, 100)).toEqual({ percent: 78, snapped: true })
   })

   it('checks both edges of a centered leaf and leaves out the container edges', () => {
      expect(edgeStopsPercent([{ x: 150, width: 300 }], 'east', 'center', CONTAINER)).toEqual([75, 75])
      expect(edgeStopsPercent([CONTAINER], 'west', 'right', CONTAINER)).toEqual([])
   })

   it('reaches as far on screen whatever the alignment: a centered width moves twice as fast', () => {
      expect(snapThresholdPercent('left', 800, 8)).toBe(1)
      expect(snapThresholdPercent('center', 800, 8)).toBe(2)
      expect(snapThresholdPercent('left', 0, 8)).toBe(0)
   })
})

describe('the width readout and the stored width', () => {
   it('writes the whole percent and the width in the unit, in the language', () => {
      expect(widthReadout('{percent}%, {length}', 62, 105 * PT_PER_MM, { unit: 'mm', decimalSeparator: '.', inchSymbol: 'in' })).toBe('62%, 105 mm')
      expect(widthReadout('{percent} %, {length}', 33.3, 56.44 * PT_PER_MM, { unit: 'mm', decimalSeparator: ',', inchSymbol: 'po' })).toBe('33 %, 56,4 mm')
      expect(widthReadout('{percent} %, {length}', 50, 108, { unit: 'in', decimalSeparator: ',', inchSymbol: 'po' })).toBe('50 %, 1,5 po')
   })

   it('stores no width at full width', () => {
      expect(storedWidthPercent(100)).toBeUndefined()
      expect(storedWidthPercent(62)).toBe(62)
   })
})
