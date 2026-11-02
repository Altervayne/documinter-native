import { describe, expect, it } from 'vitest'

import { PT_PER_MM } from './pageContentArea'
import { snapMove, snapResize } from './placedTransform'
import { GUIDE_PREVIEW_ID, guideSnapBoxes, NEW_GUIDE_ID, pageGuideLayer, splitLitGuides } from './guideView'
import { flowDocument, testMaster } from './emitTestDocuments'
import { shownGuides } from './model/guideCategories'
import type { PageGuide, PageMaster, TypstDocument } from './model/types'
import type { PageRect } from './pageContentArea'

// The template "letterhead" on A4 with a vertical guide at 115 mm, a horizontal one at 162 mm and one at 250 mm,
// which an A5 page leaves off its paper.

const A4 = { widthPt: 595.2756, heightPt: 841.8898 }
const A5 = { widthPt: 419.5276, heightPt: 595.2756 }
const PAGE: PageRect = { x: 0, y: 0, width: A4.widthPt, height: A4.heightPt }

const GUIDES: PageGuide[] = [
   { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } },
   { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 162 } },
   { id: 'low', axis: 'horizontal', at: { unit: 'mm', value: 250 } },
]

function master(extra: Partial<PageMaster> = {}): PageMaster {
   return { id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 42, right: 20, bottom: 24, left: 20 }, items: [], guides: GUIDES, ...extra }
}

function documentWith(extra: Partial<TypstDocument>): TypstDocument {
   return { ...flowDocument([], { masters: [testMaster()] }), ...extra }
}

const NOTHING = { document: documentWith({}), drag: null, selectedGuide: null, flashGuide: null, litIds: new Set<string>(), preview: null }

// A threshold of 6 screen pixels at one pixel per point.
const THRESHOLD_PT = 6

describe('guides as snap targets', () => {
   it('are boxes with no thickness across the page', () => {
      expect(guideSnapBoxes(GUIDES, A4, true)).toEqual([
         { x: 115 * PT_PER_MM, y: 0, width: 0, height: A4.heightPt },
         { x: 0, y: 162 * PT_PER_MM, width: A4.widthPt, height: 0 },
         { x: 0, y: 250 * PT_PER_MM, width: A4.widthPt, height: 0 },
      ])
   })

   it('leave out a guide past the paper, and every guide while guides are hidden', () => {
      expect(guideSnapBoxes(GUIDES, A5, true).map(box => box.width === 0 ? 'v' : 'h')).toEqual(['v', 'h'])
      expect(guideSnapBoxes(GUIDES, A4, false)).toEqual([])
   })

   it('catch a placed item moved next to one, its edge landing on the guide, and light it', () => {
      const stamp = { x: 115 * PT_PER_MM + 3, y: 200, width: 60, height: 30 }
      const snapped = snapMove(stamp, [PAGE, ...guideSnapBoxes(GUIDES, A4, true)], THRESHOLD_PT, false)
      expect(snapped.rect.x).toBeCloseTo(115 * PT_PER_MM, 9)
      const split = splitLitGuides(snapped.guides, GUIDES, A4, true)
      expect([...split.litIds]).toEqual(['totals'])
      expect(split.rest.some(guide => guide.orientation === 'vertical')).toBe(false)
   })

   it('catch a resized edge too, without changing what the page snaps to', () => {
      const frame = { centerX: 115 * PT_PER_MM - 32, centerY: 215, width: 60, height: 30, rotation: 0 }
      const resized = snapResize(frame, 'e', 1, 0, false, [PAGE, ...guideSnapBoxes(GUIDES, A4, true)], THRESHOLD_PT, false)
      expect(resized.frame.centerX + resized.frame.width / 2).toBeCloseTo(115 * PT_PER_MM, 9)
      expect(splitLitGuides(resized.guides, GUIDES, A4, true).litIds.has('totals')).toBe(true)
   })

   it('add nothing to the page edges and center: a snap there draws the dashed line as before', () => {
      const stamp = { x: 3, y: 200, width: 60, height: 30 }
      const snapped = snapMove(stamp, [PAGE, ...guideSnapBoxes(GUIDES, A4, true)], THRESHOLD_PT, false)
      expect(snapped.rect.x).toBe(0)
      const split = splitLitGuides(snapped.guides, GUIDES, A4, true)
      expect(split.litIds.size).toBe(0)
      expect(split.rest).toEqual(snapped.guides)
   })

   it('never catch while hidden or in a hidden category, and still catch while locked', () => {
      const stamp = { x: 115 * PT_PER_MM + 3, y: 200, width: 60, height: 30 }
      expect(snapMove(stamp, [PAGE, ...guideSnapBoxes(GUIDES, A4, false)], THRESHOLD_PT, false).rect.x).toBe(stamp.x)
      const hidden = documentWith({ uncategorizedGuides: { hidden: true } })
      expect(guideSnapBoxes(shownGuides(hidden, GUIDES), A4, true)).toEqual([])
      expect(splitLitGuides([{ orientation: 'vertical', position: 115 * PT_PER_MM }], shownGuides(hidden, GUIDES), A4, true).litIds.size).toBe(0)
      const locked = documentWith({ uncategorizedGuides: { locked: true } })
      expect(snapMove(stamp, [PAGE, ...guideSnapBoxes(shownGuides(locked, GUIDES), A4, true)], THRESHOLD_PT, false).rect.x).toBeCloseTo(115 * PT_PER_MM, 9)
   })

   it('place a percent guide on the page\'s own paper', () => {
      const centered: PageGuide[] = [{ id: 'middle', axis: 'vertical', at: { unit: 'percent', value: 50 } }]
      expect(guideSnapBoxes(centered, A4, true)[0].x).toBeCloseTo(A4.widthPt / 2, 9)
      expect(guideSnapBoxes(centered, A5, true)[0].x).toBeCloseTo(A5.widthPt / 2, 9)
   })
})

describe('the guides a page draws', () => {
   it('are its template guides on its paper, nothing while guides are hidden', () => {
      expect(pageGuideLayer({ master: master(), page: A4, isShown: true, ...NOTHING }).lines.map(line => line.id)).toEqual(['totals', 'terms', 'low'])
      expect(pageGuideLayer({ master: master(), page: A5, isShown: true, ...NOTHING }).lines.map(line => line.id)).toEqual(['totals', 'terms'])
      expect(pageGuideLayer({ master: master(), page: A4, isShown: false, ...NOTHING }).lines).toEqual([])
   })

   it('mark the selected guide, the flashing one and the lit ones', () => {
      const layer = pageGuideLayer({
         ...NOTHING,
         master:        master(),
         page:          A4,
         isShown:       true,
         drag:          null,
         selectedGuide: { masterId: 'letterhead', guideId: 'terms' },
         flashGuide:    { masterId: 'letterhead', guideId: 'low' },
         litIds:        new Set(['totals']),
      })
      expect(layer.lines.map(line => [line.id, line.isSelected, line.isFlashing, line.isLit])).toEqual([
         ['totals', false, false, true],
         ['terms', true, false, false],
         ['low', false, true, false],
      ])
   })

   it('give each line the color of its guide, else of its category, and the lock of its category', () => {
      const document = documentWith({
         guideCategories:    [{ id: 'columns', name: 'Columns', color: '#be185d', locked: true }],
         uncategorizedGuides: { color: '#0e7490' },
      })
      const guides: PageGuide[] = [
         { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 }, category: 'columns' },
         { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 162 }, category: 'columns', color: '#4d7c0f' },
         { id: 'low', axis: 'horizontal', at: { unit: 'mm', value: 250 } },
      ]
      const layer = pageGuideLayer({ ...NOTHING, document, master: master({ guides }), page: A4, isShown: true })
      expect(layer.lines.map(line => [line.id, line.color, line.isLocked])).toEqual([
         ['totals', '#be185d', true],
         ['terms', '#4d7c0f', true],
         ['low', '#0e7490', false],
      ])
   })

   it('draw nothing for the guides of a hidden category, and keep the others', () => {
      const document = documentWith({ guideCategories: [{ id: 'columns', name: 'Columns', color: '#be185d', hidden: true }] })
      const guides: PageGuide[] = [
         { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 }, category: 'columns' },
         { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 162 } },
      ]
      const layer = pageGuideLayer({ ...NOTHING, document, master: master({ guides }), page: A4, isShown: true })
      expect(layer.lines.map(line => line.id)).toEqual(['terms'])
      const hiddenUncategorized = documentWith({ guideCategories: [{ id: 'columns', name: 'Columns', color: '#be185d' }], uncategorizedGuides: { hidden: true } })
      expect(pageGuideLayer({ ...NOTHING, document: hiddenUncategorized, master: master({ guides }), page: A4, isShown: true }).lines.map(line => line.id)).toEqual(['totals'])
   })

   it('leave another template selection alone', () => {
      const layer = pageGuideLayer({ master: master(), page: A4, isShown: true, ...NOTHING, selectedGuide: { masterId: 'cover', guideId: 'terms' } })
      expect(layer.lines.some(line => line.isSelected)).toBe(false)
   })

   it('show a moved guide where it goes, lit when it snaps, and a dashed ghost where it was on its way out', () => {
      const moving = pageGuideLayer({
         master: master(), page: A4, isShown: true, ...NOTHING,
         drag:   { masterId: 'letterhead', guideId: 'totals', axis: 'vertical', mm: 108, snapped: true, removing: false },
      })
      expect(moving.lines[0]).toMatchObject({ id: 'totals', isDragged: true, isLit: true, isSelected: true })
      expect(moving.lines[0].atPt).toBeCloseTo(108 * PT_PER_MM, 9)
      const leaving = pageGuideLayer({
         master: master(), page: A4, isShown: true, ...NOTHING,
         drag:   { masterId: 'letterhead', guideId: 'terms', axis: 'horizontal', mm: null, snapped: false, removing: true },
      })
      expect(leaving.lines[1]).toMatchObject({ id: 'terms', isGhost: true, isDragged: false })
      expect(leaving.lines[1].atPt).toBeCloseTo(162 * PT_PER_MM, 9)
   })

   it('show a new guide where it would land, on every page of its template only', () => {
      const drag = { masterId: 'letterhead', guideId: null, axis: 'horizontal' as const, mm: 186, snapped: false, removing: false }
      const own = pageGuideLayer({ master: master(), page: A4, isShown: true, ...NOTHING, drag })
      expect(own.lines.at(-1)).toMatchObject({ id: NEW_GUIDE_ID, axis: 'horizontal', isDragged: true })
      const other = pageGuideLayer({ master: master({ id: 'cover' }), page: A4, isShown: true, ...NOTHING, drag })
      expect(other.lines.some(line => line.id === NEW_GUIDE_ID)).toBe(false)
   })

   it('draw a new guide in the color of the category it goes to', () => {
      const document = documentWith({ guideCategories: [{ id: 'columns', name: 'Columns', color: '#be185d' }] })
      const drag = { masterId: 'letterhead', guideId: null, axis: 'vertical' as const, mm: 60, snapped: false, removing: false, category: 'columns' }
      expect(pageGuideLayer({ master: master(), page: A4, isShown: true, ...NOTHING, document, drag }).lines.at(-1)).toMatchObject({ id: NEW_GUIDE_ID, color: '#be185d' })
   })

   it('show the guide of the New guide window dashed on every page of its template, guides shown or not', () => {
      const preview = { masterId: 'letterhead', axis: 'vertical' as const, mm: 105, color: '#0e7490' }
      const shown = pageGuideLayer({ master: master(), page: A4, isShown: true, ...NOTHING, preview })
      expect(shown.lines.at(-1)).toMatchObject({ id: GUIDE_PREVIEW_ID, axis: 'vertical', color: '#0e7490', isGhost: true })
      expect(shown.lines.at(-1)?.atPt).toBeCloseTo(105 * PT_PER_MM, 9)
      expect(pageGuideLayer({ master: master(), page: A4, isShown: false, ...NOTHING, preview }).lines.map(line => line.id)).toEqual([GUIDE_PREVIEW_ID])
      expect(pageGuideLayer({ master: master({ id: 'cover' }), page: A4, isShown: true, ...NOTHING, preview }).lines.some(line => line.id === GUIDE_PREVIEW_ID)).toBe(false)
   })
})
