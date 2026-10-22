import { describe, expect, it } from 'vitest'

import { imageMarkupFrame, imageMarkupFrameCss } from './imageMarkupBlock'
import type { Block } from '../types'

const MARKUP = { width: 800, height: 600, elements: [] }

function image(extra: Partial<Block> = {}): Block {
   return { id: 'image', type: 'image', src: 'data:image/png;base64,PIX', imageMarkup: MARKUP, ...extra }
}

describe('imageMarkupFrame', () => {
   it('is null while the image has no display height, so it fills the column', () => {
      expect(imageMarkupFrame(image())).toBeNull()
      expect(imageMarkupFrameCss(image())).toBe('')
   })

   it('makes the image as wide as its display height gives at its own aspect, never wider than the column', () => {
      expect(imageMarkupFrame(image({ imageHeight: 150 }))).toEqual({ width: '200px', maxWidth: '100%', marginLeft: 'auto', marginRight: 'auto' })
      expect(imageMarkupFrame(image({ imageHeight: 300 }))?.width).toBe('400px')
   })

   it('places it by its alignment, centred by default', () => {
      expect(imageMarkupFrame(image({ imageHeight: 150, align: 'left' }))).toMatchObject({ marginLeft: '0', marginRight: 'auto' })
      expect(imageMarkupFrame(image({ imageHeight: 150, align: 'right' }))).toMatchObject({ marginLeft: 'auto', marginRight: '0' })
      expect(imageMarkupFrame(image({ imageHeight: 150, align: 'center' }))).toMatchObject({ marginLeft: 'auto', marginRight: 'auto' })
   })

   it('has no frame without known dimensions or without markup', () => {
      expect(imageMarkupFrame(image({ imageHeight: 150, imageMarkup: { width: 0, height: 0, elements: [] } }))).toBeNull()
      expect(imageMarkupFrame({ id: 'plain', type: 'image', src: 'x', imageHeight: 150 })).toBeNull()
   })

   it('writes the declarations the HTML export carries', () => {
      expect(imageMarkupFrameCss(image({ imageHeight: 150 }))).toBe('width:200px;max-width:100%;margin-left:auto;margin-right:auto;')
   })

   it('survives adding, editing and removing markup, which patch only the overlay', () => {
      const plain: Block = { id: 'image', type: 'image', src: 'data:image/png;base64,PIX', imageHeight: 240, align: 'left' }
      const added   = { ...plain, imageMarkup: { width: 800, height: 600, elements: [] } }
      const edited  = { ...added, src: added.src, imageMarkup: { width: 800, height: 600, elements: [{ id: 'a', kind: 'rect' as const, x: 0, y: 0, w: 0.5, h: 0.5 }] } }
      const removed = { ...edited, imageMarkup: undefined }
      expect(imageMarkupFrame(added)?.width).toBe('320px')
      expect(imageMarkupFrame(edited)?.width).toBe('320px')
      expect(removed.imageHeight).toBe(240)
      expect(removed.align).toBe('left')
   })
})
