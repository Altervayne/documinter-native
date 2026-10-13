import { describe, expect, it } from 'vitest'

import { copyAttribute, copyOfAttribute, regionKey, regionOf, regionsOfCopy, sameCopy } from './copyRegions'
import type { ClickRegion } from './compilePreview'

// A Repeat over three items, its copies spread over two pages: copies 0 and 1 on page 0, copy 2 on page 1. The
// Repeat has its box as a whole on each page and one per copy; its template's heading one per copy; a paragraph
// after the Repeat splits over both pages.

function box(id: string, page: number, x: number, copy?: number[]): ClickRegion {
   return { id, page, x, y: 100, width: 100, height: 20, ...(copy === undefined ? {} : { copy }) }
}

const REGIONS: ClickRegion[] = [
   box('cards', 0, 50),
   box('cards', 0, 50, [0]),
   box('cards', 0, 160, [1]),
   box('cards', 1, 50),
   box('cards', 1, 50, [2]),
   box('heading', 0, 60, [0]),
   box('heading', 0, 170, [1]),
   box('heading', 1, 60, [2]),
   box('closing', 0, 50),
   box('closing', 1, 50),
]

describe('copy trails', () => {
   it('match by every index, and no copy matches no copy only', () => {
      expect(sameCopy([1], [1])).toBe(true)
      expect(sameCopy([0, 2], [0, 2])).toBe(true)
      expect(sameCopy([0, 2], [0, 1])).toBe(false)
      expect(sameCopy([1], [1, 0])).toBe(false)
      expect(sameCopy(undefined, null)).toBe(true)
      expect(sameCopy([0], undefined)).toBe(false)
      expect(sameCopy(null, [0])).toBe(false)
   })

   it('are written dotted on a region element and read back, a malformed one read as none', () => {
      expect(copyAttribute([0, 2, 1])).toBe('0.2.1')
      expect(copyAttribute(undefined)).toBeUndefined()
      expect(copyOfAttribute('0.2.1')).toEqual([0, 2, 1])
      expect(copyOfAttribute('3')).toEqual([3])
      expect(copyOfAttribute(null)).toBeNull()
      expect(copyOfAttribute('')).toBeNull()
      expect(copyOfAttribute('1.x')).toBeNull()
      expect(copyOfAttribute('-1')).toBeNull()
   })
})

describe('a key per region', () => {
   it('is unique for every region of a click map, copies included', () => {
      const keys = REGIONS.map(regionKey)
      expect(new Set(keys).size).toBe(REGIONS.length)
      expect(regionKey(box('heading', 0, 60, [0, 1]))).not.toBe(regionKey(box('heading', 0, 60, [0])))
   })
})

describe('the one region of a node', () => {
   it('is the copy asked for, on the page asked for', () => {
      expect(regionOf(REGIONS, 'heading', 0, [1])?.x).toBe(170)
      expect(regionOf(REGIONS, 'heading', null, [2])?.page).toBe(1)
   })

   it('is the first copy drawn when none is asked for, or when the one asked for is not on that page', () => {
      expect(regionOf(REGIONS, 'heading', 0, null)?.copy).toEqual([0])
      expect(regionOf(REGIONS, 'heading', 0, [2])?.copy).toEqual([0])
      expect(regionOf(REGIONS, 'heading', 1, null)?.copy).toEqual([2])
   })

   it('is the Repeat as a whole unless one of its copies is asked for', () => {
      expect(regionOf(REGIONS, 'cards', 0, null)?.copy).toBeUndefined()
      expect(regionOf(REGIONS, 'cards', 0, [1])?.copy).toEqual([1])
      expect(regionOf(REGIONS, 'cards', 0, [2])?.copy).toBeUndefined()
   })

   it('is a node outside every repeat whatever copy is asked for', () => {
      expect(regionOf(REGIONS, 'closing', 1, [1])).toBe(REGIONS[9])
      expect(regionOf(REGIONS, 'missing', 0, null)).toBeUndefined()
   })
})

describe('the regions of one copy of a node', () => {
   it('hold every page of a node outside every repeat', () => {
      expect(regionsOfCopy(REGIONS, 'closing', [0]).map(region => region.page)).toEqual([0, 1])
   })

   it('hold the copy asked for alone, else the first drawn', () => {
      expect(regionsOfCopy(REGIONS, 'heading', [1])).toEqual([REGIONS[6]])
      expect(regionsOfCopy(REGIONS, 'heading', null)).toEqual([REGIONS[5]])
   })

   it('hold the Repeat as a whole on every page unless a copy is asked for', () => {
      expect(regionsOfCopy(REGIONS, 'cards', null).map(region => region.page)).toEqual([0, 1])
      expect(regionsOfCopy(REGIONS, 'cards', [2])).toEqual([REGIONS[4]])
   })
})
