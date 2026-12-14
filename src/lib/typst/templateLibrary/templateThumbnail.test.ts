import { describe, expect, it } from 'vitest'

import { capturePageThumbnail, pngDataUrl, thumbnailPixelsPerPt, THUMBNAIL_LONG_SIDE_PX } from './templateThumbnail'

// The density page one is rendered at for a template's thumbnail, and its bytes as a data URL.

const MM = 72 / 25.4

describe('thumbnailPixelsPerPt', () => {
   it('draws the long side near the thumbnail size, on the native side\'s steps', () => {
      const a4 = thumbnailPixelsPerPt({ widthPt: 210 * MM, heightPt: 297 * MM })
      expect(a4).toBe(0.5)
      const card = thumbnailPixelsPerPt({ widthPt: 85 * MM, heightPt: 55 * MM })
      expect(card).toBe(2)
      expect(Math.abs(85 * MM * (card ?? 0) - THUMBNAIL_LONG_SIDE_PX)).toBeLessThan(40)
   })

   it('draws a page near 480 px on its long side, standing or lying', () => {
      expect(THUMBNAIL_LONG_SIDE_PX).toBe(480)
      for (const [width, height] of [[210, 297], [297, 210], [85, 55], [55, 85]]) {
         const density = thumbnailPixelsPerPt({ widthPt: width * MM, heightPt: height * MM }) ?? 0
         expect(Math.abs(Math.max(width, height) * MM * density - 480)).toBeLessThan(80)
      }
   })

   it('turns a page lying wide the same as one standing', () => {
      expect(thumbnailPixelsPerPt({ widthPt: 297 * MM, heightPt: 210 * MM })).toBe(thumbnailPixelsPerPt({ widthPt: 210 * MM, heightPt: 297 * MM }))
   })

   it('gives no density for a page with no size or one too large even at the lowest density', () => {
      expect(thumbnailPixelsPerPt({ widthPt: 0, heightPt: 0 })).toBeNull()
      expect(thumbnailPixelsPerPt({ widthPt: 5000 * MM, heightPt: 5000 * MM })).toBeNull()
   })
})

describe('pngDataUrl', () => {
   it('writes the bytes as base64 under the PNG type', () => {
      expect(pngDataUrl(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('data:image/png;base64,iVBORw==')
   })
})

describe('capturePageThumbnail', () => {
   it('is null off the desktop, with no compiler to render the page', async () => {
      expect(await capturePageThumbnail({ hash: '0'.repeat(32), widthPt: 595, heightPt: 842 })).toBeNull()
   })
})
