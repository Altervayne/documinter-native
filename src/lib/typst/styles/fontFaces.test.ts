import { describe, it, expect } from 'vitest'

import { BODY_FONT, MONO_FONT } from '../documintStyle'
import { FONT_FACES, lineGapEm, lineSpacingMultiple, nearestWeight, type StyleFont } from './fontFaces'

const FONTS: StyleFont[] = ['serif', 'sans', 'mono']

describe('line spacing', () => {
   it('turns a multiple into the gap of each face', () => {
      const gaps = Object.fromEntries(FONTS.map(font => [font, [1, 1.15, 1.5].map(multiple => lineGapEm(font, multiple))]))
      expect(gaps).toEqual({ serif: [0.482, 0.653, 1.052], sans: [0.482, 0.664, 1.087], mono: [0.59, 0.788, 1.25] })
   })

   it('gives back the multiple it was given', () => {
      for (const font of FONTS) {
         for (const multiple of [1, 1.15, 1.5]) expect(lineSpacingMultiple(font, lineGapEm(font, multiple))).toBe(multiple)
      }
   })

   it('shows what the unset gap amounts to in each face', () => {
      expect(FONTS.map(font => lineSpacingMultiple(font))).toEqual([1.15, 1.14, 1.05])
   })
})

describe('the faces', () => {
   it('are the families the emitter writes by default', () => {
      expect([FONT_FACES.sans.family, FONT_FACES.mono.family]).toEqual([BODY_FONT, MONO_FONT])
   })

   it('offers no italic under mono', () => {
      expect(FONTS.filter(font => FONT_FACES[font].hasItalic)).toEqual(['serif', 'sans'])
   })

   it('keeps a weight the face has', () => {
      expect(nearestWeight('serif', 'semibold')).toBe('semibold')
      expect(nearestWeight('sans', 'medium')).toBe('medium')
   })

   it('takes the lighter of the two weights as close to a serif medium', () => {
      expect(nearestWeight('serif', 'medium')).toBe('regular')
   })
})
