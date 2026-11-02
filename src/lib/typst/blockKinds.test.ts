import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { CATALOG_ENTRIES, filterCatalog, kindOfNode, nodeDisplayName, normalizedCatalogQuery } from './blockKinds'
import { buildTypstFixture } from './model/fixtures'
import { findNode } from './model/nodeIndex'
import { placeName } from './press/dataLabels'
import { nodeLabel } from './rules/ruleTargets'

const en = translations.en
const fr = translations.fr

function kinds(entries: { kind: string }[]): string[] {
   return entries.map(entry => entry.kind)
}

describe('the block catalog', () => {
   it('offers every block but Raw Typst at the Standard density, and Raw Typst only in Pro', () => {
      const standard = kinds(filterCatalog({ density: 'standard', category: 'all', query: '' }, en))
      expect(standard).not.toContain('raw')
      expect(standard).toHaveLength(CATALOG_ENTRIES.length - 1)
      expect(kinds(filterCatalog({ density: 'pro', category: 'all', query: '' }, en))).toContain('raw')
   })

   it('offers the everyday blocks alone at the Focused density', () => {
      expect(kinds(filterCatalog({ density: 'focused', category: 'all', query: '' }, en)))
         .toEqual(['paragraph', 'heading', 'quote', 'callout', 'list', 'checklist', 'image', 'table'])
   })

   it('offers 8 blocks at the Focused density, 21 at the Standard and 22 in Pro', () => {
      const count = (density: 'focused' | 'standard' | 'pro') => filterCatalog({ density, category: 'all', query: '' }, en).length
      expect([count('focused'), count('standard'), count('pro')]).toEqual([8, 21, 22])
   })

   it('finds the quote by its name and its description, in both languages', () => {
      expect(kinds(filterCatalog({ density: 'focused', category: 'all', query: 'quote' }, en))).toEqual(['quote'])
      expect(kinds(filterCatalog({ density: 'focused', category: 'all', query: 'citation' }, fr))).toEqual(['quote'])
   })

   it('keeps one category, in catalog order', () => {
      expect(kinds(filterCatalog({ density: 'standard', category: 'layout', query: '' }, en)))
         .toEqual(['grid-row', 'columns', 'repeat', 'placed', 'page-break', 'divider', 'page-number'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'text', query: '' }, en)))
         .toEqual(['paragraph', 'heading', 'quote', 'callout', 'list', 'checklist', 'slot'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'advanced', query: '' }, en))).toEqual(['math', 'code'])
   })

   it('searches names and descriptions, case and accents aside, the leading slash dropped', () => {
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'SIDE' }, en))).toEqual(['grid-row'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'flows' }, en))).toEqual(['columns'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'colonnes de texte' }, fr))).toEqual(['columns'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: '/table' }, en))).toEqual(['table'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'encadre' }, fr))).toEqual(['callout'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'media', query: 'paragraph' }, en))).toEqual([])
      expect(normalizedCatalogQuery('  /math ')).toBe('math')
   })
})

describe('the kind a node reads as', () => {
   it('maps every node to one kind', () => {
      const document = buildTypstFixture()
      const kindOf = (id: string) => kindOfNode(findNode(document, id)!.node)
      expect(kindOf('title')).toBe('title')
      expect(kindOf('heading')).toBe('heading')
      expect(kindOf('paragraph')).toBe('paragraph')
      expect(kindOf('grid')).toBe('grid-row')
      expect(kindOf('cell-image')).toBe('image')
      expect(kindOf('columns')).toBe('columns')
      expect(kindOf('placed')).toBe('placed')
      expect(kindOf('break')).toBe('page-break')
      expect(kindOf('raw')).toBe('raw')
      expect(kindOf('slot')).toBe('paragraph')
      expect(kindOf('header-page-number')).toBe('page-number')
   })
})

describe('a labelled placed item in the chrome', () => {
   it('goes by its label wherever a node is named: display name, place lists and rule targets', () => {
      const document = buildTypstFixture()
      const item = findNode(document, 'placed')?.node
      if (item?.kind !== 'placed') throw new Error('the fixture has a flow item')
      expect(nodeDisplayName(item, en, 40)).toBe('Placed item')
      expect(nodeLabel(item, en)).toBe('Placed item')
      const named = { ...item, label: 'Margin note' }
      expect(nodeDisplayName(named, en, 40)).toBe('Margin note')
      expect(nodeDisplayName(named, en, 6)).toBe('Margin')
      expect(placeName(named, fr)).toBe('Margin note')
      expect(nodeLabel(named, en)).toBe('Placed item "Margin note"')
   })
})
