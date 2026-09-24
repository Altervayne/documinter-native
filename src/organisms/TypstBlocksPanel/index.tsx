// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Search } from 'lucide-react'

// -- Type Imports --
import type { CatalogBlockKind, CatalogCategory } from '../../lib/typst/blockKinds'
import type { InsertionGap } from '../../lib/typst/insertionGap'
import type { T } from '../../lib/i18n'

// -- Lib / Context / Hook Imports --
import {
   CATALOG_CATEGORIES, catalogCategoryLabel, filterCatalog, normalizedCatalogQuery, type CatalogDensity,
} from '../../lib/typst/blockKinds'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstInsertion } from '../../hooks/useTypstInsertion'
import { useCatalogCardDrag } from './useCatalogCardDrag'

// -- Component Imports --
import { BlockCard } from './BlockCard'
import { CatalogDragOverlay } from './CatalogDragOverlay'

// -- Style Imports --
import './blockCardPreviews.css'

// #############
// # CONSTANTS #
// #############

// Density levels are not chosen yet, so the catalog offers the Standard set: every block but Raw Typst.
const DENSITY: CatalogDensity = 'standard'

// ###########
// # HELPERS #
// ###########

/** What the card list says when nothing is offered: no match for the search, or nothing in the category. */
function emptyListText(query: string, category: CatalogCategory | 'all', t: T): string {
   const categoryLabel = catalogCategoryLabel(category, t)
   if (query === '') return t.typstCatalogNoneInCategory.replace('{category}', categoryLabel)
   const template = category === 'all' ? t.typstCatalogNoMatch : t.typstCatalogNoMatchIn
   return template.replace('{query}', query).replace('{category}', categoryLabel)
}

// #############
// # COMPONENT #
// #############

/** The Blocks dock panel of a Typst document: the block catalog. A search, category chips and a card per block
 *  type; a click (or Enter on a focused card) inserts after the selected block, or at the end of the flow, and a
 *  drag places the block between two flow blocks on the page. The head stays put while the cards scroll. */
export function TypstBlocksPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const insert = useTypstInsertion()
   const [search, setSearch] = useState('')
   const [category, setCategory] = useState<CatalogCategory | 'all'>('all')
   const [lastInserted, setLastInserted] = useState<CatalogBlockKind | null>(null)

   function handleDrop(kind: CatalogBlockKind, gap: InsertionGap): void {
      setLastInserted(kind)
      insert(kind, { kind: 'flowIndex', index: gap.index }, new DOMRect(gap.left, gap.y, gap.right - gap.left, 0))
   }
   const cardDrag = useCatalogCardDrag(editing.document, handleDrop)

   function handleCardClick(kind: CatalogBlockKind, card: HTMLElement): void {
      if (cardDrag.takeDragClick()) return
      setLastInserted(kind)
      const place = editing.selectedId === null ? { kind: 'end' as const } : { kind: 'after' as const, nodeId: editing.selectedId }
      insert(kind, place, card.getBoundingClientRect())
   }

   const entries = filterCatalog({ density: DENSITY, category, query: search }, t)
   const categories: (CatalogCategory | 'all')[] = ['all', ...CATALOG_CATEGORIES]

   return (
      <div data-catalog="" className="@container flex min-h-0 flex-1 flex-col">
         <div className="flex shrink-0 flex-col gap-2 border-b border-border px-2 pb-[9px] pt-2">
            <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-el px-[11px] text-muted focus-within:border-accent/60">
               <Search size={15} className="shrink-0" />
               <input
                  type="text"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder={t.typstCatalogSearch}
                  aria-label={t.typstCatalogSearchLabel}
                  autoComplete="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 border-0 bg-transparent text-[13px] leading-[18px] text-text outline-none placeholder:text-muted/80"
               />
            </label>
            <div role="group" aria-label={t.typstCatalogCategories} className="flex flex-wrap gap-[5px]">
               {categories.map(candidate => {
                  const isSelected = candidate === category
                  return (
                     <button
                        key={candidate}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setCategory(candidate)}
                        className={`h-[26px] whitespace-nowrap rounded-full border px-[9px] text-xs font-medium transition-colors cursor-pointer ${
                           isSelected
                              ? 'border-[color-mix(in_srgb,var(--color-text)_24%,var(--color-bg))] bg-[color-mix(in_srgb,var(--color-text)_13%,var(--color-bg))] text-text'
                              : 'border-border text-muted hover:border-accent/55 hover:text-text'
                        }`}
                     >
                        {catalogCategoryLabel(candidate, t)}
                     </button>
                  )
               })}
            </div>
         </div>

         <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {entries.length === 0 ? (
               <div className="px-2 py-5 text-center text-xs text-muted/70">
                  {emptyListText(normalizedCatalogQuery(search), category, t)}
               </div>
            ) : (
               <div className="grid grid-cols-1 gap-2 @min-[258px]:grid-cols-2">
                  {entries.map(entry => (
                     <BlockCard
                        key={entry.kind}
                        kind={entry.kind}
                        variant={cardDrag.drag?.kind === entry.kind ? 'lifted' : lastInserted === entry.kind ? 'selected' : 'default'}
                        onClick={card => handleCardClick(entry.kind, card)}
                        onPointerDown={event => cardDrag.beginDrag(entry.kind, event)}
                     />
                  ))}
               </div>
            )}
         </div>

         {cardDrag.drag !== null && <CatalogDragOverlay drag={cardDrag.drag} />}
      </div>
   )
}
