import { describe, it, expect } from 'vitest'

import {
   FRAME_HANDLES, MIN_FRAME_SIDE_PT, handleCursor, keepsAspect, localDelta, millimetresText, moveMeasure, nudgedOffsets, resizeStep, resizedFrame,
   rotationToward, sizeReadout, snapMove, snapResize, snapToPictureShape, type FrameHandle,
} from './placedTransform'
import { rotatedBounds, unrotatedRect } from './placedGeometry'
import { PT_PER_MM } from './pageContentArea'
import type { OrientedFrame } from './compilePreview'

const round = (value: number): number => Number(value.toFixed(2))

function frame(centerX: number, centerY: number, width: number, height: number, rotation = 0): OrientedFrame {
   return { centerX, centerY, width, height, rotation }
}

// ########
// # MOVE #
// ########

describe('snapMove', () => {
   const margin = { x: 50, y: 50, width: 495, height: 740 }

   it('catches an edge within the threshold and says which line caught it', () => {
      const moved = snapMove({ x: 53, y: 300, width: 100, height: 40 }, [margin], 6, false)
      expect(moved.rect.x).toBe(50)
      expect(moved.rect.y).toBe(300)
      expect(moved.guides).toContainEqual({ orientation: 'vertical', position: 50 })
   })

   it('leaves the frame where it is past the threshold, with Alt, or with nothing to snap to', () => {
      const rect = { x: 60, y: 300, width: 100, height: 40 }
      expect(snapMove(rect, [margin], 6, false)).toEqual({ rect, guides: [] })
      expect(snapMove({ ...rect, x: 53 }, [margin], 6, true).rect.x).toBe(53)
      expect(snapMove(rect, [], 6, false).rect).toBe(rect)
   })

   it('catches a center on a center', () => {
      const moved = snapMove({ x: 245, y: 300, width: 100, height: 40 }, [{ x: 0, y: 0, width: 595, height: 842 }], 6, false)
      expect(moved.rect.x + moved.rect.width / 2).toBe(297.5)
   })
})

describe('moveMeasure', () => {
   it('measures the nearest gap to a box beside or above the frame', () => {
      const rect = { x: 100, y: 100, width: 50, height: 30 }
      const beside = { x: 170, y: 110, width: 40, height: 10 }
      const below = { x: 110, y: 200, width: 20, height: 10 }
      expect(moveMeasure(rect, [beside, below], null)).toEqual({ kind: 'gap', axis: 'x', start: 150, end: 170, across: 115 })
      expect(moveMeasure(rect, [below], null)).toEqual({ kind: 'gap', axis: 'y', start: 130, end: 200, across: 120 })
   })

   it('falls back to the offsets from the reference when no box shares a row or a column', () => {
      const rect = { x: 100, y: 100, width: 50, height: 30 }
      const reference = { x: 300, y: 80, fractionX: 1, fractionY: 0 }
      expect(moveMeasure(rect, [{ x: 400, y: 400, width: 10, height: 10 }], reference)).toEqual({ kind: 'offsets', dxPt: -150, dyPt: 20 })
   })
})

// ##########
// # RESIZE #
// ##########

describe('resizedFrame', () => {
   it('keeps the edges a side handle does not drag', () => {
      const start = frame(100, 100, 80, 40)
      const east = resizedFrame(start, 'e', 20, 0, false)
      expect(unrotatedRect(east)).toEqual({ x: 60, y: 80, width: 100, height: 40 })
      const north = resizedFrame(start, 'n', 0, -10, false)
      expect(unrotatedRect(north)).toEqual({ x: 60, y: 70, width: 80, height: 50 })
   })

   it('resizes along a turned frame\'s own axes, its far corner staying put on the page', () => {
      const start = frame(100, 100, 80, 40, 30)
      const corner = (box: OrientedFrame, x: number, y: number): { x: number; y: number } => {
         const radians = box.rotation * Math.PI / 180
         const localX = (x - 0.5) * box.width
         const localY = (y - 0.5) * box.height
         return {
            x: round(box.centerX + localX * Math.cos(radians) - localY * Math.sin(radians)),
            y: round(box.centerY + localX * Math.sin(radians) + localY * Math.cos(radians)),
         }
      }
      const resized = resizedFrame(start, 'se', 15, 10, false)
      expect(resized.width).toBe(95)
      expect(resized.height).toBe(50)
      expect(corner(resized, 0, 0)).toEqual(corner(start, 0, 0))
   })

   it('keeps the aspect on a corner when asked, and never goes under the minimum', () => {
      const start = frame(100, 100, 80, 40)
      const even = resizedFrame(start, 'se', 40, 0, true)
      expect(even.width / even.height).toBeCloseTo(2)
      expect(even.width).toBe(120)
      const tiny = resizedFrame(start, 'w', 500, 0, false)
      expect(tiny.width).toBe(MIN_FRAME_SIDE_PT)
      expect(round(tiny.centerX + tiny.width / 2)).toBe(140)
   })
})

describe('image frame handles', () => {
   const start = frame(100, 100, 80, 40)
   const drag = (handle: FrameHandle, shiftKey: boolean, localDx: number, localDy: number): OrientedFrame =>
      resizedFrame(start, handle, localDx, localDy, keepsAspect(true, shiftKey))

   it('offers every frame its eight handles', () => {
      expect([...FRAME_HANDLES].sort()).toEqual(['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w'])
   })

   it('keeps an image frame\'s aspect on each corner, and frees it with Shift', () => {
      for (const handle of ['nw', 'ne', 'se', 'sw'] as const) {
         const even = drag(handle, false, handle.includes('e') ? 40 : -40, 0)
         expect(even.width / even.height).toBeCloseTo(2)
         expect(even.width).toBe(120)
         const free = drag(handle, true, handle.includes('e') ? 40 : -40, 0)
         expect(free).toMatchObject({ width: 120, height: 40 })
      }
   })

   it('changes an image frame\'s shape on each side, with or without Shift', () => {
      expect(drag('e', false, 20, 0)).toMatchObject({ width: 100, height: 40 })
      expect(drag('w', false, -20, 0)).toMatchObject({ width: 100, height: 40 })
      expect(drag('n', false, 0, -20)).toMatchObject({ width: 80, height: 60 })
      expect(drag('s', true, 0, 20)).toMatchObject({ width: 80, height: 60 })
   })

   it('catches a side on the picture shape within the threshold, its padding counted, and follows the picture', () => {
      // A picture twice as wide as tall, 2 pt of padding: at 40 pt tall the frame follows it at (40 - 4) x 2 + 4 = 76 pt.
      const picture = { aspect: 2, insetPt: 2, follows: false }
      const caught = resizeStep(start, 'w', 3, 0, false, picture, [], 6, false)
      expect(caught.followsPicture).toBe(true)
      expect(caught.frame.width).toBeCloseTo(76)
      expect(round(caught.frame.centerX + caught.frame.width / 2)).toBe(140)
      expect(resizeStep(start, 'w', 3, 0, false, picture, [], 6, true)).toMatchObject({ followsPicture: false, frame: { width: 77 } })
      expect(resizeStep(start, 'w', 20, 0, false, picture, [], 6, false)).toMatchObject({ followsPicture: false, frame: { width: 60 } })
      const southward = resizeStep(frame(100, 100, 76, 60), 's', 0, -18, false, picture, [], 6, false)
      expect(southward.followsPicture).toBe(true)
      expect(southward.frame.height).toBeCloseTo(40)
      expect(resizeStep(start, 'w', 3, 0, false, { ...picture, aspect: null }, [], 6, false).followsPicture).toBe(false)
   })

   it('keeps a following frame following on a corner that keeps its shape, and stops with Shift', () => {
      const following = { aspect: 2, insetPt: 0, follows: true }
      expect(resizeStep(start, 'se', 40, 0, false, following, [], 6, false)).toMatchObject({ followsPicture: true, frame: { width: 120, height: 60 } })
      expect(resizeStep(start, 'se', 40, 0, true, following, [], 6, false)).toMatchObject({ followsPicture: false, frame: { width: 120, height: 40 } })
      expect(resizeStep(start, 'se', 40, 0, false, { ...following, follows: false }, [], 6, false).followsPicture).toBe(false)
      expect(resizeStep(start, 'se', 40, 0, false, null, [], 6, false)).toMatchObject({ followsPicture: false, frame: { width: 120, height: 40 } })
   })

   it('never catches a corner on the picture shape', () => {
      expect(snapToPictureShape(start, 'ne', start, 2, 0, 100)).toBeNull()
   })

   it('frees a text frame\'s corners unless Shift is held', () => {
      expect(keepsAspect(false, false)).toBe(false)
      expect(keepsAspect(false, true)).toBe(true)
      expect(keepsAspect(true, false)).toBe(true)
      expect(keepsAspect(true, true)).toBe(false)
   })
})

describe('snapResize', () => {
   it('catches the dragged edge of an upright frame on a line', () => {
      const start = frame(100, 100, 80, 40)
      const snapped = snapResize(start, 'e', 17, 0, false, [{ x: 160, y: 0, width: 50, height: 50 }], 6, false)
      expect(round(snapped.frame.centerX + snapped.frame.width / 2)).toBe(160)
      expect(snapped.guides).toEqual([{ orientation: 'vertical', position: snapped.frame.centerX + snapped.frame.width / 2 }])
   })

   it('catches a turned frame\'s bound, not its own edge', () => {
      const start = frame(100, 100, 80, 40, -10)
      const snapped = snapResize(start, 'e', 18, 0, false, [{ x: 163, y: 0, width: 50, height: 50 }], 6, false)
      const bounds = rotatedBounds(unrotatedRect(snapped.frame), snapped.frame.rotation)
      expect(round(bounds.x + bounds.width)).toBe(163)
   })

   it('leaves the frame free with Alt', () => {
      const start = frame(100, 100, 80, 40)
      expect(snapResize(start, 'e', 17, 0, false, [{ x: 160, y: 0, width: 50, height: 50 }], 6, true).frame.width).toBe(97)
   })
})

describe('handleCursor', () => {
   it('turns the cursor with the frame', () => {
      expect(handleCursor('e', 0)).toBe('ew-resize')
      expect(handleCursor('e', 90)).toBe('ns-resize')
      expect(handleCursor('n', 45)).toBe('nesw-resize')
      expect(handleCursor('se', -10)).toBe('nwse-resize')
   })
})

describe('localDelta', () => {
   it('turns a page move into the frame\'s axes', () => {
      const local = localDelta(90, 0, 10)
      expect(round(local.x)).toBe(10)
      expect(round(local.y)).toBe(0)
   })
})

// ##########
// # ROTATE #
// ##########

describe('rotationToward', () => {
   const center = { x: 100, y: 100 }
   const at = (degrees: number): { x: number; y: number } => {
      const radians = (degrees - 90) * Math.PI / 180
      return { x: center.x + Math.cos(radians) * 50, y: center.y + Math.sin(radians) * 50 }
   }
   const none = { shiftKey: false, altKey: false }

   it('points the frame\'s top at the pointer', () => {
      expect(rotationToward(center, at(0), none)).toBe(0)
      expect(rotationToward(center, at(-10), none)).toBe(-10)
      expect(rotationToward(center, at(135), none)).toBe(135)
   })

   it('settles on square angles within a few degrees unless Alt is down', () => {
      expect(rotationToward(center, at(88), none)).toBe(90)
      expect(rotationToward(center, at(-178), none)).toBe(180)
      expect(rotationToward(center, at(88), { shiftKey: false, altKey: true })).toBe(88)
   })

   it('steps by 15 degrees with Shift', () => {
      expect(rotationToward(center, at(-19), { shiftKey: true, altKey: false })).toBe(-15)
      expect(rotationToward(center, at(38), { shiftKey: true, altKey: false })).toBe(45)
   })
})

// #########
// # NUDGE #
// #########

describe('nudgedOffsets', () => {
   it('moves one millimetre, five with Shift, in the arrow\'s direction', () => {
      const node = { dx: { unit: 'mm' as const, value: 10 }, dy: { unit: 'mm' as const, value: -2 } }
      expect(nudgedOffsets(node, 'ArrowRight', false)).toEqual({ dx: { unit: 'mm', value: 11 }, dy: { unit: 'mm', value: -2 } })
      expect(nudgedOffsets(node, 'ArrowUp', true)).toEqual({ dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: -7 } })
      expect(nudgedOffsets(node, 'Enter', false)).toBeNull()
   })

   it('writes millimetres whatever the offsets were stored in', () => {
      const node = { dx: { unit: 'pt' as const, value: 10 * PT_PER_MM }, dy: { unit: 'pt' as const, value: 0 } }
      expect(nudgedOffsets(node, 'ArrowLeft', false)?.dx).toEqual({ unit: 'mm', value: 9 })
   })
})

// ############
// # READOUTS #
// ############

describe('readouts', () => {
   it('prints millimetres to the tenth in the language\'s way', () => {
      expect(millimetresText(44 * PT_PER_MM, '.')).toBe('44.0')
      expect(millimetresText(12.25 * PT_PER_MM, ',')).toBe('12,3')
      expect(millimetresText(-0.01, '.')).toBe('0.0')
      expect(sizeReadout('{width} x {height} mm', 44 * PT_PER_MM, 20 * PT_PER_MM, ',')).toBe('44,0 x 20,0 mm')
   })
})
