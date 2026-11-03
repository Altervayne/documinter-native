import { describe, expect, it } from 'vitest'
import { isVectorImage } from './imageFrameWords'
import { flowDocument, imageLeaf, leaf } from './emitTestDocuments'
import type { PlacedNode } from './model/types'

const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"><rect width="4" height="2" fill="#1b365d"/></svg>'
const SVG_BASE64 = `data:image/svg+xml;base64,${btoa(SVG_TEXT)}`
const SVG_ESCAPED = `data:image/svg+xml,${encodeURIComponent(SVG_TEXT)}`
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
const MISLABELED_SVG = `data:image/svg+xml;base64,${btoa('not a drawing')}`

function frameOf(id: string, body: PlacedNode['body']): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body }
}

describe('isVectorImage', () => {
   it('is true for an image whose file is an SVG data URL, base64 or percent-encoded', () => {
      const document = flowDocument([imageLeaf('base64', SVG_BASE64), imageLeaf('escaped', SVG_ESCAPED)])
      expect(isVectorImage(document, document.flow[0])).toBe(true)
      expect(isVectorImage(document, document.flow[1])).toBe(true)
   })

   it('is true for a placed item holding such an image alone', () => {
      const document = flowDocument([frameOf('frame', [imageLeaf('picture', SVG_BASE64)])])
      expect(isVectorImage(document, document.flow[0])).toBe(true)
   })

   it('is false for a PNG', () => {
      const document = flowDocument([imageLeaf('picture', PNG_1X1), frameOf('frame', [imageLeaf('framed', PNG_1X1)])])
      expect(isVectorImage(document, document.flow[0])).toBe(false)
      expect(isVectorImage(document, document.flow[1])).toBe(false)
   })

   it('is false for a payload labeled SVG whose text is not a drawing', () => {
      const document = flowDocument([imageLeaf('picture', MISLABELED_SVG)])
      expect(isVectorImage(document, document.flow[0])).toBe(false)
   })

   it('is false for an image with no file, a placed item holding more than the image, and a text block', () => {
      const document = flowDocument([
         leaf('empty', 'image'),
         frameOf('crowded', [imageLeaf('picture', SVG_BASE64), leaf('caption', 'p')]),
         leaf('text', 'p'),
      ])
      for (const node of document.flow) expect(isVectorImage(document, node)).toBe(false)
   })
})
