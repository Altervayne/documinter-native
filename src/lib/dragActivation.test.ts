import { describe, it, expect } from 'vitest'

import { DRAG_ACTIVATION_DISTANCE_PX, isPastDragActivation } from './dragActivation'

describe('the drag activation distance', () => {
   it('keeps a press a click until the pointer has travelled the distance along either axis', () => {
      expect(isPastDragActivation(100, 100, 100, 100)).toBe(false)
      expect(isPastDragActivation(100, 100, 104, 96)).toBe(false)
      expect(isPastDragActivation(100, 100, 100 + DRAG_ACTIVATION_DISTANCE_PX, 100)).toBe(true)
      expect(isPastDragActivation(100, 100, 100, 100 - DRAG_ACTIVATION_DISTANCE_PX)).toBe(true)
   })
})
