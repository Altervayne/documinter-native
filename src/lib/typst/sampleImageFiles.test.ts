import { describe, it, expect } from 'vitest'

import { svgTextOf } from '../imageData'
import { imageFilesBinding } from './sampleImageEmit'
import { sampleImageBytes, sampleImageExtension } from './sampleImageFiles'
import { FALLBACK_PNG, IMAGE_KEYS, LOGO_SVG } from './pressGate/imagesDocument'

import type { PressLayer } from './model/types'

const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5" viewBox="0 0 10 5"><rect width="10" height="5" fill="#1a5fb4"/></svg>'

describe('the files of the sample images', () => {
   it('take their extension from their type, null for one Typst does not read', () => {
      expect(sampleImageExtension(FALLBACK_PNG)).toBe('png')
      expect(sampleImageExtension('data:image/jpeg;base64,/9j/')).toBe('jpg')
      expect(sampleImageExtension(LOGO_SVG)).toBe('svg')
      expect(sampleImageExtension('data:image/bmp;base64,Qk0=')).toBeNull()
      expect(sampleImageExtension('https://example.com/logo.png')).toBeNull()
   })

   it('read an SVG\'s text, base64 or percent-encoded', () => {
      expect(svgTextOf(LOGO_SVG)).toBe(SVG_TEXT)
      expect(svgTextOf(`data:image/svg+xml,${encodeURIComponent(SVG_TEXT)}`)).toBe(SVG_TEXT)
      expect(svgTextOf(FALLBACK_PNG)).toBeNull()
      expect(svgTextOf('data:image/svg+xml,%E0%A4%A')).toBeNull()
   })

   it('write a raster\'s decoded bytes and an SVG\'s text', () => {
      expect(Array.from(sampleImageBytes(FALLBACK_PNG)?.slice(0, 4) ?? [])).toEqual([0x89, 0x50, 0x4e, 0x47])
      expect(new TextDecoder().decode(sampleImageBytes(LOGO_SVG) ?? new Uint8Array())).toBe(SVG_TEXT)
      expect(sampleImageBytes('data:image/png;base64,not base64!')).toBeNull()
   })
})

describe('the image-files dictionary', () => {
   const press: PressLayer = {
      fields:       [{ key: 'logo', type: 'image' }],
      samples:      [{ id: 'a', name: 'A', json: '{"logo": "samples/b.png"}' }],
      activeSample: 'a',
      images:       [{ path: 'samples/a.svg', asset: IMAGE_KEYS.logoSvg }, { path: 'samples/b.png', asset: IMAGE_KEYS.fallback }, { path: 'samples/c.png', asset: IMAGE_KEYS.poster }],
   }
   const assets = { [IMAGE_KEYS.logoSvg]: { src: LOGO_SVG }, [IMAGE_KEYS.fallback]: { src: FALLBACK_PNG } }

   it('holds every sample image in the preview: a raster by the compiler\'s file, else wrapped, an SVG by its text', () => {
      const held = imageFilesBinding(press, assets, 'preview', dataUrl => (dataUrl === FALLBACK_PNG ? '/assets/f.png' : null))
      expect(held).toContain('  "samples/a.svg": bytes("<svg xmlns=')
      expect(held).toContain('  "samples/b.png": "/assets/f.png",')
      // An image whose bytes the document does not hold is left out: its path prints the fallback.
      expect(held).not.toContain('samples/c.png')
      const unregistered = imageFilesBinding(press, assets, 'preview', () => null)
      expect(unregistered).toContain('  "samples/b.png": bytes("<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 3 3\\"><image href=\\"data:image/png;base64,')
   })

   it('holds the active sample\'s images in a Single .typ, only without --input data=, and none in any other export', () => {
      expect(imageFilesBinding(press, assets, 'embedded')).toMatch(/^\/\/ The images of the sample written here[\s\S]*#let image-files = if "data" in sys.inputs \{ \(:\) \} else \{ \(\n {2}"samples\/b\.png": bytes\("<svg [^\n]*\),\n\) \}$/)
      expect(imageFilesBinding(press, assets, 'folder')).toBe('// No image is held here: every path the data names is read from the folder this file sits in.\n#let image-files = (:)')
      expect(imageFilesBinding({ ...press, activeSample: undefined }, assets, 'embedded')).toMatch(/^\/\/ The sample written here names no image this file holds[\s\S]*\n#let image-files = \(:\)$/)
   })
})
