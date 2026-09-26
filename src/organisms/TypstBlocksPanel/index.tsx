// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Search } from 'lucide-react'

// -- Type Imports --
import type { CatalogBlockKind, CatalogCategory } from '../../lib/typst/blockKinds'
import type { CatalogDropTarget } from '../../lib/typst/catalogDropTarget'
import type { InsertionPlace } from '../../lib/typst/catalogInsertion'
import type { InsertionHold } from '../../hooks/useTypstInsertion'
import type { T } from '../../lib/i18n'

// -- Lib / Context / Hook Imports --
import {
   CATALOG_CATEGORIES, catalogCategoryLabel, filterCatalog, normalizedCatalogQuery, type CatalogDensity,
} from '../../lib/typst/blockKinds'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstInsertion } from '../../hooks/useTypstInsertion'
import { insertionAfterLastInView } from '../../lib/typst/insertionGap'
import { useCatalogCardDrag } from './useCatalogCardDrag'
import { anchorRectOfDrop, findCanvas, holdOfDrop, lastPageOf, readFlowBoxes } from './canvasGeometry'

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
 *  type; a click (or Enter on a focused card) inserts after the selected block, or with nothing selected after the
 *  last block in view on the page, and a drag places the block between two flow blocks, or inside a grid cell or a
 *  placed item; a Placed item card lands where it is held, anchored to the block under it. The head stays put while
 *  the cards scroll. */
export function TypstBlocksPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const insert = useTypstInsertion()
   const [search, setSearch] = useState('')
   const [category, setCategory] = useState<CatalogCategory | 'all'>('all')
   const [lastInserted, setLastInserted] = useState<CatalogBlockKind | null>(null)

   function handleDrop(kind: CatalogBlockKind, target: CatalogDropTarget): void {
      setLastInserted(kind)
      const canvas = findCanvas()
      const place: InsertionPlace = target.kind === 'flow'
         ? { kind: 'flowIndex', index: target.gap.index }
         : target.kind === 'placed'
            ? { kind: 'anchored', anchorId: target.drop.anchorId, dx: target.drop.dx, dy: target.drop.dy }
            : { kind: 'body', parent: target.body.parent, index: target.index, replaces: target.line === null ? target.body.replaces : null }
      insert(kind, place, anchorRectOfDrop(target), canvas === null ? null : holdOfDrop(canvas, target))
   }
   const cardDrag = useCatalogCardDrag(editing.document, handleDrop)

   /** Where a click inserts, and the page the new block lands on: after the selection, or with nothing selected
    *  after the last flow block in view; at the end of the flow when the page is not on screen. */
   function clickPlacement(): { place: InsertionPlace; hold: InsertionHold | null } {
      const canvas = findCanvas()
      const { selectedId } = editing
      if (selectedId !== null) {
         const page = canvas === null ? null : lastPageOf(canvas, selectedId)
         return { place: { kind: 'after', nodeId: selectedId }, hold: page === null ? null : { page, shape: null } }
      }
      if (canvas === null) return { place: { kind: 'end' }, hold: null }
      const view = canvas.getBoundingClientRect()
      const spot = insertionAfterLastInView(readFlowBoxes(editing.document, canvas, true), view.top, view.bottom)
      if (spot === null) return { place: { kind: 'end' }, hold: null }
      return { place: { kind: 'flowIndex', index: spot.index }, hold: { page: spot.page, shape: null } }
   }

   function handleCardClick(kind: CatalogBlockKind, card: HTMLElement): void {
      if (cardDrag.takeDragClick()) return
      setLastInserted(kind)
      const { place, hold } = clickPlacement()
      insert(kind, place, card.getBoundingClientRect(), hold)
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
