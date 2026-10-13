/*
 * Where a floating label over the Typst canvas (a tooltip, a readout, a chip) is pulled to so it stays inside the part
 * of the canvas the scroll area shows: in by the margin across first, then over to the other side of what it labels
 * when it leaves its side's edge and the other side has more room, then in up or down. A label wider than the view
 * wraps at the view's width. A label wholly out of view, with what it labels, stays where it is: it scrolls away with
 * its target instead of piling up at an edge. Everything is in CSS pixels on screen.
 */

// #########
// # TYPES #
// #########

/** A box on screen, in CSS pixels. */
export interface ScreenBox {
   left:   number
   top:    number
   right:  number
   bottom: number
}

/** A label above or below what it labels, which may go over to the other side: its gap to the target and the
 *  target's height, which the label jumps along with the two gaps. A label beside a point has no height to jump. */
export interface LabelFlip {
   side:   'above' | 'below'
   gap:    number
   across: number
}

export interface LabelShift {
   x: number
   y: number
}

// #############
// # CONSTANTS #
// #############

export const LABEL_MARGIN_PX = 8

// ###########
// # HELPERS #
// ###########

/** The view less the margin on every side. */
function insetBox(box: ScreenBox, margin: number): ScreenBox {
   return { left: box.left + margin, top: box.top + margin, right: box.right - margin, bottom: box.bottom - margin }
}

/** The label and the target it jumps over to flip, as one box. Built field by field: a measured DOMRect keeps its
 *  sides on its prototype, where a spread never sees them. */
function footprintOf(rect: ScreenBox, flip: LabelFlip | null): ScreenBox {
   const reach = flip === null ? 0 : flip.gap + flip.across
   return {
      left:   rect.left,
      right:  rect.right,
      top:    flip?.side === 'below' ? rect.top - reach : rect.top,
      bottom: flip?.side === 'above' ? rect.bottom + reach : rect.bottom,
   }
}

function overlaps(box: ScreenBox, view: ScreenBox): boolean {
   return box.right > view.left && box.left < view.right && box.bottom > view.top && box.top < view.bottom
}

/** The move that brings [start, end] inside [low, high]; a span longer than the room keeps its start in. */
function shiftInto(start: number, end: number, low: number, high: number): number {
   if (start < low) return low - start
   if (end > high) return Math.max(high - end, low - start)
   return 0
}

// #######
// # API #
// #######

/** The width a label wraps at to fit the view less the margin on both sides, or null when it fits unwrapped. */
export function labelWrapWidth(width: number, view: ScreenBox, margin: number = LABEL_MARGIN_PX): number | null {
   const room = Math.max(0, view.right - view.left - margin * 2)
   return width > room ? room : null
}

/** How far to move a label, drawn at `rect`, so it sits inside the view less the margin. */
export function labelShift(rect: ScreenBox, view: ScreenBox, flip: LabelFlip | null = null, margin: number = LABEL_MARGIN_PX): LabelShift {
   if (!overlaps(footprintOf(rect, flip), view)) return { x: 0, y: 0 }
   const room = insetBox(view, margin)
   const x = shiftInto(rect.left, rect.right, room.left, room.right)

   let y = 0
   if (flip !== null) {
      const jump = rect.bottom - rect.top + flip.gap * 2 + flip.across
      const sign = flip.side === 'above' ? 1 : -1
      const spill = flip.side === 'above' ? room.top - rect.top : rect.bottom - room.bottom
      const flippedSpill = flip.side === 'above' ? rect.bottom + jump - room.bottom : room.top - (rect.top - jump)
      if (spill > 0 && Math.max(0, flippedSpill) < spill) y = sign * jump
   }
   y += shiftInto(rect.top + y, rect.bottom + y, room.top, room.bottom)
   return { x, y }
}
