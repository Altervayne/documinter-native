import { describe, expect, it } from 'vitest'

import { documentAccent, styleColorHex } from './accent'
import { DEFAULT_DOC_ACCENT } from '../../documentTemplate'

describe('the accent outside the emitter', () => {
   it('is the document\'s own, else the default', () => {
      expect(documentAccent({ base: 'plain', accent: '#b3261e' })).toBe('#b3261e')
      expect(documentAccent({ base: 'plain' })).toBe(DEFAULT_DOC_ACCENT)
   })

   it('stands in for the word a style color can hold, and any other color is kept', () => {
      expect(styleColorHex({ base: 'plain', accent: '#b3261e' }, 'accent')).toBe('#b3261e')
      expect(styleColorHex({ base: 'plain' }, 'accent')).toBe(DEFAULT_DOC_ACCENT)
      expect(styleColorHex({ base: 'plain' }, '#111827')).toBe('#111827')
   })
})
