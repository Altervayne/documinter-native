import { describe, expect, it } from 'vitest'

import { giveWayFacts, LAST_GIVE_WAY_LEVEL, MIN_DRAG_SPACE_PX, nextGiveWayLevel } from './bandGiveWay'

// The staged give-way of the band's first row. The rule is fed the width the row needs at each level it has been
// drawn at (`widths`) and the width it has; it answers the level to draw next.

describe('the levels', () => {
   it('are four, the last tightening the counts and the gaps', () => {
      expect(LAST_GIVE_WAY_LEVEL).toBe(3)
      expect(giveWayFacts(0)).toEqual({ saveFolded: false, verbsFolded: false, countsTight: false })
      expect(giveWayFacts(1)).toEqual({ saveFolded: true,  verbsFolded: false, countsTight: false })
      expect(giveWayFacts(2)).toEqual({ saveFolded: true,  verbsFolded: true,  countsTight: false })
      expect(giveWayFacts(3)).toEqual({ saveFolded: true,  verbsFolded: true,  countsTight: true })
   })

   it('keep at least 48 px of drag space', () => {
      expect(MIN_DRAG_SPACE_PX).toBe(48)
   })
})

describe('stepping down', () => {
   it('stays put while the row fits', () => {
      expect(nextGiveWayLevel(0, 900, [820])).toBe(0)
      expect(nextGiveWayLevel(0, 820, [820])).toBe(0)
   })

   it('goes one level down when the row needs more than it has', () => {
      expect(nextGiveWayLevel(0, 800, [820])).toBe(1)
      expect(nextGiveWayLevel(1, 700, [820, 760])).toBe(2)
      expect(nextGiveWayLevel(2, 600, [820, 760, 680])).toBe(3)
   })

   it('stops at the last level however narrow the window', () => {
      expect(nextGiveWayLevel(3, 100, [820, 760, 680, 620])).toBe(3)
   })

   it('steps down one level at a time, so each level is measured', () => {
      // Drawn at level 0 (needing 820) in a 500 px bar: the next draw is level 1, not level 3.
      expect(nextGiveWayLevel(0, 500, [820])).toBe(1)
   })
})

describe('stepping back up', () => {
   it('waits until the level above is known to fit', () => {
      const widths = [820, 760, 680, 620]
      expect(nextGiveWayLevel(3, 679, widths)).toBe(3)
      expect(nextGiveWayLevel(3, 680, widths)).toBe(2)
      expect(nextGiveWayLevel(2, 759, widths)).toBe(2)
      expect(nextGiveWayLevel(2, 760, widths)).toBe(1)
      expect(nextGiveWayLevel(1, 819, widths)).toBe(1)
      expect(nextGiveWayLevel(1, 820, widths)).toBe(0)
   })

   it('never steps up to a level it has not measured', () => {
      expect(nextGiveWayLevel(2, 5000, [undefined, undefined, 680])).toBe(2)
   })

   it('does not oscillate at a threshold', () => {
      // 790 px: level 0 needs 820, so the row drops to level 1 (760) and stays: level 0 still does not fit.
      const widths: (number | undefined)[] = [820, undefined]
      let level = nextGiveWayLevel(0, 790, widths)
      expect(level).toBe(1)
      widths[1] = 760
      for (let pass = 0; pass < 5; pass += 1) level = nextGiveWayLevel(level, 790, widths)
      expect(level).toBe(1)
   })
})
