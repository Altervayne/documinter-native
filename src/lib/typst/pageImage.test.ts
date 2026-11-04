import { describe, it, expect } from 'vitest'

import { liftPixelsPerPt, MIN_PIXELS_PER_PT, pageImagePath, pagePixelsPerPt, requestedPixelsPerPt } from './pageImage'
import { pageDisplayWidthPx, percentZoom } from './canvasZoom'
import type { TypstPageDescriptor } from './compilePreview'

const A4: TypstPageDescriptor = { hash: '0123456789abcdef0123456789abcdef', widthPt: 595.28, heightPt: 841.89 }
const A3: TypstPageDescriptor = { ...A4, widthPt: 841.89, heightPt: 1190.55 }
const LETTER: TypstPageDescriptor = { ...A4, widthPt: 612, heightPt: 792 }

/** The density a page asks at a zoom on a display of the given pixel ratio. */
function densityAt(page: TypstPageDescriptor, percent: number, devicePixelRatio: number): number | null {
   return pagePixelsPerPt(page, pageDisplayWidthPx(percentZoom(percent), page, { width: 0, height: 0 }), devicePixelRatio)
}

describe('pagePixelsPerPt', () => {
   it('matches one image pixel to one screen pixel, rounded up to a thousandth', () => {
      // 760 CSS px at 1.5x is 1140 screen px over 595.28 pt: 1.9150 px per pt.
      expect(pagePixelsPerPt(A4, 760, 1.5)).toBe(1.916)
      expect(pagePixelsPerPt(A4, 760, 1)).toBe(1.277)
      expect(pagePixelsPerPt(LETTER, 760, 1)).toBe(1.242)
   })

   it('keeps a density that sits on a step', () => {
      expect(pagePixelsPerPt({ ...A4, widthPt: 500 }, 1000, 1)).toBe(2)
   })

   it('gives the image at least as many pixels as the screen shows', () => {
      for (const width of [120, 333, 599, 760, 1311.7]) {
         for (const devicePixelRatio of [1, 1.25, 1.5, 2]) {
            const density = pagePixelsPerPt(A4, width, devicePixelRatio) ?? 0
            expect(A4.widthPt * density).toBeGreaterThanOrEqual(width * devicePixelRatio - 1e-6)
            expect(Math.round(density * 1000)).toBeCloseTo(density * 1000, 6)
         }
      }
   })

   it('follows the device pixel ratio and the zoom', () => {
      expect(densityAt(A4, 100, 1)).toBe(1.334)
      expect(densityAt(A4, 100, 2)).toBe(2.667)
      expect(densityAt(A4, 200, 1)).toBe(2.667)
      expect(densityAt(A4, 50, 1)).toBe(0.667)
   })

   it('keeps a floor for a page shown small', () => {
      expect(densityAt(A4, 25, 1)).toBe(MIN_PIXELS_PER_PT)
      expect(pagePixelsPerPt(A4, 120, 1)).toBe(MIN_PIXELS_PER_PT)
      const poster: TypstPageDescriptor = { ...A4, widthPt: 10000, heightPt: 10000 }
      const density = pagePixelsPerPt(poster, 200, 1) ?? 0
      expect((10000 * density) ** 2).toBeLessThanOrEqual(32_000_000)
   })

   it('caps the density of a small page shown large', () => {
      const tiny: TypstPageDescriptor = { ...A4, widthPt: 20, heightPt: 20 }
      expect(pagePixelsPerPt(tiny, 760, 3)).toBe(16)
      const huge: TypstPageDescriptor = { ...A4, widthPt: 5000, heightPt: 5000 }
      const density = pagePixelsPerPt(huge, 5000, 4) ?? 0
      expect((5000 * density) ** 2).toBeLessThanOrEqual(32_000_000)
   })

   it('waits for a width', () => {
      expect(pagePixelsPerPt(A4, 0, 2)).toBeNull()
   })
})

describe('pageImagePath', () => {
   it('names the hash and the density in thousandths', () => {
      expect(pageImagePath(A4.hash, 2)).toBe('0123456789abcdef0123456789abcdef/2000.png')
      expect(pageImagePath(A4.hash, 1.25)).toBe('0123456789abcdef0123456789abcdef/1250.png')
   })
})

describe('the density at 300%, under the 32 megapixel cap', () => {
   it('gives A4 its full density at 1x and nearly all of it at 2x', () => {
      expect(densityAt(A4, 300, 1)).toBe(4)
      expect(densityAt(A4, 300, 2)).toBe(7.99)
      expect((A4.widthPt * 7.99) * (A4.heightPt * 7.99)).toBeLessThanOrEqual(32_000_000)
   })

   it('gives A3 its full density at 1x and a capped one at 2x, slightly soft', () => {
      expect(densityAt(A3, 300, 1)).toBe(4)
      expect(densityAt(A3, 300, 2)).toBe(5.65)
   })

   it('gives US Letter its full density at 2x', () => {
      expect(densityAt(LETTER, 300, 2)).toBe(8)
   })
})

describe('requestedPixelsPerPt', () => {
   it('keeps the shown density on a zoom out while it is at most twice the need', () => {
      expect(requestedPixelsPerPt(6.75, 7.75, null)).toBe(7.75)
      expect(requestedPixelsPerPt(4, 8, null)).toBe(8)
   })

   it('asks the lower density past twice the need, and the higher one on a zoom in', () => {
      expect(requestedPixelsPerPt(2.75, 7.75, null)).toBe(2.75)
      expect(requestedPixelsPerPt(4, 2, null)).toBe(4)
   })

   it('asks a page far from view at most the standby density, until it comes near', () => {
      expect(requestedPixelsPerPt(7.75, null, 2.75)).toBe(2.75)
      expect(requestedPixelsPerPt(7.75, 2.75, 2.75)).toBe(2.75)
      expect(requestedPixelsPerPt(7.75, 2.75, null)).toBe(7.75)
   })
})

describe('liftPixelsPerPt', () => {
   it('lifts at the page density, at most 4 px per pt', () => {
      expect(liftPixelsPerPt(2.25)).toBe(2.25)
      expect(liftPixelsPerPt(7.75)).toBe(4)
   })
})
