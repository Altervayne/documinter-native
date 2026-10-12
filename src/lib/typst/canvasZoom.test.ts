import { describe, expect, it } from 'vitest'

import {
   anchorScrollDelta, clampZoomPercent, effectiveZoomPercent, explicitPageWidthPx, FIT_WIDTH, fitWidthPx, pageDisplayWidthPx, percentZoom,
   scaledZoomPercent, steppedZoom, steppedZoomPercent, wheelZoomFactor, withTabZoom, zoomAfter, zoomOfTab, zoomShortcutOf, ZOOM_PRESETS,
   ZOOM_STEPS, type CanvasZoom, type ZoomAnchor,
} from './canvasZoom'

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const WIDE_PANE = { width: 1000, height: 700 }
const NARROW_PANE = { width: 500, height: 700 }

describe('the levels', () => {
   it('steps through the ladder from 25% to 300%, and offers the six presets', () => {
      expect(ZOOM_STEPS).toEqual([25, 33, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300])
      expect(ZOOM_PRESETS).toEqual([50, 75, 100, 150, 200, 300])
   })

   it('steps from the percent a fit mode shows', () => {
      expect(steppedZoom(FIT_WIDTH, 95.75, 1)).toEqual(percentZoom(100))
      expect(steppedZoom(FIT_WIDTH, 95.75, -1)).toEqual(percentZoom(90))
      expect(steppedZoom({ kind: 'fitPage' }, 52.4, -1)).toEqual(percentZoom(50))
   })

   it('skips a level within half a percent of the shown one', () => {
      expect(steppedZoomPercent(99.6, 1)).toBe(110)
      expect(steppedZoomPercent(100, -1)).toBe(90)
      expect(steppedZoomPercent(25.3, -1)).toBeNull()
   })

   it('stays put past either end of the ladder', () => {
      const atCap = percentZoom(300)
      expect(steppedZoom(atCap, 300, 1)).toBe(atCap)
      const atFloor = percentZoom(25)
      expect(steppedZoom(atFloor, 25, -1)).toBe(atFloor)
   })

   it('clamps a percent to 25-300%', () => {
      expect(percentZoom(400)).toEqual({ kind: 'percent', percent: 300 })
      expect(percentZoom(10)).toEqual({ kind: 'percent', percent: 25 })
      expect(clampZoomPercent(Number.NaN)).toBe(100)
      expect(scaledZoomPercent(250, 2)).toBe(300)
   })

   it('runs a command from the zoom it starts on', () => {
      expect(zoomAfter({ kind: 'step', direction: 1 }, FIT_WIDTH, 87)).toEqual(percentZoom(90))
      expect(zoomAfter({ kind: 'set', zoom: { kind: 'fitPage' } }, percentZoom(200), 200)).toEqual({ kind: 'fitPage' })
   })
})

describe('the page width at a zoom', () => {
   it('fits the width up to 760 px, by CSS alone', () => {
      expect(fitWidthPx(WIDE_PANE)).toBe(760)
      expect(fitWidthPx(NARROW_PANE)).toBe(500)
      expect(explicitPageWidthPx(FIT_WIDTH, A4, WIDE_PANE)).toBeNull()
   })

   it('draws a point as 96/72 px at 100%, so A4 is 793.7 px wide', () => {
      expect(pageDisplayWidthPx(percentZoom(100), A4, WIDE_PANE)).toBeCloseTo(793.71, 2)
      expect(pageDisplayWidthPx(percentZoom(300), A4, NARROW_PANE)).toBeCloseTo(2381.12, 2)
      expect(pageDisplayWidthPx(percentZoom(50), A4, NARROW_PANE)).toBeCloseTo(396.85, 2)
   })

   it('fits a whole page in the pane height, never wider than fit width', () => {
      expect(pageDisplayWidthPx({ kind: 'fitPage' }, A4, WIDE_PANE)).toBeCloseTo(700 * 595.28 / 841.89, 6)
      expect(pageDisplayWidthPx({ kind: 'fitPage' }, A4, { width: 1000, height: 3000 })).toBe(760)
   })

   it('reads the percent a fit mode shows', () => {
      expect(effectiveZoomPercent(FIT_WIDTH, A4, WIDE_PANE)).toBeCloseTo(95.75, 2)
      expect(effectiveZoomPercent({ kind: 'fitPage' }, A4, WIDE_PANE)).toBeCloseTo(62.36, 2)
      expect(effectiveZoomPercent(percentZoom(150), A4, WIDE_PANE)).toBe(150)
   })
})

describe('Ctrl+wheel', () => {
   it('zooms in on a wheel turned away and out on one turned toward, a mouse notch being one moderate step', () => {
      expect(wheelZoomFactor(-100, 0)).toBeCloseTo(Math.exp(0.25), 6)
      expect(wheelZoomFactor(100, 0)).toBeCloseTo(Math.exp(-0.25), 6)
      expect(wheelZoomFactor(3, 1)).toBeCloseTo(Math.exp(-0.25), 6)
   })

   it('follows a pinch made of small deltas', () => {
      expect(wheelZoomFactor(-4, 0)).toBeCloseTo(Math.exp(0.04), 6)
   })
})

describe('the point kept in place', () => {
   it('scrolls so the page point sits back under the pointer', () => {
      const anchor: ZoomAnchor = { page: 1, point: { x: 100, y: 200 }, view: { x: 300, y: 400 } }
      const frame = { left: 50, top: -1000, pxPerPt: 2 }
      const origin = { left: 10, top: 20 }
      const delta = anchorScrollDelta(anchor, frame, origin)
      expect(delta).toEqual({ left: -60, top: -1020 })
      // Scrolling by the delta moves the page the other way: the point then lands at the anchor's view point.
      expect(frame.left - delta.left + anchor.point.x * frame.pxPerPt).toBe(origin.left + anchor.view.x)
      expect(frame.top - delta.top + anchor.point.y * frame.pxPerPt).toBe(origin.top + anchor.view.y)
   })
})

describe('the zoom shortcuts', () => {
   it('reads Ctrl+0 and Ctrl+1 from the physical key, as an AZERTY keyboard types them', () => {
      expect(zoomShortcutOf({ key: 'à', code: 'Digit0' })).toEqual({ kind: 'set', zoom: FIT_WIDTH })
      expect(zoomShortcutOf({ key: '&', code: 'Digit1' })).toEqual({ kind: 'set', zoom: percentZoom(100) })
      expect(zoomShortcutOf({ key: '0', code: 'Numpad0' })).toEqual({ kind: 'set', zoom: FIT_WIDTH })
      expect(zoomShortcutOf({ key: '1', code: 'Numpad1' })).toEqual({ kind: 'set', zoom: percentZoom(100) })
   })

   it('zooms in on = or + and out on -, wherever the layout puts them', () => {
      expect(zoomShortcutOf({ key: '=', code: 'Equal' })).toEqual({ kind: 'step', direction: 1 })
      expect(zoomShortcutOf({ key: '+', code: 'Equal' })).toEqual({ kind: 'step', direction: 1 })
      expect(zoomShortcutOf({ key: '+', code: 'NumpadAdd' })).toEqual({ kind: 'step', direction: 1 })
      // AZERTY types the minus on the 6 key.
      expect(zoomShortcutOf({ key: '-', code: 'Digit6' })).toEqual({ kind: 'step', direction: -1 })
      expect(zoomShortcutOf({ key: '-', code: 'NumpadSubtract' })).toEqual({ kind: 'step', direction: -1 })
   })

   it('leaves every other key alone', () => {
      expect(zoomShortcutOf({ key: 'z', code: 'KeyW' })).toBeNull()
      expect(zoomShortcutOf({ key: '2', code: 'Digit2' })).toBeNull()
   })
})

describe('the zoom of each open tab', () => {
   it('keeps a tab its zoom across a switch to another tab and back', () => {
      const open = ['first', 'second']
      const zoomed = withTabZoom(new Map(), 'first', percentZoom(200), open)
      expect(zoomOfTab(zoomed, 'second')).toEqual(FIT_WIDTH)
      expect(zoomOfTab(zoomed, 'first')).toEqual(percentZoom(200))
   })

   it('keeps no entry for fit width, and drops a closed tab', () => {
      const both = withTabZoom(withTabZoom(new Map(), 'first', percentZoom(50), ['first', 'second']), 'second', { kind: 'fitPage' }, ['first', 'second'])
      expect([...both.keys()]).toEqual(['first', 'second'])
      const afterClose = withTabZoom(both, 'second', FIT_WIDTH, ['second'])
      expect(afterClose.size).toBe(0)
      expect(zoomOfTab(afterClose, null)).toEqual(FIT_WIDTH)
   })

   it('never holds a percent outside the range', () => {
      const zoom: CanvasZoom = percentZoom(1000)
      expect(zoom).toEqual({ kind: 'percent', percent: 300 })
   })
})
