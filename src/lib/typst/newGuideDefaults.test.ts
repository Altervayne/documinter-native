import { describe, expect, it } from 'vitest'

import { flowDocument, testMaster } from './emitTestDocuments'
import { categoryField, defaultNewGuide, newGuideAtCenter, newGuideCategory } from './newGuideDefaults'
import type { GuideCategory, TypstDocument } from './model/types'

// A document with two templates and two categories, "Columns" and "Letter head".

const COLUMNS: GuideCategory = { id: 'columns', name: 'Columns', color: '#be185d' }
const LETTER: GuideCategory = { id: 'letter', name: 'Letter head', color: '#c2410c' }

function documentWith(extra: Partial<TypstDocument> = {}): TypstDocument {
   return { ...flowDocument([], { masters: [testMaster({ id: 'letterhead' }), testMaster({ id: 'cover' })] }), guideCategories: [COLUMNS, LETTER], ...extra }
}

describe('the category a new guide goes to', () => {
   it('is the last one used, and Uncategorized before any', () => {
      expect(newGuideCategory(documentWith(), 'columns')).toMatchObject({ id: 'columns', color: '#be185d' })
      expect(newGuideCategory(documentWith(), null)).toMatchObject({ id: null, name: null })
   })

   it('falls back to Uncategorized when the last one used is locked or gone', () => {
      expect(newGuideCategory(documentWith({ guideCategories: [{ ...COLUMNS, locked: true }, LETTER] }), 'columns').id).toBeNull()
      expect(newGuideCategory(documentWith(), 'deleted').id).toBeNull()
   })

   it('keeps a hidden one, which the caller shows again', () => {
      expect(newGuideCategory(documentWith({ guideCategories: [{ ...COLUMNS, hidden: true }] }), 'columns')).toMatchObject({ id: 'columns', isShown: false })
   })

   it('is stored on the guide only when it is not Uncategorized', () => {
      expect(categoryField({ id: 'columns' })).toEqual({ category: 'columns' })
      expect(categoryField({ id: null })).toEqual({})
   })
})

describe('what the New guide window opens on', () => {
   it('opens on the template asked for, the first when none is named or it is gone', () => {
      const document = documentWith()
      expect(defaultNewGuide(document, { ...newGuideAtCenter('cover') }, null).master.id).toBe('cover')
      expect(defaultNewGuide(document, newGuideAtCenter(null), null).master.id).toBe('letterhead')
      expect(defaultNewGuide(document, newGuideAtCenter('deleted'), null).master.id).toBe('letterhead')
   })

   it('opens without a pressed point on a vertical guide at 50 %', () => {
      expect(newGuideAtCenter(null)).toEqual({ axis: 'vertical', at: { unit: 'percent', value: 50 }, masterId: null })
   })

   it('keeps the guide asked for, in the last category used', () => {
      const opened = defaultNewGuide(documentWith(), { axis: 'horizontal', at: { unit: 'mm', value: 138 }, masterId: 'cover' }, 'letter')
      expect([opened.axis, opened.at, opened.category.id]).toEqual(['horizontal', { unit: 'mm', value: 138 }, 'letter'])
   })
})
