import { describe, it, expect } from 'vitest'

import { pageImagePath, pagePixelsPerPt, PIXELS_PER_PT_STEP } from './pageImage'
import type { TypstPageDescriptor } from './compilePreview'

const A4: TypstPageDescriptor = { hash: '0123456789abcdef0123456789abcdef', widthPt: 595.28, heightPt: 841.89 }

describe('pagePixelsPerPt', () => {
   it('matches one image pixel to one screen pixel, rounded up to the next step', () => {
      // 760 CSS px at 1.5x is 1140 screen px over 595.28 pt: 1.915 px per pt.
      expect(pagePixelsPerPt(A4, 760, 1.5)).toBe(2)
      expect(pagePixelsPerPt(A4, 760, 1)).toBe(1.5)
   })

   it('keeps a density that sits on a step', () => {
      expect(pagePixelsPerPt({ ...A4, widthPt: 500 }, 1000, 1)).toBe(2)
   })

   it('reuses the density across a small resize', () => {
      expect(pagePixelsPerPt(A4, 700, 1.5)).toBe(pagePixelsPerPt(A4, 720, 1.5))
   })

   it('always lands on a step', () => {
      for (const width of [120, 333, 599, 760]) {
         const density = pagePixelsPerPt(A4, width, 1.25) ?? 0
         expect(Number.isInteger(density / PIXELS_PER_PT_STEP)).toBe(true)
      }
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
