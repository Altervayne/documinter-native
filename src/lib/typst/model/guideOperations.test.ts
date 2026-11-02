import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { buildTypstFixture } from './fixtures'
import {
   addGuide, addGuideInNewCategory, clearGuides, guideLyingAt, guideMillimetres, guidePositionIn, guidesInListOrder, masterPaperMm, moveGuide, removeGuide, setGuideCategory,
   setGuideColor,
} from './guideOperations'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import type { GuideCategory, GuidePosition, PageGuide, PageMaster, TypstDocument } from './types'

// The guides of a page template as the model keeps them: each operation, percent positions, the merge across units,
// the category lock, the dropped empty list, and a file with guides read and written back.

function millimetres(value: number): GuidePosition {
   return { unit: 'mm', value }
}

function percent(value: number): GuidePosition {
   return { unit: 'percent', value }
}

function vertical(id: string, value: number): PageGuide {
   return { id, axis: 'vertical', at: millimetres(value) }
}

function horizontal(id: string, value: number): PageGuide {
   return { id, axis: 'horizontal', at: millimetres(value) }
}

const FRAME: GuideCategory = { id: 'frame', name: 'Frame', color: '#c2410c' }
const LOCKED: GuideCategory = { id: 'letterhead', name: 'Letter head', color: '#be185d', locked: true }

function documentWith(extra: Partial<PageMaster> = {}, document: Partial<TypstDocument> = {}): TypstDocument {
   return { ...flowDocument([leaf('text', 'p', { richText: [{ text: 'Body' }] })], { masters: [testMaster({ id: 'letter', name: 'Letter', ...extra })] }), ...document }
}

function master(document: TypstDocument): PageMaster {
   return document.masters[0]
}

function storedText(document: TypstDocument): string {
   return JSON.stringify(serializeTypstDocument(document))
}

// ##############
// # OPERATIONS #
// ##############

describe('addGuideInNewCategory', () => {
   const FOLD: GuideCategory = { id: 'fold', name: 'Fold marks', color: '#0e7490' }

   it('adds the category and the guide in it as one change', () => {
      const result = addGuideInNewCategory(documentWith(), 'letter', FOLD, vertical('g1', 105))
      expect(result.document.guideCategories).toEqual([FOLD])
      expect(master(result.document).guides).toEqual([{ ...vertical('g1', 105), category: 'fold' }])
   })

   it('adds neither when the category or the guide is refused', () => {
      const taken = documentWith({}, { guideCategories: [{ ...FOLD, id: 'other' }] })
      expect(addGuideInNewCategory(taken, 'letter', FOLD, vertical('g1', 105)).document).toBe(taken)
      const document = documentWith()
      expect(addGuideInNewCategory(document, 'gone', FOLD, vertical('g1', 105)).document).toBe(document)
   })
})

describe('addGuide', () => {
   it('adds a guide last in the template, in millimetres to the thousandth, touching no node', () => {
      const first = addGuide(documentWith(), 'letter', vertical('g1', 105))
      expect(first.touched).toEqual([])
      const second = addGuide(first.document, 'letter', { id: 'g2', axis: 'horizontal', at: { unit: 'pt', value: 72 } })
      expect(master(second.document).guides).toEqual([vertical('g1', 105), horizontal('g2', 25.4)])
      const noisy = addGuide(documentWith(), 'letter', vertical('g3', 1.58750000001))
      expect(master(noisy.document).guides).toEqual([vertical('g3', 1.588)])
   })

   it('keeps a percent as a percent, to four decimals, with its category and own color', () => {
      const start = documentWith({}, { guideCategories: [FRAME] })
      const added = addGuide(start, 'letter', { id: 'g1', axis: 'vertical', at: percent(33.333333), category: 'frame', color: '#ABCDEF' })
      expect(master(added.document).guides).toEqual([{ id: 'g1', axis: 'vertical', at: percent(33.3333), category: 'frame', color: '#abcdef' }])
   })

   it('changes nothing for a guide landing on one of the same direction, and allows the other direction there', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(addGuide(start, 'letter', vertical('g2', 105.005)).document).toBe(start)
      expect(master(addGuide(start, 'letter', vertical('g2', 105.02)).document).guides).toHaveLength(2)
      expect(master(addGuide(start, 'letter', horizontal('g2', 105)).document).guides).toHaveLength(2)
   })

   it('merges across units: 50 % lies on 105 mm on A4 portrait, and on 148.5 mm on A4 landscape', () => {
      const portrait = documentWith({ guides: [vertical('g1', 105)] })
      expect(addGuide(portrait, 'letter', { id: 'g2', axis: 'vertical', at: percent(50) }).document).toBe(portrait)
      const landscape = documentWith({ landscape: true, guides: [vertical('g1', 148.5)] })
      expect(addGuide(landscape, 'letter', { id: 'g2', axis: 'vertical', at: percent(50) }).document).toBe(landscape)
      const centered = documentWith({ guides: [{ id: 'g1', axis: 'horizontal', at: percent(50) }] })
      expect(addGuide(centered, 'letter', horizontal('g2', 148.5)).document).toBe(centered)
   })

   it('refuses a used id, a position off the largest paper or past 100 %, an unknown template, category or color', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(addGuide(start, 'letter', horizontal('g1', 40)).document).toBe(start)
      expect(addGuide(start, 'letter', vertical('g2', -1)).document).toBe(start)
      expect(addGuide(start, 'letter', vertical('g2', 5001)).document).toBe(start)
      expect(addGuide(start, 'letter', { id: 'g2', axis: 'vertical', at: percent(100.5) }).document).toBe(start)
      expect(addGuide(start, 'letter', { id: 'g2', axis: 'vertical', at: percent(-1) }).document).toBe(start)
      expect(addGuide(start, 'other', vertical('g2', 40)).document).toBe(start)
      expect(addGuide(start, 'letter', { ...vertical('g2', 40), category: 'ghost' }).document).toBe(start)
      expect(addGuide(start, 'letter', { ...vertical('g2', 40), color: 'red' }).document).toBe(start)
   })

   it('gives the same document each time it runs, so a commit can run it twice', () => {
      const start = documentWith()
      const guide = vertical('g1', 99.5)
      expect(addGuide(start, 'letter', guide).document).toEqual(addGuide(start, 'letter', guide).document)
   })
})

describe('moveGuide', () => {
   it('moves a guide in place in the list', () => {
      const start = documentWith({ guides: [vertical('g1', 105), horizontal('g2', 130)] })
      const result = moveGuide(start, 'letter', 'g1', millimetres(115))
      expect(result.touched).toEqual([])
      expect(master(result.document).guides).toEqual([vertical('g1', 115), horizontal('g2', 130)])
      expect(moveGuide(start, 'letter', 'g1', millimetres(105)).document).toBe(start)
   })

   it('stores the unit it is given: a dragged percent guide stays a percent', () => {
      const start = documentWith({ guides: [{ id: 'g1', axis: 'vertical', at: percent(50) }] })
      const paper = masterPaperMm(master(start))
      const dragged = moveGuide(start, 'letter', 'g1', guidePositionIn('percent', 52.5, 'vertical', paper)).document
      expect(master(dragged).guides).toEqual([{ id: 'g1', axis: 'vertical', at: percent(25) }])
      expect(master(moveGuide(dragged, 'letter', 'g1', millimetres(60)).document).guides).toEqual([vertical('g1', 60)])
      expect(moveGuide(start, 'letter', 'g1', percent(50)).document).toBe(start)
   })

   it('merges a guide moved onto another of the same direction, in the same step, whatever the units', () => {
      const start = documentWith({ guides: [vertical('g1', 105), vertical('g2', 115), horizontal('g3', 115)] })
      expect(master(moveGuide(start, 'letter', 'g1', millimetres(115.004)).document).guides).toEqual([vertical('g2', 115), horizontal('g3', 115)])
      expect(master(moveGuide(start, 'letter', 'g2', percent(50)).document).guides).toEqual([vertical('g1', 105), horizontal('g3', 115)])
   })

   it('never merges a guide with itself when it moves by less than the merge distance', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(master(moveGuide(start, 'letter', 'g1', millimetres(105.004)).document).guides).toEqual([vertical('g1', 105.004)])
   })

   it('refuses an unknown guide and a position off the largest paper', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(moveGuide(start, 'letter', 'nope', millimetres(20)).document).toBe(start)
      expect(moveGuide(start, 'letter', 'g1', millimetres(-0.5)).document).toBe(start)
   })
})

describe('removeGuide and clearGuides', () => {
   it('removes one guide, and drops the list with the last one', () => {
      const start = documentWith({ guides: [vertical('g1', 105), horizontal('g2', 130)] })
      const once = removeGuide(start, 'letter', 'g1')
      expect(once.touched).toEqual([])
      expect(master(once.document).guides).toEqual([horizontal('g2', 130)])
      const twice = removeGuide(once.document, 'letter', 'g2').document
      expect('guides' in master(twice)).toBe(false)
      expect(removeGuide(twice, 'letter', 'g2').document).toBe(twice)
   })

   it('clears every guide, and changes nothing on a template without guides', () => {
      const start = documentWith({ guides: [vertical('g1', 105), horizontal('g2', 130)] })
      const cleared = clearGuides(start, 'letter').document
      expect('guides' in master(cleared)).toBe(false)
      expect(clearGuides(cleared, 'letter').document).toBe(cleared)
   })
})

describe('a guide\'s color and category', () => {
   const start = documentWith({ guides: [vertical('g1', 105)] }, { guideCategories: [FRAME, LOCKED] })

   it('sets and clears a guide\'s own color as one guide of the list', () => {
      const colored = setGuideColor(start, 'letter', 'g1', '#0E7490')
      expect(colored.touched).toEqual([])
      expect(master(colored.document).guides).toEqual([{ ...vertical('g1', 105), color: '#0e7490' }])
      expect(setGuideColor(colored.document, 'letter', 'g1', '#0e7490').document).toBe(colored.document)
      expect(master(setGuideColor(colored.document, 'letter', 'g1', null).document).guides).toEqual([vertical('g1', 105)])
      expect(setGuideColor(start, 'letter', 'g1', 'blue').document).toBe(start)
   })

   it('moves a guide to a category and back to Uncategorized, keeping its own color', () => {
      const colored = setGuideColor(start, 'letter', 'g1', '#0e7490').document
      const moved = setGuideCategory(colored, 'letter', 'g1', 'frame').document
      expect(master(moved).guides).toEqual([{ ...vertical('g1', 105), category: 'frame', color: '#0e7490' }])
      expect(master(setGuideCategory(moved, 'letter', 'g1', null).document).guides).toEqual([{ ...vertical('g1', 105), color: '#0e7490' }])
      expect(setGuideCategory(start, 'letter', 'g1', 'ghost').document).toBe(start)
   })

   it('refuses a move into a locked category', () => {
      expect(setGuideCategory(start, 'letter', 'g1', 'letterhead').document).toBe(start)
   })
})

describe('a locked category', () => {
   const locked: PageGuide = { ...vertical('g1', 105), category: 'letterhead' }
   const start = documentWith({ guides: [locked, horizontal('g2', 130)] }, { guideCategories: [FRAME, LOCKED] })

   it('refuses adding a guide to it, and moving, removing, recoloring or recategorizing its guides', () => {
      expect(addGuide(start, 'letter', { ...vertical('g3', 40), category: 'letterhead' }).document).toBe(start)
      expect(moveGuide(start, 'letter', 'g1', millimetres(40)).document).toBe(start)
      expect(removeGuide(start, 'letter', 'g1').document).toBe(start)
      expect(setGuideColor(start, 'letter', 'g1', '#000000').document).toBe(start)
      expect(setGuideCategory(start, 'letter', 'g1', 'frame').document).toBe(start)
   })

   it('keeps its guides when the template\'s guides are cleared', () => {
      const cleared = clearGuides(start, 'letter').document
      expect(master(cleared).guides).toEqual([locked])
      expect(clearGuides(cleared, 'letter').document).toBe(cleared)
   })

   it('locks Uncategorized too: no new guide there', () => {
      const uncategorizedLocked = documentWith({}, { uncategorizedGuides: { locked: true } })
      expect(addGuide(uncategorizedLocked, 'letter', vertical('g1', 40)).document).toBe(uncategorizedLocked)
   })
})

describe('reading guides', () => {
   it('lists vertical guides first, each direction by position on the paper, and finds one lying at a position', () => {
      const paper = masterPaperMm(testMaster())
      const guides = [horizontal('h2', 162), vertical('v2', 150), horizontal('h1', 130), vertical('v1', 20), { id: 'v3', axis: 'vertical', at: percent(50) } as PageGuide]
      expect(guidesInListOrder(guides, paper).map(guide => guide.id)).toEqual(['v1', 'v3', 'v2', 'h1', 'h2'])
      const lettered = { paper: 'a4' as const, guides }
      expect(guideLyingAt(lettered, 'horizontal', millimetres(130.005))?.id).toBe('h1')
      expect(guideLyingAt(lettered, 'vertical', millimetres(105))?.id).toBe('v3')
      expect(guideLyingAt(lettered, 'vertical', millimetres(130))).toBeUndefined()
      expect(guideLyingAt({ paper: 'a4' }, 'vertical', millimetres(20))).toBeUndefined()
   })

   it('reads a percent of the width for a vertical guide and of the height for a horizontal one', () => {
      const portrait = masterPaperMm(testMaster())
      const landscape = masterPaperMm(testMaster({ landscape: true }))
      expect(guideMillimetres({ axis: 'vertical', at: percent(50) }, portrait)).toBe(105)
      expect(guideMillimetres({ axis: 'vertical', at: percent(50) }, landscape)).toBe(148.5)
      expect(guideMillimetres({ axis: 'horizontal', at: percent(50) }, portrait)).toBe(148.5)
      expect(guideMillimetres({ axis: 'horizontal', at: { unit: 'pt', value: 72 } }, portrait)).toBeCloseTo(25.4)
      expect(guidePositionIn('percent', 70, 'vertical', portrait)).toEqual(percent(33.3333))
      expect(guidePositionIn('mm', 70.00049, 'vertical', portrait)).toEqual(millimetres(70))
   })
})

// #########
// # FILES #
// #########

describe('guides in a file', () => {
   it('leaves a document without guides byte-identical, and back after adding and removing one', () => {
      const document = buildTypstFixture()
      const before = storedText(document)
      const added = addGuide(document, 'master-main', vertical('g1', 105)).document
      expect(storedText(added)).not.toBe(before)
      expect(storedText(removeGuide(added, 'master-main', 'g1').document)).toBe(before)
   })

   it('round-trips guides in mm, pt and percent, with a category and a color, through JSON text', () => {
      const guides: PageGuide[] = [
         vertical('g1', 105),
         { id: 'g2', axis: 'horizontal', at: { unit: 'pt', value: 72 } },
         { id: 'g3', axis: 'vertical', at: percent(75), category: 'frame', color: '#0e7490' },
      ]
      const document = documentWith({ guides }, { guideCategories: [FRAME] })
      const raw = JSON.parse(storedText(document))
      expect(raw.masters[0].guides).toEqual(guides)
      expect(parseTypstDocument(raw)).toEqual({ status: 'ok', document, notices: [] })
   })

   it('reads a template saved with its guides locked, and drops the lock', () => {
      const payload = JSON.parse(storedText(documentWith({ guides: [vertical('g1', 105), { id: 'g2', axis: 'horizontal', at: { unit: 'pt', value: 72 } }] })))
      payload.masters[0].guidesLocked = true
      const result = parseTypstDocument(payload)
      expect(result.status).toBe('ok')
      if (result.status !== 'ok') return
      expect('guidesLocked' in master(result.document)).toBe(false)
      expect(master(result.document).guides).toHaveLength(2)
      expect(storedText(result.document)).not.toContain('guidesLocked')
   })

   it('reads an empty list, and refuses a bad axis, a duplicate id, a bad position, a bad color, a key too many and a false lock', () => {
      const raw = (guides: unknown, extra: Record<string, unknown> = {}) => {
         const payload = JSON.parse(storedText(documentWith()))
         payload.masters[0].guides = guides
         Object.assign(payload.masters[0], extra)
         return parseTypstDocument(payload)
      }
      const pathOf = (result: ReturnType<typeof parseTypstDocument>) => (result.status === 'malformed' ? result.path : result.status)
      expect(pathOf(raw([]))).toBe('ok')
      expect(pathOf(raw([{ id: 'g1', axis: 'diagonal', at: millimetres(10) }]))).toBe('typst.masters[0].guides[0].axis')
      expect(pathOf(raw([vertical('g1', 10), horizontal('g1', 20)]))).toBe('typst.masters[0].guides[1].id')
      expect(pathOf(raw([vertical('g1', -2)]))).toBe('typst.masters[0].guides[0].at.value')
      expect(pathOf(raw([{ id: 'g1', axis: 'vertical', at: { unit: 'em', value: 2 } }]))).toBe('typst.masters[0].guides[0].at.unit')
      expect(pathOf(raw([vertical('g1', 5000.5)]))).toBe('typst.masters[0].guides[0].at.value')
      expect(pathOf(raw([{ id: 'g1', axis: 'vertical', at: percent(100.01) }]))).toBe('typst.masters[0].guides[0].at.value')
      expect(pathOf(raw([{ id: 'g1', axis: 'vertical', at: percent(100) }]))).toBe('ok')
      expect(pathOf(raw([{ ...vertical('g1', 10), color: 'red' }]))).toBe('typst.masters[0].guides[0].color')
      expect(pathOf(raw([{ ...vertical('g1', 10), category: '' }]))).toBe('typst.masters[0].guides[0].category')
      expect(pathOf(raw([{ ...vertical('g1', 10), name: 'Totals' }]))).toBe('typst.masters[0].guides[0].name')
      expect(pathOf(raw([{ id: '', axis: 'vertical', at: millimetres(10) }]))).toBe('typst.masters[0].guides[0].id')
      expect(pathOf(raw([vertical('g1', 10)], { guidesLocked: false }))).toBe('typst.masters[0].guidesLocked')
      // A guide past its own paper is kept: it is simply not drawn.
      expect(pathOf(raw([vertical('g1', 400)]))).toBe('ok')
   })
})
