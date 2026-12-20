// -- Type Imports --
import type { T } from './i18n'

// ###################
// # CATALOG HELPERS #
// ###################

/*
 * The parts of a block catalog that do not depend on the document kind: the category chips and the search text.
 * Both the Typst and the Documint Blocks panels read them.
 */

export type CatalogCategory = 'text' | 'layout' | 'media' | 'shapes' | 'advanced'

export const CATALOG_CATEGORIES: readonly CatalogCategory[] = ['text', 'layout', 'media', 'shapes', 'advanced']

export function catalogCategoryLabel(category: CatalogCategory | 'all', t: T): string {
   switch (category) {
      case 'all':      return t.typstCatalogAll
      case 'text':     return t.typstCatalogText
      case 'layout':   return t.typstCatalogLayout
      case 'media':    return t.typstCatalogMedia
      case 'shapes':   return t.typstCatalogShapes
      case 'advanced': return t.typstCatalogAdvanced
   }
}

/** Lower case with the accents stripped, so a query typed without accents still finds an accented name. */
export function foldForSearch(text: string): string {
   return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** The search text a query matches: a leading slash is the insert shortcut, not part of the query. */
export function normalizedCatalogQuery(query: string): string {
   return query.trim().replace(/^\//, '').trim()
}

/** What a card list says when nothing is offered: no match for the search, or nothing in the category. */
export function catalogEmptyText(query: string, category: CatalogCategory | 'all', t: T): string {
   const categoryLabel = catalogCategoryLabel(category, t)
   if (query === '') return t.typstCatalogNoneInCategory.replace('{category}', categoryLabel)
   const template = category === 'all' ? t.typstCatalogNoMatch : t.typstCatalogNoMatchIn
   return template.replace('{query}', query).replace('{category}', categoryLabel)
}
