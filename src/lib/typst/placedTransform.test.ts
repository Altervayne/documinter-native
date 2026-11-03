import { describe, it, expect } from 'vitest'

import {
   FRAME_HANDLES, MIN_FRAME_SIDE_PT, handleCursor, heldNudgeShift, heldResizeDelta, keepsAspect, keptOnPaper, localDelta,
   moveMeasure, nudgedOffsets, offsetsReadout, paperLimitOf, paperRect, resizeStep, resizedFrame, rotationToward, sizeReadout, snapMove, snapResize,
   snapToPictureShape, type FrameHandle,
} from './placedTransform'
import { rotatedBounds, unrotatedRect } from './placedGeometry'
import { PT_PER_MM } from './pageContentArea'
import type { OrientedFrame } from './compilePreview'

const round = (value: number): number => Number(value.toFixed(2))

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const A4_PAPER = paperRect(A4)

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

   it('catches a first baseline on a baseline when it is nearer than any box line', () => {
      const rect = { x: 100, y: 95, width: 50, height: 20 }
      const line = { x: 300, y: 100, width: 40, height: 13 }
      // Box lines: the middle 105 is 1.5 from the line's middle 106.5; the baseline 110 is 1 from the line's 111.
      const moved = snapMove(rect, [line], 6, false, { offset: 15, lines: [111] })
      expect(moved.rect.y).toBe(96)
      expect(moved.guides).toContainEqual({ orientation: 'horizontal', position: 111 })
      expect(moved.guides).not.toContainEqual({ orientation: 'horizontal', position: 106.5 })
      const boxWins = snapMove(rect, [line], 6, false, { offset: 15, lines: [130] })
      expect(boxWins.rect.y).toBe(96.5)
      expect(boxWins.guides.some(guide => guide.position === 130)).toBe(false)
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

   it('leaves a frame with no height, a line, with none', () => {
      const line = frame(100, 100, 80, 0)
      expect(resizedFrame(line, 'e', 20, 0, false).height).toBe(0)
      expect(resizedFrame(line, 'se', 20, 10, true).height).toBe(0)
   })

   it('stretches a shape freely, and keeps its proportions with Shift', () => {
      const shape = frame(100, 100, 80, 40)
      const stretched = resizeStep(shape, 'se', 40, 0, false, null, [], 4, true, null)
      expect([stretched.frame.width, stretched.frame.height]).toEqual([120, 40])
      const kept = resizeStep(shape, 'se', 40, 0, true, null, [], 4, true, null)
      expect(kept.frame.width / kept.frame.height).toBeCloseTo(2)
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
      const caught = resizeStep(start, 'w', 3, 0, false, picture, [], 6, false, A4_PAPER)
      expect(caught.followsPicture).toBe(true)
      expect(caught.frame.width).toBeCloseTo(76)
      expect(round(caught.frame.centerX + caught.frame.width / 2)).toBe(140)
      expect(resizeStep(start, 'w', 3, 0, false, picture, [], 6, true, A4_PAPER)).toMatchObject({ followsPicture: false, frame: { width: 77 } })
      expect(resizeStep(start, 'w', 20, 0, false, picture, [], 6, false, A4_PAPER)).toMatchObject({ followsPicture: false, frame: { width: 60 } })
      const southward = resizeStep(frame(100, 100, 76, 60), 's', 0, -18, false, picture, [], 6, false, A4_PAPER)
      expect(southward.followsPicture).toBe(true)
      expect(southward.frame.height).toBeCloseTo(40)
      expect(resizeStep(start, 'w', 3, 0, false, { ...picture, aspect: null }, [], 6, false, A4_PAPER).followsPicture).toBe(false)
   })

   it('keeps a following frame following on a corner that keeps its shape, and stops with Shift', () => {
      const following = { aspect: 2, insetPt: 0, follows: true }
      expect(resizeStep(start, 'se', 40, 0, false, following, [], 6, false, A4_PAPER)).toMatchObject({ followsPicture: true, frame: { width: 120, height: 60 } })
      expect(resizeStep(start, 'se', 40, 0, true, following, [], 6, false, A4_PAPER)).toMatchObject({ followsPicture: false, frame: { width: 120, height: 40 } })
      expect(resizeStep(start, 'se', 40, 0, false, { ...following, follows: false }, [], 6, false, A4_PAPER).followsPicture).toBe(false)
      expect(resizeStep(start, 'se', 40, 0, false, null, [], 6, false, A4_PAPER)).toMatchObject({ followsPicture: false, frame: { width: 120, height: 40 } })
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

// #########
// # PAPER #
// #########

describe('keptOnPaper', () => {
   it('slides a frame dropped or moved past an edge back onto the paper, dropping the guides of the axis it slid on', () => {
      const snapped = { rect: { x: -40, y: 300, width: 170, height: 16 }, guides: [{ orientation: 'vertical' as const, position: 0 }, { orientation: 'horizontal' as const, position: 308 }] }
      expect(keptOnPaper(snapped, 0, A4)).toEqual({ rect: { x: 0, y: 300, width: 170, height: 16 }, guides: [{ orientation: 'horizontal', position: 308 }] })
      expect(keptOnPaper({ rect: { x: 500, y: -48, width: 170, height: 16 }, guides: [] }, 0, A4).rect).toMatchObject({ x: 425.28, y: 0 })
      expect(keptOnPaper({ rect: { x: 100, y: 830, width: 170, height: 16 }, guides: [] }, 0, A4).rect.y).toBeCloseTo(825.89)
   })

   it('leaves a frame on the paper as it is', () => {
      const snapped = { rect: { x: 100, y: 100, width: 170, height: 16 }, guides: [{ orientation: 'vertical' as const, position: 100 }] }
      expect(keptOnPaper(snapped, 0, A4)).toBe(snapped)
   })

   it('holds a turned frame by its turned bounds', () => {
      const kept = keptOnPaper({ rect: { x: -60, y: 400, width: 100, height: 20 }, guides: [] }, 90, A4)
      expect(round(rotatedBounds(kept.rect, 90).x)).toBe(0)
      expect(kept.rect.x).toBeCloseTo(-40)
   })

   it('puts a frame larger than the paper at its top-left corner', () => {
      expect(keptOnPaper({ rect: { x: -80, y: -80, width: 700, height: 900 }, guides: [] }, 0, A4).rect).toMatchObject({ x: 0, y: 0 })
   })
})

describe('paper limits of a resize and a nudge', () => {
   it('stops a resize at the paper\'s edge and keeps resizing along it', () => {
      const start = frame(560, 400, 60, 40)
      const held = heldResizeDelta(start, 'se', 80, 30, false, paperLimitOf(start, A4))
      expect(held.x).toBeCloseTo(5.28, 1)
      expect(held.y).toBeCloseTo(30)
      const step = resizeStep(start, 'e', 80, 0, false, null, [], 6, false, paperLimitOf(start, A4))
      expect(step.frame.centerX + step.frame.width / 2).toBeCloseTo(595.28, 1)
   })

   it('stops a turned frame when its turned bounds reach the edge', () => {
      const start = frame(300, 60, 100, 20, 90)
      const step = resizeStep(start, 'w', -80, 0, false, null, [], 6, false, paperLimitOf(start, A4))
      expect(rotatedBounds(unrotatedRect(step.frame), 90).y).toBeCloseTo(0, 1)
      expect(step.frame.width).toBeCloseTo(110, 1)
   })

   it('lets a frame already past the edge keep hanging there and still resize its other side', () => {
      const start = frame(10, 400, 60, 40)
      const step = resizeStep(start, 'e', 20, 0, false, null, [], 6, false, paperLimitOf(start, A4))
      expect(step.frame.width).toBe(80)
   })

   it('lets go of a picture catch that would take the frame off the paper', () => {
      const start = frame(560, 400, 60, 40)
      const step = resizeStep(start, 'e', 30, 0, false, { aspect: 2.2, insetPt: 0, follows: false }, [], 12, false, paperLimitOf(start, A4))
      expect(step.followsPicture).toBe(false)
      expect(step.frame.centerX + step.frame.width / 2).toBeLessThanOrEqual(595.29)
   })

   it('stops a nudge at the paper\'s edge', () => {
      const box = frame(30, 400, 56, 20)
      expect(heldNudgeShift(box, { x: -5 * PT_PER_MM, y: 0 }, paperLimitOf(box, A4)).x).toBeCloseTo(-2)
      expect(heldNudgeShift(box, { x: 0, y: 5 * PT_PER_MM }, paperLimitOf(box, A4))).toEqual({ x: 0, y: 5 * PT_PER_MM })
   })
})

// ############
// # READOUTS #
// ############

describe('readouts', () => {
   const millimetres = { unit: 'mm', decimalSeparator: ',', inchSymbol: 'po' } as const
   const inches = { unit: 'in', decimalSeparator: '.', inchSymbol: 'in' } as const

   it('prints a size and offsets in the unit, in the language\'s way', () => {
      expect(sizeReadout('{size}', 44 * PT_PER_MM, 20.25 * PT_PER_MM, millimetres)).toBe('44 x 20,3 mm')
      expect(sizeReadout('{size}', 72, 36, inches)).toBe('1 x 0.5 in')
      expect(offsetsReadout('X {x}  Y {y} {unit}', -62 * PT_PER_MM, -0.01, millimetres)).toBe('X -62  Y 0 mm')
      expect(offsetsReadout('X {x}  Y {y} {unit}', 72, 0, { ...inches, inchSymbol: 'po' })).toBe('X 1  Y 0 po')
   })
})
