import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { CATALOG_CATEGORIES, catalogCategoryLabel, normalizedCatalogQuery } from '../blockCatalog'
import {
   CATALOG_ENTRIES, SHAPE_CARD_KINDS, blockKindLabel, catalogDescription, filterCatalog, isActionCardKind, isInsertingEntry, isOfferedAt, kindOfNode,
   nodeDisplayName, nodeKindLabel,
} from './blockKinds'
import { buildTypstFixture } from './model/fixtures'
import { findNode } from './model/nodeIndex'
import { newShape } from './shapeDefaults'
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

   it('never offers the Raw Typst card at Focused or Standard', () => {
      for (const density of ['focused', 'standard'] as const) {
         expect(kinds(filterCatalog({ density, category: 'all', query: 'raw' }, en))).not.toContain('raw')
         expect(kinds(filterCatalog({ density, category: 'advanced', query: '' }, en))).not.toContain('raw')
      }
   })

   it('offers the everyday blocks alone at the Focused density', () => {
      expect(kinds(filterCatalog({ density: 'focused', category: 'all', query: '' }, en)))
         .toEqual(['paragraph', 'heading', 'quote', 'callout', 'list', 'checklist', 'image', 'table'])
   })

   it('offers 8 blocks at the Focused density, 29 at the Standard and 30 in Pro', () => {
      const count = (density: 'focused' | 'standard' | 'pro') => filterCatalog({ density, category: 'all', query: '' }, en).length
      expect([count('focused'), count('standard'), count('pro')]).toEqual([8, 29, 30])
   })

   it('finds the quote by its name and its description, in both languages', () => {
      expect(kinds(filterCatalog({ density: 'focused', category: 'all', query: 'quote' }, en))).toEqual(['quote'])
      expect(kinds(filterCatalog({ density: 'focused', category: 'all', query: 'citation' }, fr))).toEqual(['quote'])
   })

   it('keeps one category, in catalog order', () => {
      expect(kinds(filterCatalog({ density: 'standard', category: 'layout', query: '' }, en)))
         .toEqual(['contents', 'grid-row', 'columns', 'repeat', 'placed', 'page-break', 'divider', 'page-number'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'text', query: '' }, en)))
         .toEqual(['paragraph', 'heading', 'quote', 'callout', 'list', 'checklist', 'slot'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'shapes', query: '' }, en)))
         .toEqual(['rectangle', 'ellipse', 'line', 'polygon', 'star', 'path', 'library'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'advanced', query: '' }, en))).toEqual(['math', 'code'])
   })

   it('lists the Shapes category after Media and before Advanced', () => {
      expect(CATALOG_CATEGORIES).toEqual(['text', 'layout', 'media', 'shapes', 'advanced'])
      expect(catalogCategoryLabel('shapes', en)).toBe('Shapes')
      expect(catalogCategoryLabel('shapes', fr)).toBe('Formes')
   })

   it('names and describes every Shapes card in both languages, French with its accents', () => {
      expect(SHAPE_CARD_KINDS.map(kind => blockKindLabel(kind, fr))).toEqual(['Rectangle', 'Ellipse', 'Ligne', 'Polygone', '\u00c9toile'])
      expect(SHAPE_CARD_KINDS.map(kind => catalogDescription(kind, fr))).toEqual([
         'Bandeau, panneau ou cadre', 'Cercle ou ovale', 'Ligne libre, \u00e0 tout angle', 'Trois c\u00f4t\u00e9s ou plus', 'Sceau, \u00e9clat ou badge',
      ])
      expect(SHAPE_CARD_KINDS.map(kind => blockKindLabel(kind, en))).toEqual(['Rectangle', 'Ellipse', 'Line', 'Polygon', 'Star'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'etoile' }, fr))).toEqual(['star', 'library'])
   })

   it('lists the Path card after the shape cards, an action card that inserts nothing', () => {
      const path = CATALOG_ENTRIES.find(entry => entry.kind === 'path')
      expect(path).toEqual({ kind: 'path', category: 'shapes', density: 'standard' })
      expect(CATALOG_ENTRIES.filter(isInsertingEntry).map(entry => entry.kind)).not.toContain('path')
      expect(isActionCardKind('path')).toBe(true)
      expect(CATALOG_ENTRIES.filter(entry => isActionCardKind(entry.kind)).map(entry => entry.kind)).toEqual(['path', 'library'])
      expect([blockKindLabel('path', en), catalogDescription('path', en)]).toEqual(['Path', 'Draw with the pen'])
      expect([blockKindLabel('path', fr), catalogDescription('path', fr)]).toEqual(['Tracé', 'Dessiner à la plume'])
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'plume' }, fr))).toEqual(['path'])
   })

   it('lists the Library card last among the Shapes cards, an action card named in both languages', () => {
      expect(CATALOG_ENTRIES.find(entry => entry.kind === 'library')).toEqual({ kind: 'library', category: 'shapes', density: 'standard' })
      expect(CATALOG_ENTRIES.filter(isInsertingEntry).map(entry => entry.kind)).not.toContain('library')
      expect(isActionCardKind('library')).toBe(true)
      expect([blockKindLabel('library', en), catalogDescription('library', en)]).toEqual(['Shape library', '16 presets: polygons, stars and paths'])
      expect([blockKindLabel('library', fr), catalogDescription('library', fr)]).toEqual(['Bibliothèque de formes', '16 formes : polygones, étoiles et tracés'])
   })

   it('searches names and descriptions, case and accents aside, the leading slash dropped', () => {
      expect(kinds(filterCatalog({ density: 'standard', category: 'all', query: 'SIDE' }, en))).toEqual(['grid-row', 'polygon'])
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

   it('reads a shape item as the shape it draws, and names it so in the chrome', () => {
      const document = buildTypstFixture()
      const item = findNode(document, 'placed')?.node
      if (item?.kind !== 'placed') throw new Error('the fixture has a flow item')
      for (const kind of SHAPE_CARD_KINDS) {
         const shape = newShape(kind)
         const node = { ...item, body: [], shape }
         expect(kindOfNode(node), kind).toBe(kind)
         expect(nodeKindLabel(node, true, en), kind).toBe(blockKindLabel(kind, en))
      }
      expect(nodeKindLabel(item, true, en)).toBe('Page item')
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

describe('what each density level offers', () => {
   it('offers a kind at its own level and every level above', () => {
      expect(isOfferedAt('paragraph', 'focused')).toBe(true)
      expect(isOfferedAt('slot', 'focused')).toBe(false)
      expect(isOfferedAt('slot', 'standard')).toBe(true)
      expect(isOfferedAt('raw', 'focused')).toBe(false)
      expect(isOfferedAt('raw', 'standard')).toBe(false)
      expect(isOfferedAt('raw', 'pro')).toBe(true)
   })

   it('offers no layout, shapes or advanced category in Focused, and every category from Standard', () => {
      const categories = (density: 'focused' | 'standard' | 'pro') => [...new Set(filterCatalog({ density, category: 'all', query: '' }, en).map(entry => entry.category))]
      expect(categories('focused')).toEqual(['text', 'media'])
      expect(categories('standard')).toEqual(['text', 'layout', 'media', 'shapes', 'advanced'])
      expect(categories('pro')).toEqual(categories('standard'))
   })
})
