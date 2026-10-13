import { describe, expect, it } from 'vitest'

import { LABEL_MARGIN_PX, labelShift, labelWrapWidth, type ScreenBox } from './canvasLabelPlacement'

// The canvas scroll area shows 800 x 600 px, 300 px from the window's left and 100 px from its top.
const VIEW: ScreenBox = { left: 300, top: 100, right: 1100, bottom: 700 }

function box(left: number, top: number, width: number, height: number): ScreenBox {
   return { left, top, right: left + width, bottom: top + height }
}

describe('labelShift across', () => {
   it('leaves a label inside the view where it is', () => {
      expect(labelShift(box(500, 300, 120, 22), VIEW)).toEqual({ x: 0, y: 0 })
   })

   it('pulls a label past the left edge in to the margin', () => {
      // A tooltip centered on a value near the page's left edge: its first 60 px are cut by the view.
      expect(labelShift(box(240, 300, 200, 22), VIEW)).toEqual({ x: 300 + LABEL_MARGIN_PX - 240, y: 0 })
   })

   it('pulls a label past the right edge in to the margin', () => {
      expect(labelShift(box(1000, 300, 150, 22), VIEW)).toEqual({ x: 1100 - LABEL_MARGIN_PX - 1150, y: 0 })
   })

   it('keeps the start of a label wider than the view in sight', () => {
      expect(labelShift(box(900, 300, 900, 22), VIEW).x).toBe(300 + LABEL_MARGIN_PX - 900)
   })

   it('counts the margin inside the view, not the window', () => {
      expect(labelShift(box(305, 300, 50, 22), VIEW).x).toBe(3)
      expect(labelShift(box(308, 300, 50, 22), VIEW).x).toBe(0)
   })
})

describe('labelShift up and down', () => {
   // A data value 14 px tall whose top is 10 px under the view's top, its tooltip 8 px above it.
   const VALUE_TOP = 110
   const ABOVE = { side: 'above', gap: 8, across: 14 } as const

   it('flips a label above its target below it when it leaves the top', () => {
      const tooltip = box(500, VALUE_TOP - 8 - 22, 120, 22)
      const shift = labelShift(tooltip, VIEW, ABOVE)
      expect(shift).toEqual({ x: 0, y: 22 + 8 * 2 + 14 })
      // It lands 8 px under the value's bottom.
      expect(tooltip.top + shift.y).toBe(VALUE_TOP + 14 + 8)
   })

   it('flips a label below its target above it when it leaves the bottom', () => {
      const readout = box(500, 690, 120, 20)
      const shift = labelShift(readout, VIEW, { side: 'below', gap: 10, across: 40 })
      expect(shift.y).toBe(-(20 + 10 * 2 + 40))
   })

   it('stays on its side when it fits there', () => {
      expect(labelShift(box(500, 200, 120, 22), VIEW, ABOVE)).toEqual({ x: 0, y: 0 })
   })

   it('moves a label with no other side straight in', () => {
      expect(labelShift(box(500, 95, 120, 22), VIEW)).toEqual({ x: 0, y: 100 + LABEL_MARGIN_PX - 95 })
      expect(labelShift(box(500, 690, 120, 22), VIEW)).toEqual({ x: 0, y: 700 - LABEL_MARGIN_PX - 712 })
   })

   it('stays on the side with less spill, then moves in, when neither side fits', () => {
      // A view 60 px tall around a 40 px target: flipped, the label would spill as far past the bottom.
      const short: ScreenBox = { left: 0, top: 100, right: 800, bottom: 160 }
      const label = box(100, 98, 120, 22)
      const shift = labelShift(label, short, { side: 'above', gap: 4, across: 40 })
      expect(shift.y).toBe(100 + LABEL_MARGIN_PX - 98)
   })

   it('flips and moves across together', () => {
      const tooltip = box(250, 80, 200, 22)
      expect(labelShift(tooltip, VIEW, ABOVE)).toEqual({ x: 58, y: 22 + 16 + 14 })
   })
})

describe('labelShift on a zoomed or scrolled canvas', () => {
   it('follows the view the scroll area shows, wherever the page is', () => {
      // At 300 % the page runs far past the view; scrolled sideways, a label at page x 2400 px sits at screen x 1060.
      const scrolledView: ScreenBox = { left: 300, top: 100, right: 1100, bottom: 700 }
      expect(labelShift(box(1060, 300, 180, 22), scrolledView).x).toBe(1100 - LABEL_MARGIN_PX - 1240)
   })

   it('leaves a label scrolled wholly out of view with its target', () => {
      expect(labelShift(box(1200, 300, 120, 22), VIEW)).toEqual({ x: 0, y: 0 })
      expect(labelShift(box(500, 760, 120, 22), VIEW)).toEqual({ x: 0, y: 0 })
   })

   it('still flips a label whose target shows when the label itself is above the view', () => {
      // The value's top sits on the view's top edge; its tooltip is wholly above it.
      const tooltip = box(500, 100 - 8 - 22, 120, 22)
      expect(labelShift(tooltip, VIEW, { side: 'above', gap: 8, across: 14 }).y).toBe(22 + 16 + 14)
   })
})

describe('labelShift on a measured box', () => {
   // Like a DOMRect: the sides are getters on the prototype, not own fields.
   class MeasuredBox {
      readonly x: number
      readonly y: number
      readonly width: number
      readonly height: number
      constructor(x: number, y: number, width: number, height: number) {
         this.x = x
         this.y = y
         this.width = width
         this.height = height
      }
      get left(): number { return this.x }
      get top(): number { return this.y }
      get right(): number { return this.x + this.width }
      get bottom(): number { return this.y + this.height }
   }

   it('reads the sides it is handed, flip or not', () => {
      expect(labelShift(new MeasuredBox(240, 300, 200, 22), VIEW)).toEqual({ x: 68, y: 0 })
      expect(labelShift(new MeasuredBox(500, 90, 120, 22), VIEW, { side: 'above', gap: 8, across: 14 })).toEqual({ x: 0, y: 52 })
   })
})

describe('labelWrapWidth', () => {
   it('lets a label that fits stay on one line', () => {
      expect(labelWrapWidth(400, VIEW)).toBeNull()
      expect(labelWrapWidth(800 - LABEL_MARGIN_PX * 2, VIEW)).toBeNull()
   })

   it('wraps a label wider than the view at the view less both margins', () => {
      expect(labelWrapWidth(1200, VIEW)).toBe(800 - LABEL_MARGIN_PX * 2)
   })

   it('wraps at the narrower view of a narrow pane', () => {
      expect(labelWrapWidth(300, { left: 0, top: 0, right: 200, bottom: 600 })).toBe(200 - LABEL_MARGIN_PX * 2)
   })
})
