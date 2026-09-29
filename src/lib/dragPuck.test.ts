import { describe, it, expect } from 'vitest'

import { isPuckFlipped } from './dragPuck'

describe('the drag puck pill placement', () => {
   it('keeps the pill right of the pointer while it clears the window edge by 8 px', () => {
      // Beside starts 13 px right of the pointer: 1000 + 13 + 171 = 1184, just clear of 1200 - 8.
      expect(isPuckFlipped(1000, 171, 1200, 'beside')).toBe(false)
      expect(isPuckFlipped(1000, 180, 1200, 'beside')).toBe(true)
   })

   it('measures the above place from its own offset, 11 px right of the pointer', () => {
      expect(isPuckFlipped(1000, 181, 1200, 'above')).toBe(false)
      expect(isPuckFlipped(1000, 182, 1200, 'above')).toBe(true)
      expect(isPuckFlipped(1000, 181, 1200, 'beside')).toBe(true)
   })

   it('never flips far from the edge, whatever the pill', () => {
      expect(isPuckFlipped(40, 280, 1200, 'beside')).toBe(false)
      expect(isPuckFlipped(40, 280, 1200, 'above')).toBe(false)
   })
})
