// -- Type Imports --
import type { BlockType } from '../../types'
import type { CatalogCategory } from '../blockCatalog'
import type { T } from '../i18n'

// -- Utils Imports --
import { foldForSearch, normalizedCatalogQuery } from '../blockCatalog'

// ###########
// # ENTRIES #
// ###########

/** A block type the catalog offers: Heading 2 is the section title and is never one. */
export type DocumintCatalogType = Exclude<BlockType, 'h2'>

export interface DocumintCatalogEntry {
   type:     DocumintCatalogType
   category: CatalogCategory
}

/** The cards of a Documint document, category by category in the order of the chips. */
export const DOCUMINT_CATALOG_ENTRIES: readonly DocumintCatalogEntry[] = [
   { type: 'p',         category: 'text' },
   { type: 'h3',        category: 'text' },
   { type: 'h4',        category: 'text' },
   { type: 'callout',   category: 'text' },
   { type: 'quote',     category: 'text' },
   { type: 'list',      category: 'text' },
   { type: 'checklist', category: 'text' },
   { type: 'container', category: 'layout' },
   { type: 'hr',        category: 'layout' },
   { type: 'image',     category: 'media' },
   { type: 'table',     category: 'media' },
   { type: 'graph',     category: 'media' },
   { type: 'diagram',   category: 'media' },
   { type: 'code',      category: 'advanced' },
   { type: 'math',      category: 'advanced' },
]

/** The categories the Documint catalog has cards in, in chip order. */
export const DOCUMINT_CATALOG_CATEGORIES: readonly CatalogCategory[] = ['text', 'layout', 'media', 'advanced']

// #########
// # TEXTS #
// #########

export function documintCardName(type: DocumintCatalogType, t: T): string {
   switch (type) {
      case 'p':         return t.blockParagraph
      case 'h3':        return t.blockH3
      case 'h4':        return t.blockH4
      case 'callout':   return t.blockCallout
      case 'quote':     return t.blockQuote
      case 'list':      return t.blockList
      case 'checklist': return t.blockChecklist
      case 'container': return t.blockContainer
      case 'hr':        return t.blockHr
      case 'image':     return t.blockImage
      case 'table':     return t.blockTable
      case 'graph':     return t.blockGraph
      case 'diagram':   return t.blockDiagram
      case 'code':      return t.blockCode
      case 'math':      return t.blockMath
   }
}

/** The one line under a card's name, shorter than the picker's description. */
export function documintCardDescription(type: DocumintCatalogType, t: T): string {
   switch (type) {
      case 'p':         return t.documintCatalogParagraphInfo
      case 'h3':        return t.documintCatalogH3Info
      case 'h4':        return t.documintCatalogH4Info
      case 'callout':   return t.documintCatalogCalloutInfo
      case 'quote':     return t.documintCatalogQuoteInfo
      case 'list':      return t.documintCatalogListInfo
      case 'checklist': return t.documintCatalogChecklistInfo
      case 'container': return t.documintCatalogContainerInfo
      case 'hr':        return t.documintCatalogHrInfo
      case 'image':     return t.documintCatalogImageInfo
      case 'table':     return t.documintCatalogTableInfo
      case 'graph':     return t.documintCatalogGraphInfo
      case 'diagram':   return t.documintCatalogDiagramInfo
      case 'code':      return t.documintCatalogCodeInfo
      case 'math':      return t.documintCatalogMathInfo
   }
}

// ##########
// # FILTER #
// ##########

/** The entries in a category whose name or description holds the query, accents ignored. */
export function filterDocumintCatalog(filter: { category: CatalogCategory | 'all'; query: string }, t: T): DocumintCatalogEntry[] {
   const query = foldForSearch(normalizedCatalogQuery(filter.query))
   return DOCUMINT_CATALOG_ENTRIES.filter(entry => {
      if (filter.category !== 'all' && entry.category !== filter.category) return false
      if (query === '') return true
      return foldForSearch(`${documintCardName(entry.type, t)} ${documintCardDescription(entry.type, t)}`).includes(query)
   })
}
