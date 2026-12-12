import { describe, expect, it } from 'vitest'

import { BAR_RESERVE_PX, barFacts, barNeededPx, lastBarLevel, nextBarLevel, presentBarItems, type BarItem } from './canvasBarGiveWay'

// The Typst canvas bar's give-way rule: which items it has, what each level folds and moves, and the stepping that
// never oscillates.

const ALL: BarItem[] = ['status', 'zoom', 'snap', 'samples']

describe('presentBarItems', () => {
   it('lists the items the bar has, the one nearest its end first', () => {
      expect(presentBarItems({ status: true, zoom: true, snap: true, samples: true })).toEqual(ALL)
   })

   it('leaves out what the bar does not draw', () => {
      expect(presentBarItems({ status: false, zoom: false, snap: true, samples: false })).toEqual(['snap'])
      expect(presentBarItems({ status: true, zoom: true, snap: true, samples: false })).toEqual(['status', 'zoom', 'snap'])
   })
})

describe('the levels', () => {
   it('folds nothing at level 0 and moves nothing', () => {
      expect(barFacts(0, ALL)).toMatchObject({ isFolded: false, hasMore: false })
      expect([...barFacts(0, ALL).moved]).toEqual([])
   })

   it('folds the labels at level 1 and still moves nothing', () => {
      expect(barFacts(1, ALL)).toMatchObject({ isFolded: true, hasMore: false })
      expect([...barFacts(1, ALL).moved]).toEqual([])
   })

   it('moves one more item per level from 2, the status first and the sample picker last', () => {
      expect([...barFacts(2, ALL).moved]).toEqual(['status'])
      expect([...barFacts(3, ALL).moved]).toEqual(['status', 'zoom'])
      expect([...barFacts(4, ALL).moved]).toEqual(['status', 'zoom', 'snap'])
      expect([...barFacts(5, ALL).moved]).toEqual(ALL)
      expect(barFacts(2, ALL).hasMore).toBe(true)
   })

   it('ends once every item has moved', () => {
      expect(lastBarLevel(ALL)).toBe(5)
      expect(lastBarLevel(['snap'])).toBe(2)
   })
})

describe('nextBarLevel', () => {
   // The width the bar needed at each level, as the measuring hook records it.
   const widths = [724, 574, 514, 454, 394, 324]

   it('stays while the level fits', () => {
      expect(nextBarLevel(0, 724, widths, 5)).toBe(0)
      expect(nextBarLevel(2, 573, widths, 5)).toBe(2)
   })

   it('steps down one level at a time when the level does not fit', () => {
      expect(nextBarLevel(0, 723, widths, 5)).toBe(1)
      expect(nextBarLevel(1, 500, widths, 5)).toBe(2)
   })

   it('stops at the last level, however narrow', () => {
      expect(nextBarLevel(5, 10, widths, 5)).toBe(5)
   })

   it('steps back up only once the width the level above needed is known and fits', () => {
      expect(nextBarLevel(3, 454, widths, 5)).toBe(3)
      expect(nextBarLevel(3, 514, widths, 5)).toBe(2)
      // A level never drawn has no width, so the bar does not climb to it.
      expect(nextBarLevel(2, 900, [undefined, undefined, 514], 5)).toBe(2)
   })

   it('adds the bar\'s padding and gap to the groups\' widths', () => {
      expect(barNeededPx(200, 500)).toBe(700 + BAR_RESERVE_PX)
   })
})

describe('the density level', () => {
   it('is the last item to move, after the sample picker', () => {
      const present = presentBarItems({ status: true, zoom: true, snap: true, samples: true, density: true })
      expect(present).toEqual([...ALL, 'density'])
      expect([...barFacts(5, present).moved]).toEqual(ALL)
      expect([...barFacts(6, present).moved]).toEqual(present)
      expect(lastBarLevel(present)).toBe(6)
   })

   it('adds no level to a bar without it', () => {
      expect(presentBarItems({ status: true, zoom: true, snap: true, samples: true, density: false })).toEqual(ALL)
      expect(lastBarLevel(presentBarItems({ status: true, zoom: true, snap: true, samples: true }))).toBe(5)
   })
})
