import { describe, expect, it } from 'vitest'

import { buildExhibitorDocument, CARDS_ID, EXHIBITOR_SAMPLES, PAPERS_ID } from '../pressGate/exhibitorDocument'
import { translations, type T } from '../../i18n'
import { hiddenMarkersOnPage } from './pageRuleMarks'
import {
   copyItemName, copyStatusOf, copyStatusText, groupTagText, repeatChromeByPage, repeatChromeOn, selectionLeavingCopy, templateHolderOf, tooTallCopies,
} from './repeatChrome'
import type { ClickRegion } from '../compilePreview'

// The exhibitor guide's chrome over a stand-in click map: six cards two per line, copies 0 to 3 on page 0 and 4 and 5
// on page 1, each card boxed as the walk boxes it (the Repeat per copy and per page, the heading and the stand line in
// every copy), and the papers' row with three rows on page 1.

const en = translations.en as T

function card(copy: number): ClickRegion[] {
   const page = copy < 4 ? 0 : 1
   const x = copy % 2 === 0 ? 60 : 310
   const y = 100 + Math.floor((copy % 4) / 2) * 120
   return [
      { id: CARDS_ID, page, x, y, width: 230, height: 100, copy: [copy] },
      { id: 'card-name', page, x, y, width: 230, height: 16, copy: [copy] },
      { id: 'card-stand', page, x, y: y + 20, width: 230, height: 14, copy: [copy] },
   ]
}

const CLICK_MAP: ClickRegion[] = [
   { id: 'exhibitors-heading', page: 0, x: 60, y: 70, width: 480, height: 20 },
   { id: CARDS_ID, page: 0, x: 60, y: 100, width: 480, height: 220 },
   { id: CARDS_ID, page: 1, x: 60, y: 100, width: 480, height: 100 },
   ...[0, 1, 2, 3, 4, 5].flatMap(card),
   { id: 'papers-heading', page: 1, x: 60, y: 300, width: 480, height: 20 },
   { id: PAPERS_ID, page: 1, x: 60, y: 330, width: 480, height: 60 },
   ...[0, 1, 2].map((copy): ClickRegion => ({ id: PAPERS_ID, page: 1, x: 60, y: 330 + copy * 20, width: 480, height: 18, copy: [copy] })),
]

describe('the template a node belongs to', () => {
   it('is the Repeat around a node of its template, the repeated grid itself for its row and its cells', () => {
      const document = buildExhibitorDocument()
      expect(templateHolderOf(document, 'card-name')?.id).toBe(CARDS_ID)
      expect(templateHolderOf(document, PAPERS_ID)?.id).toBe(PAPERS_ID)
      expect(templateHolderOf(document, 'paper-name-text')?.id).toBe(PAPERS_ID)
      expect(templateHolderOf(document, CARDS_ID)).toBeNull()
      expect(templateHolderOf(document, 'intro')).toBeNull()
   })
})

describe('the chrome of the copies', () => {
   it('at rest draws only a bracket per repeat on each page its copies reach, with no outline and no linked ring', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, 'intro', null)
      const first = repeatChromeOn(chrome, 0)
      expect(first.brackets).toEqual([{ holderId: CARDS_ID, x: 60, top: 100, bottom: 320, isActive: false, showsTag: true }])
      expect(repeatChromeOn(chrome, 1).brackets.map(bracket => [bracket.holderId, bracket.showsTag])).toEqual([[CARDS_ID, false], [PAPERS_ID, true]])
      expect([...chrome.values()].flatMap(page => [...page.copyOutlines, ...page.linkedRings])).toEqual([])
   })

   it('rings the picked copy and links the node in every other copy, the group outlined and its bracket active', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, 'card-name', [1])
      const first = repeatChromeOn(chrome, 0)
      expect(first.linkedRings.map(region => region.copy)).toEqual([[0], [2], [3]])
      expect(repeatChromeOn(chrome, 1).linkedRings.map(region => region.copy)).toEqual([[4], [5]])
      expect(first.copyOutlines.map(region => region.copy)).toEqual([[0], [1], [2], [3]])
      expect(first.brackets[0].isActive).toBe(true)
      expect(repeatChromeOn(chrome, 1).brackets.find(bracket => bracket.holderId === PAPERS_ID)?.isActive).toBe(false)
   })

   it('links the first copy drawn when no copy was picked', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, 'card-stand', null)
      expect(repeatChromeOn(chrome, 0).linkedRings.map(region => region.copy)).toEqual([[1], [2], [3]])
   })

   it('outlines the copies of a selected Repeat and rings none of them', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, CARDS_ID, null)
      expect(repeatChromeOn(chrome, 0).copyOutlines).toHaveLength(4)
      expect(repeatChromeOn(chrome, 0).linkedRings).toEqual([])
   })

   it('links the other rows of a selected repeated row, without outlines', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, PAPERS_ID, [2])
      const page = repeatChromeOn(chrome, 1)
      expect(page.linkedRings.map(region => region.copy)).toEqual([[0], [1]])
      expect(page.copyOutlines).toEqual([])
      expect(page.brackets.find(bracket => bracket.holderId === PAPERS_ID)?.isActive).toBe(true)
   })

   it('tags a bracket with its array and its count, filtered items as printed of all', () => {
      expect(groupTagText(buildExhibitorDocument(), CARDS_ID, en)).toBe('For each: exhibitors (6)')
      expect(groupTagText(buildExhibitorDocument({ filtered: true }), CARDS_ID, en)).toBe('For each: exhibitors (3/6)')
      expect(groupTagText(buildExhibitorDocument(), PAPERS_ID, en)).toBe('For each: papers (8)')
   })
})

describe('the line under the Block panel header', () => {
   it('names the picked copy by its first String field and its place among the items', () => {
      const status = copyStatusOf(buildExhibitorDocument(), 'card-name', [2])
      expect(status).toEqual({ kind: 'copies', count: 6, name: 'Reliure Ferrand', index: 3, total: 6 })
      expect(status === null ? '' : copyStatusText(status, en)).toBe('Edits apply to all 6 copies. This copy: Reliure Ferrand, item 3 of 6.')
      expect(status === null ? '' : copyStatusText(status, translations.fr as T))
         .toBe('Les modifications s\'appliquent aux 6 copies. Cette copie : Reliure Ferrand, élément 3 sur 6.')
   })

   it('counts the copies that print, keeps the item number of the data, and falls back to the first copy', () => {
      const filtered = buildExhibitorDocument({ filtered: true })
      expect(copyStatusOf(filtered, 'card-stand', [4])).toMatchObject({ count: 3, index: 5, total: 6, name: 'Studio Grain' })
      expect(copyStatusOf(filtered, 'card-stand', null)).toMatchObject({ index: 1, name: 'Atelier Pli' })
      // Encres Delorme (item 2) does not print with the filter: the line speaks for the first copy that does.
      expect(copyStatusOf(filtered, 'card-stand', [1])).toMatchObject({ index: 1 })
   })

   it('says rows for a repeated grid row and stays away from the Repeat itself and an empty sample', () => {
      const document = buildExhibitorDocument()
      expect(copyStatusOf(document, 'paper-price-text', [1])).toMatchObject({ kind: 'rows', count: 8, index: 2 })
      expect(copyStatusOf(document, CARDS_ID, [1])).toBeNull()
      expect(copyStatusOf(document, 'intro', null)).toBeNull()
      expect(copyStatusOf(buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.empty }), 'card-name', [1])).toBeNull()
   })
})

describe('the selection once a copy stops printing', () => {
   it('moves to the Repeat when the compile no longer draws its copy, and stays while it does', () => {
      const document = buildExhibitorDocument()
      expect(selectionLeavingCopy(document, CLICK_MAP, 'card-name', [5])).toBeNull()
      expect(selectionLeavingCopy(document, CLICK_MAP.filter(region => region.page === 0), 'card-name', [5])).toBe(CARDS_ID)
      expect(selectionLeavingCopy(document, [], 'card-name', [0])).toBe(CARDS_ID)
      expect(selectionLeavingCopy(document, CLICK_MAP, 'card-name', null)).toBeNull()
      expect(selectionLeavingCopy(document, [], 'intro', null)).toBeNull()
   })

   it('keeps a node a rule hides in its copy while the copy itself still prints', () => {
      const withoutOffer = CLICK_MAP.filter(region => region.id !== 'card-offer')
      expect(selectionLeavingCopy(buildExhibitorDocument(), withoutOffer, 'card-offer', [1])).toBeNull()
   })

   it('moves a repeated row picked in a row that is gone to the grid as a whole', () => {
      expect(selectionLeavingCopy(buildExhibitorDocument(), CLICK_MAP, PAPERS_ID, [7])).toBe(PAPERS_ID)
   })
})

describe('the hairline of a node hidden in every copy', () => {
   it('is drawn in each copy, placed from its neighbours in that copy only', () => {
      const markers = hiddenMarkersOnPage(buildExhibitorDocument(), new Set(['card-stand']), CLICK_MAP.filter(region => region.id !== 'card-stand'), 0)
      // The stand line has no box of its own: each hairline sits under the heading of its own copy.
      expect(markers.map(marker => [marker.copy, marker.x, marker.y])).toEqual([
         [[0], 60, 119], [[1], 310, 119], [[2], 60, 239], [[3], 310, 239],
      ])
   })
})

describe('a copy taller than a page', () => {
   const overflow = { overflowPt: 400, hiddenLines: 0 }

   it('is a copy of a Repeat whose box reports an overflow, once, never a repeated grid row or a box of no copy', () => {
      const document = buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.long })
      const map: ClickRegion[] = CLICK_MAP.map(region => {
         if (region.id === CARDS_ID && region.copy?.[0] === 2) return { ...region, overflow }
         if (region.id === PAPERS_ID || (region.id === CARDS_ID && region.copy === undefined)) return { ...region, overflow }
         return region
      })
      expect(tooTallCopies(document, [...map, { ...card(2)[0], overflow }]).map(entry => [entry.holderId, entry.copy, entry.page])).toEqual([[CARDS_ID, [2], 0]])
      expect(tooTallCopies(document, CLICK_MAP)).toEqual([])
   })

   it('names the item its copy prints in the sample shown', () => {
      expect(copyItemName(buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.long }), CARDS_ID, [2])).toBe('Reliure Ferrand')
      expect(copyItemName(buildExhibitorDocument({ filtered: true }), CARDS_ID, [1])).toBeNull()
      expect(copyItemName(buildExhibitorDocument(), PAPERS_ID, [7])).toBe('Keaykolour')
   })
})
