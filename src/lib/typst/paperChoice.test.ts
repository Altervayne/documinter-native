import { describe, expect, it } from 'vitest'

import { cardOrientation, pickPaper, turnPage } from './paperChoice'
import type { PageShape } from './paperCatalog'

const A4_PORTRAIT: PageShape = { paper: 'a4', landscape: false }
const A4_LANDSCAPE: PageShape = { paper: 'a4', landscape: true }

describe('the orientation rule', () => {
   it('gives a paper of another usual shape its own, both ways', () => {
      const slide = pickPaper(A4_PORTRAIT, 'presentation-16-9')
      expect(slide).toEqual({ paper: 'presentation-16-9', landscape: true })
      expect(pickPaper(slide, 'a4')).toEqual(A4_PORTRAIT)
      expect(pickPaper(A4_LANDSCAPE, 'dl')).toEqual({ paper: 'dl', landscape: true })
      expect(pickPaper({ paper: 'eu-business-card', landscape: false }, 'a5')).toEqual({ paper: 'a5', landscape: false })
   })

   it('keeps the page shape for a paper of the same usual shape', () => {
      expect(pickPaper(A4_LANDSCAPE, 'a5')).toEqual({ paper: 'a5', landscape: true })
      expect(pickPaper(A4_PORTRAIT, 'us-letter')).toEqual({ paper: 'us-letter', landscape: false })
      // An upright slide stays upright on another slide, and on C5, a paper whose usual shape is also on its side.
      const uprightSlide: PageShape = { paper: 'presentation-16-9', landscape: false }
      expect(pickPaper(uprightSlide, 'presentation-4-3')).toEqual({ paper: 'presentation-4-3', landscape: false })
      expect(pickPaper(uprightSlide, 'iso-c5')).toEqual({ paper: 'iso-c5', landscape: false })
      expect(pickPaper(A4_LANDSCAPE, 'a4')).toEqual(A4_LANDSCAPE)
   })

   it('starts Custom from the page as it prints, and counts it as the shape of its sides', () => {
      expect(pickPaper(A4_LANDSCAPE, 'custom')).toEqual({ paper: { width: 297, height: 210 }, landscape: false })
      expect(pickPaper({ paper: 'iso-c5', landscape: false }, 'custom')).toEqual({ paper: { width: 162, height: 229 }, landscape: false })
      const book: PageShape = { paper: { width: 170, height: 240 }, landscape: false }
      expect(pickPaper(book, 'custom')).toBe(book)
      expect(pickPaper(book, 'a5')).toEqual({ paper: 'a5', landscape: false })
      expect(pickPaper(book, 'presentation-16-9')).toEqual({ paper: 'presentation-16-9', landscape: true })
      const wide: PageShape = { paper: { width: 240, height: 170 }, landscape: false }
      expect(pickPaper(wide, 'a4')).toEqual(A4_PORTRAIT)
      expect(pickPaper(wide, 'presentation-4-3')).toEqual({ paper: 'presentation-4-3', landscape: true })
   })

   it('draws each card in the shape a click on it gives', () => {
      expect(cardOrientation(A4_LANDSCAPE, 'a3')).toBe('landscape')
      expect(cardOrientation(A4_LANDSCAPE, 'presentation-16-9')).toBe('landscape')
      expect(cardOrientation(A4_PORTRAIT, 'eu-business-card')).toBe('landscape')
      expect(cardOrientation({ paper: 'presentation-16-9', landscape: false }, 'eu-business-card')).toBe('portrait')
      expect(cardOrientation({ paper: 'presentation-16-9', landscape: false }, 'a4')).toBe('portrait')
   })

   it('turns a catalog paper by its flag and swaps a custom paper\'s sides', () => {
      expect(turnPage({ paper: 'presentation-16-9', landscape: true }, 'portrait')).toEqual({ paper: 'presentation-16-9', landscape: false })
      expect(turnPage({ paper: { width: 170, height: 240 }, landscape: false }, 'landscape')).toEqual({ paper: { width: 240, height: 170 }, landscape: false })
      const book: PageShape = { paper: { width: 170, height: 240 }, landscape: false }
      expect(turnPage(book, 'portrait')).toBe(book)
      const square: PageShape = { paper: { width: 200, height: 200 }, landscape: false }
      expect(turnPage(square, 'landscape')).toBe(square)
   })
})
