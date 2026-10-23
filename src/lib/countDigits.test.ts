import { describe, expect, it } from 'vitest'

import { CAP_HEIGHT_EM, countDigitsLayout } from './countDigits'

// A count is centred on its visual weight: a digit that carries its weight on the right (a "4", a "1") starts a little
// left, so its centre of mass lands on the middle of the box.

describe('countDigitsLayout', () => {
   it('is as wide as the digits advance', () => {
      expect(countDigitsLayout('4', 10).width).toBeCloseTo(6.66, 5)
      expect(countDigitsLayout('12', 10).width).toBeCloseTo(4.229 + 6.23, 5)
   })

   it('moves a right-heavy digit left by its centre of mass offset', () => {
      expect(countDigitsLayout('4', 10).startX).toBeCloseTo(-0.283, 5)
      expect(countDigitsLayout('1', 10).startX).toBeCloseTo(-0.451, 5)
   })

   it('leaves a balanced digit where it is', () => {
      expect(Math.abs(countDigitsLayout('0', 10).startX)).toBeLessThan(0.01)
      expect(Math.abs(countDigitsLayout('8', 10).startX)).toBeLessThan(0.01)
   })

   it('centres several digits on their combined weight', () => {
      const layout = countDigitsLayout('14', 10)
      // Masses at 0.2115 + 0.0451 and 0.4229 + 0.333 + 0.0283 (in em), around a 1.0889 em wide box.
      const massCentre = ((0.21145 + 0.0451) + (0.4229 + 0.333 + 0.0283)) / 2
      expect(layout.startX).toBeCloseTo((1.0889 / 2 - massCentre) * 10, 4)
   })

   it('pins the cap height share', () => {
      expect(CAP_HEIGHT_EM).toBe(0.728)
   })
})
