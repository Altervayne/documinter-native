import { describe, it, expect } from 'vitest'

import { translations, type T } from '../i18n'
import { CATALOG_CATEGORIES } from '../blockCatalog'
import {
   DOCUMINT_CATALOG_CATEGORIES, DOCUMINT_CATALOG_ENTRIES, documintCardDescription, documintCardName, filterDocumintCatalog,
} from './entries'

const en: T = translations.en
const fr: T = translations.fr

function types(filter: Parameters<typeof filterDocumintCatalog>[0], t: T = en): string[] {
   return filterDocumintCatalog(filter, t).map(entry => entry.type)
}

describe('the Documint block catalog', () => {
   it('lists the 15 types category by category and never Heading 2', () => {
      expect(DOCUMINT_CATALOG_ENTRIES.map(entry => entry.type)).toEqual([
         'p', 'h3', 'h4', 'callout', 'quote', 'list', 'checklist', 'container', 'hr', 'image', 'table', 'graph', 'diagram', 'code', 'math',
      ])
      expect(DOCUMINT_CATALOG_ENTRIES.map(entry => entry.type as string)).not.toContain('h2')
   })

   it('groups the cards in the chip order, with no Shapes', () => {
      expect(DOCUMINT_CATALOG_CATEGORIES).toEqual(CATALOG_CATEGORIES.filter(category => category !== 'shapes'))
      expect(types({ category: 'text', query: '' })).toEqual(['p', 'h3', 'h4', 'callout', 'quote', 'list', 'checklist'])
      expect(types({ category: 'layout', query: '' })).toEqual(['container', 'hr'])
      expect(types({ category: 'media', query: '' })).toEqual(['image', 'table', 'graph', 'diagram'])
      expect(types({ category: 'advanced', query: '' })).toEqual(['code', 'math'])
      expect(types({ category: 'shapes', query: '' })).toEqual([])
   })

   it('gives every card a name and a one-line description in both languages', () => {
      for (const entry of DOCUMINT_CATALOG_ENTRIES) {
         for (const t of [en, fr]) {
            expect(documintCardName(entry.type, t)).not.toBe('')
            expect(documintCardDescription(entry.type, t)).not.toBe('')
         }
      }
   })

   it('matches a query against the name or the description', () => {
      expect(types({ category: 'all', query: 'tab' })).toEqual(['table'])
      expect(types({ category: 'all', query: 'tick' })).toEqual(['checklist'])
      expect(types({ category: 'all', query: '/math' })).toEqual(['math'])
      expect(types({ category: 'media', query: 'paragraph' })).toEqual([])
   })

   it('folds accents, so a French query without them still matches', () => {
      expect(types({ category: 'all', query: 'equation' }, fr)).toEqual(['math'])
      expect(types({ category: 'all', query: 'encadre' }, fr)).toEqual(['callout'])
      expect(types({ category: 'all', query: 'ÉQUATION' }, fr)).toEqual(['math'])
   })

   it('offers no match for a query nothing holds', () => {
      expect(types({ category: 'all', query: 'gantt' })).toEqual([])
   })
})
