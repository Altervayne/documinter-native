import { describe, expect, it } from 'vitest'

import { isInView, pointBelow, pointInside, type ScreenBox } from './keyboardMenuAnchor'

// Where a menu opened from the keys sits: under the node's box, or inside the page or the guide's strip, always on
// the visible part of the canvas column.

const VIEW: ScreenBox = { left: 200, top: 100, right: 1200, bottom: 900 }

function box(left: number, top: number, width: number, height: number): ScreenBox {
   return { left, top, right: left + width, bottom: top + height }
}

describe('pointBelow', () => {
   it('opens under the box, at its left edge', () => {
      expect(pointBelow(box(300, 200, 400, 30), VIEW)).toEqual({ x: 300, y: 236 })
   })

   it('stays on screen for a box taller than the view or partly scrolled away', () => {
      expect(pointBelow(box(300, 50, 400, 2000), VIEW)).toEqual({ x: 300, y: 906 })
      expect(pointBelow(box(100, 50, 400, 20), VIEW)).toEqual({ x: 200, y: 106 })
   })
})

describe('pointInside', () => {
   it('opens a little inside the visible corner of the page', () => {
      expect(pointInside(box(400, 300, 600, 800), VIEW)).toEqual({ x: 424, y: 324 })
      expect(pointInside(box(400, -500, 600, 2000), VIEW)).toEqual({ x: 424, y: 124 })
   })
})

describe('isInView', () => {
   it('tells a box on screen from one scrolled away', () => {
      expect(isInView(box(300, 200, 10, 10), VIEW)).toBe(true)
      expect(isInView(box(300, 950, 10, 10), VIEW)).toBe(false)
      expect(isInView(box(300, 50, 10, 60), VIEW)).toBe(true)
   })
})
