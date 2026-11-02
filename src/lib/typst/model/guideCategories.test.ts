import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import {
   GUIDE_CATEGORY_PRESETS, guideCategoryNameProblem, guideCategoryOf, guideColorOf, guideCountIn, isGuideLocked, isGuideShown, nextGuideCategoryColor,
   nextGuideCategoryName, resolvedGuideCategories, shownGuides, UNCATEGORIZED_COLOR,
} from './guideCategories'
import type { GuideCategory, PageGuide, TypstDocument } from './types'

// Reading the document's guide categories: the list with Uncategorized last, what a guide resolves to, and the name
// and color a new category starts with.

const COLUMNS: GuideCategory = { id: 'columns', name: 'Colonnes', color: '#be185d', hidden: true }
const LETTER: GuideCategory = { id: 'letter', name: 'Letter head', color: '#c2410c', locked: true }

function documentWith(extra: Partial<TypstDocument> = {}): TypstDocument {
   return { ...flowDocument([leaf('text', 'p', { richText: [{ text: 'Body' }] })], { masters: [testMaster()] }), ...extra }
}

describe('resolving categories', () => {
   it('lists the categories in order, Uncategorized last with its default color', () => {
      expect(resolvedGuideCategories(documentWith({ guideCategories: [LETTER, COLUMNS] }))).toEqual([
         { id: 'letter', name: 'Letter head', color: '#c2410c', isShown: true, isLocked: true },
         { id: 'columns', name: 'Colonnes', color: '#be185d', isShown: false, isLocked: false },
         { id: null, name: null, color: UNCATEGORIZED_COLOR, isShown: true, isLocked: false },
      ])
      expect(resolvedGuideCategories(documentWith({ uncategorizedGuides: { color: '#4d7c0f', hidden: true, locked: true } }))).toEqual([
         { id: null, name: null, color: '#4d7c0f', isShown: false, isLocked: true },
      ])
   })

   it('resolves a guide to its category, a guide without one or with a dangling id to Uncategorized', () => {
      const document = documentWith({ guideCategories: [LETTER, COLUMNS] })
      const guide: PageGuide = { id: 'g1', axis: 'vertical', at: { unit: 'mm', value: 20 }, category: 'letter' }
      expect(guideCategoryOf(document, guide).id).toBe('letter')
      expect(guideCategoryOf(document, {}).id).toBeNull()
      expect(guideCategoryOf(document, { category: 'ghost' }).id).toBeNull()
      expect(isGuideLocked(document, guide)).toBe(true)
      expect(isGuideLocked(document, {})).toBe(false)
      expect(isGuideShown(document, { category: 'columns' })).toBe(false)
   })

   it('colors a guide with its own color, else its category\'s', () => {
      const document = documentWith({ guideCategories: [LETTER] })
      expect(guideColorOf(document, { category: 'letter' })).toBe('#c2410c')
      expect(guideColorOf(document, { category: 'letter', color: '#000000' })).toBe('#000000')
      expect(guideColorOf(document, {})).toBe(UNCATEGORIZED_COLOR)
   })

   it('keeps only the guides of shown categories', () => {
      const document = documentWith({ guideCategories: [COLUMNS] })
      const guides: PageGuide[] = [
         { id: 'hidden', axis: 'vertical', at: { unit: 'mm', value: 20 }, category: 'columns' },
         { id: 'shown', axis: 'vertical', at: { unit: 'mm', value: 40 } },
      ]
      expect(shownGuides(document, guides).map(guide => guide.id)).toEqual(['shown'])
   })
})

describe('counting the guides of a category', () => {
   it('counts them across every page template, a dangling category in Uncategorized', () => {
      const document = documentWith({
         guideCategories: [LETTER],
         masters: [
            testMaster({ id: 'one', guides: [
               { id: 'a', axis: 'vertical', at: { unit: 'mm', value: 20 }, category: 'letter' },
               { id: 'b', axis: 'vertical', at: { unit: 'mm', value: 30 } },
            ] }),
            testMaster({ id: 'two', guides: [
               { id: 'c', axis: 'vertical', at: { unit: 'mm', value: 40 }, category: 'letter' },
               { id: 'd', axis: 'vertical', at: { unit: 'mm', value: 50 }, category: 'gone' },
            ] }),
         ],
      })
      expect(guideCountIn(document, 'letter')).toBe(2)
      expect(guideCountIn(document, null)).toBe(2)
      expect(guideCountIn(document, 'missing')).toBe(0)
   })
})

describe('naming and coloring a new category', () => {
   it('finds an empty name and a taken one, accents and letter case ignored, but not the category itself', () => {
      const document = documentWith({ guideCategories: [COLUMNS, LETTER] })
      expect(guideCategoryNameProblem(document, '   ', null)).toBe('empty')
      expect(guideCategoryNameProblem(document, ' colonnes ', null)).toBe('duplicate')
      expect(guideCategoryNameProblem(document, 'LETTER HÉAD', null)).toBe('duplicate')
      expect(guideCategoryNameProblem(document, 'colonnes', 'columns')).toBeNull()
      expect(guideCategoryNameProblem(document, 'Margins', null)).toBeNull()
   })

   it('names a new category with the first free number from 2', () => {
      expect(nextGuideCategoryName(documentWith(), 'Category {n}')).toBe('Category 2')
      const taken = documentWith({ guideCategories: [{ id: 'a', name: 'Category 2', color: '#c2410c' }, { id: 'b', name: 'category 3', color: '#be185d' }] })
      expect(nextGuideCategoryName(taken, 'Category {n}')).toBe('Category 4')
   })

   it('colors a new category with the first preset no category uses, Uncategorized included, then in turn', () => {
      expect(nextGuideCategoryColor(documentWith())).toBe('#c2410c')
      expect(nextGuideCategoryColor(documentWith({ guideCategories: [LETTER, COLUMNS] }))).toBe('#0e7490')
      const everyPreset = GUIDE_CATEGORY_PRESETS.map((color, index): GuideCategory => ({ id: `c${index}`, name: `C${index}`, color }))
      expect(nextGuideCategoryColor(documentWith({ guideCategories: everyPreset }))).toBe(GUIDE_CATEGORY_PRESETS[0])
   })
})
