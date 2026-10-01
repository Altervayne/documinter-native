import { describe, it, expect } from 'vitest'

import { fromPageText, growthHint } from './placedFrameWords'
import { translations } from '../i18n'
import type { PlacedNode } from './model/types'

const EN = translations.en
const FR = translations.fr

const mm = (value: number) => ({ unit: 'mm', value }) as const

function frame(extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id: 'number', dx: mm(-18), dy: mm(-12), body: [{ kind: 'pageNumber', id: 'n', style: 'page' }], ...extra }
}

describe('growthHint', () => {
   it('grows a frame fitting its content away from the corner its offsets pin', () => {
      expect(growthHint(frame(), [1, 1], EN)).toBe('Grows to the left and upward. Its bottom-right corner stays put.')
      expect(growthHint(frame(), [0, 0], EN)).toBe('Grows to the right and downward. Its top-left corner stays put.')
      expect(growthHint(frame(), [0.5, 1], EN)).toBe('Grows both ways and upward. Its bottom center stays put.')
      expect(growthHint(frame(), [0.5, 0.5], EN)).toBe('Grows both ways and up and down. Its center stays put.')
   })

   it('names the one side that fits its content, and says nothing for a frame of a set size', () => {
      expect(growthHint(frame({ width: mm(30) }), [1, 1], EN)).toBe('Grows upward. Its bottom edge stays put.')
      expect(growthHint(frame({ width: mm(30) }), [0, 0], EN)).toBe('Grows downward. Its top edge stays put.')
      expect(growthHint(frame({ width: mm(30) }), [0, 0.5], EN)).toBe('Grows up and down. Its middle stays put.')
      expect(growthHint(frame({ height: mm(8) }), [1, 1], EN)).toBe('Grows to the left. Its right edge stays put.')
      expect(growthHint(frame({ height: mm(8) }), [0.5, 1], EN)).toBe('Grows both ways. Its center stays put.')
      expect(growthHint(frame({ width: mm(30), height: mm(8) }), [1, 1], EN)).toBeNull()
   })

   it('leaves an image frame\'s height to its picture', () => {
      const image = frame({ body: [{ kind: 'block', id: 'picture', type: 'image' }] })
      expect(growthHint(image, [1, 1], EN)).toBe('Grows to the left. Its right edge stays put.')
      expect(growthHint({ ...image, width: mm(30) }, [1, 1], EN)).toBeNull()
   })

   it('says it in French', () => {
      expect(growthHint(frame(), [1, 1], FR)).toBe('S\'agrandit vers la gauche et vers le haut. Son coin inférieur droit reste en place.')
      expect(growthHint(frame({ width: mm(30) }), [1, 1], FR)).toBe('S\'agrandit vers le haut. Son bord inférieur reste en place.')
      expect(growthHint(frame({ width: mm(30) }), [0, 0], FR)).toBe('S\'agrandit vers le bas. Son bord supérieur reste en place.')
   })
})

describe('fromPageText', () => {
   it('names the point of the page the offsets count from, for every alignment', () => {
      expect(fromPageText('top-left', EN)).toBe('From the top-left corner of the page')
      expect(fromPageText('bottom-right', EN)).toBe('From the bottom-right corner of the page')
      expect(fromPageText('left', EN)).toBe('From the left middle of the page')
      expect(fromPageText('bottom-right', FR)).toBe('Depuis le coin inférieur droit de la page')
      expect(fromPageText('top', FR)).toBe('Depuis le haut centre de la page')
   })
})
