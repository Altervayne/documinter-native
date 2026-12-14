import { describe, expect, it } from 'vitest'

import { readablePickedImage } from './imageData'

// Smallest valid payloads: the magic bytes are all the byte check reads.
const PNG  = 'data:image/png;base64,iVBORw0KGgo='
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ'
const GIF  = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
const WEBP = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4'
const SVG  = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"></svg>')}`

describe('readablePickedImage', () => {
   it('accepts a PNG, JPEG, WebP, GIF and SVG whose bytes match their type', () => {
      for (const dataUrl of [PNG, JPEG, GIF, WEBP, SVG]) expect(readablePickedImage(dataUrl)).toBe(true)
   })

   it('refuses a picture whose bytes are another format than its label', () => {
      expect(readablePickedImage(`data:image/png;base64,${btoa('not an image')}`)).toBe(false)
      expect(readablePickedImage(`data:image/svg+xml;base64,${btoa('plain text')}`)).toBe(false)
   })

   it('refuses a remote address, a script scheme and an empty value', () => {
      expect(readablePickedImage('https://example.com/picture.png')).toBe(false)
      expect(readablePickedImage('javascript:alert(1)')).toBe(false)
      expect(readablePickedImage('')).toBe(false)
   })

   it('refuses the image/jpg label, which export drops', () => {
      expect(readablePickedImage('data:image/jpg;base64,/9j/4AAQ')).toBe(false)
   })
})
