import { describe, expect, it } from 'vitest'

import { PNG_DATA_URL, SVG_DATA_URL } from './fixtures'
import { verifyImages } from './verifyImages'
import type { Block } from '../../types'

// The image check: only a source the export accepts, whose bytes are the image its type says, is pasted.

const PNG_BASE64 = PNG_DATA_URL.slice(PNG_DATA_URL.indexOf(',') + 1)

function image(src: string | undefined, id = 'image'): Block {
   return { id, type: 'image', ...(src === undefined ? {} : { src }), alt: '' }
}

function kept(...blocks: Block[]): { ids: string[]; skipped: number } {
   const verified = verifyImages({ source: { kind: 'documint' }, blocks })
   return { ids: verified.blocks.map(block => block.id), skipped: verified.skippedImages }
}

describe('verifyImages', () => {
   it('keeps a raster and an SVG drawing whose bytes match their type', () => {
      expect(kept(image(PNG_DATA_URL, 'png'), image(SVG_DATA_URL, 'svg'))).toEqual({ ids: ['png', 'svg'], skipped: 0 })
   })

   it('keeps an image block with no picture yet', () => {
      expect(kept(image(undefined, 'none'), image('', 'empty'))).toEqual({ ids: ['none', 'empty'], skipped: 0 })
   })

   it.each([
      ['a remote URL', 'https://example.com/picture.png'],
      ['a javascript URL', 'javascript:alert(1)'],
      ['a quote-breaking source', `${PNG_DATA_URL}"><script>alert(1)</script>`],
      ['a mislabeled PNG', `data:image/jpeg;base64,${PNG_BASE64}`],
      ['a type the export refuses', `data:image/jpg;base64,${btoa('\xff\xd8\xff')}`],
      ['an HTML data URL', 'data:text/html;base64,PHNjcmlwdD4='],
      ['undecodable base64', 'data:image/png;base64,@@@@'],
      ['an SVG label on text that is not a drawing', `data:image/svg+xml;base64,${btoa('<script>alert(1)</script>')}`],
   ])('skips %s and counts it', (_case, src) => {
      expect(kept(image(src), { id: 'p', type: 'p', richText: [] })).toEqual({ ids: ['p'], skipped: 1 })
   })

   it('skips an unreadable image inside a container and keeps the container', () => {
      const container: Block = {
         id: 'container', type: 'container',
         left: [image('https://example.com/a.png', 'bad-left'), { id: 'text', type: 'p', richText: [] }],
         right: [image(PNG_DATA_URL, 'good-right'), image('javascript:x', 'bad-right')],
      }
      const verified = verifyImages({ source: { kind: 'documint' }, blocks: [container] })
      expect(verified.skippedImages).toBe(2)
      expect(verified.blocks[0].left?.map(block => block.id)).toEqual(['text'])
      expect(verified.blocks[0].right?.map(block => block.id)).toEqual(['good-right'])
   })
})
