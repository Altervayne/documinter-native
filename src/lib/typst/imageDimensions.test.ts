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

   it('returns null for a non-base64 raster data URL', () => {
      expect(imageDataUrlDimensions('data:image/png,not-base64')).toBeNull()
   })

   it('returns null for an undecodable payload', () => {
      expect(imageDataUrlDimensions('data:image/png;base64,@@not-base64@@')).toBeNull()
   })
})

describe('imageDataUrlDimensions on an SVG', () => {
   const svg = (attributes: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><rect stroke-width="3"/></svg>`)}`

   it('reads the width and height of the root element, in pixels', () => {
      expect(imageDataUrlDimensions(svg('width="120" height="60"'))).toEqual({ width: 120, height: 60 })
      expect(imageDataUrlDimensions(svg('width="96px" height="1in"'))).toEqual({ width: 96, height: 96 })
      expect(imageDataUrlDimensions(svg('width="72pt" height="25.4mm"'))).toEqual({ width: 96, height: 96 })
   })

   it('takes a missing side, or a percentage, from the viewBox', () => {
      expect(imageDataUrlDimensions(svg('viewBox="0 0 160 90"'))).toEqual({ width: 160, height: 90 })
      expect(imageDataUrlDimensions(svg('viewBox="-10,-10,40,20" width="80"'))).toEqual({ width: 80, height: 20 })
      expect(imageDataUrlDimensions(svg('viewBox="0 0 40 20" width="50%" height="100%"'))).toEqual({ width: 20, height: 20 })
   })

   it('reads a base64 SVG and one opening with an XML declaration', () => {
      const text = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 10"/>'
      expect(imageDataUrlDimensions(`data:image/svg+xml;base64,${btoa(text)}`)).toEqual({ width: 30, height: 10 })
   })

   it('returns null for an SVG with no size, a relative unit, or a text that is not SVG', () => {
      expect(imageDataUrlDimensions('data:image/svg+xml,<svg></svg>')).toBeNull()
      expect(imageDataUrlDimensions(svg('width="10em" height="5em"'))).toBeNull()
      expect(imageDataUrlDimensions(svg('width="50%" height="20"'))).toBeNull()
      expect(imageDataUrlDimensions(`data:image/svg+xml;base64,${btoa('not a drawing')}`)).toBeNull()
   })
})
