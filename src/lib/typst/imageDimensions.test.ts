import { describe, it, expect } from 'vitest'
import { imageDataUrlDimensions } from './imageDimensions'

// A real 1x1 opaque PNG, so the PNG IHDR path reads a known width and height.
const PNG_1X1 =
   'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

// A minimal 1x1 GIF, so the GIF logical-screen-descriptor path reads its little-endian dimensions.
const GIF_1X1 =
   'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs='

describe('imageDataUrlDimensions', () => {
   it('reads a 1x1 PNG from the IHDR header', () => {
      expect(imageDataUrlDimensions(PNG_1X1)).toEqual({ width: 1, height: 1 })
   })

   it('reads a 1x1 GIF from the logical screen descriptor', () => {
      expect(imageDataUrlDimensions(GIF_1X1)).toEqual({ width: 1, height: 1 })
   })

   it('returns null for a non-data URL', () => {
      expect(imageDataUrlDimensions('https://example.com/a.png')).toBeNull()
   })

   it('returns null for a non-base64 data URL', () => {
      expect(imageDataUrlDimensions('data:image/svg+xml,<svg></svg>')).toBeNull()
   })

   it('returns null for an undecodable payload', () => {
      expect(imageDataUrlDimensions('data:image/png;base64,@@not-base64@@')).toBeNull()
   })
})
