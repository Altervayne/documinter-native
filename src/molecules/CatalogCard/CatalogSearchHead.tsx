// -- React Imports --
import type { Ref } from 'react'

// -- Icon Imports --
import { Search } from 'lucide-react'

// -- Type Imports --
import type { CatalogCategory } from '../../lib/blockCatalog'

// -- Lib / Context Imports --
import { catalogCategoryLabel } from '../../lib/blockCatalog'
import { useLang } from '../../contexts/LangContext'

interface CatalogSearchHeadProps {
   search:          string
   onSearch:        (search: string) => void
   searchRef?:      Ref<HTMLInputElement>
   /** The chips offered, All first. */
   categories:      readonly (CatalogCategory | 'all')[]
   shownCategory:   CatalogCategory | 'all'
   onCategory:      (category: CatalogCategory | 'all') => void
}

/** The head of a block catalog: the search field and the category chips. It stays put while the cards scroll. */
export function CatalogSearchHead({ search, onSearch, searchRef, categories, shownCategory, onCategory }: CatalogSearchHeadProps) {
   const { t } = useLang()
   return (
      <div className="flex shrink-0 flex-col gap-2 border-b border-border bg-panel-head px-2 pb-[9px] pt-2">
         <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-control px-[11px] text-muted focus-within:border-accent-fill/60">
            <Search size={15} className="shrink-0" />
            <input
               ref={searchRef}
               type="text"
               value={search}
               onChange={event => onSearch(event.target.value)}
               placeholder={t.typstCatalogSearch}
               aria-label={t.typstCatalogSearchLabel}
               autoComplete="off"
               spellCheck={false}
               className="min-w-0 flex-1 border-0 bg-transparent text-[13px] leading-[18px] text-text outline-none placeholder:text-faint"
            />
         </label>
         <div role="group" aria-label={t.typstCatalogCategories} className="flex flex-wrap gap-[5px]">
            {categories.map(candidate => {
               const isSelected = candidate === shownCategory
               return (
                  <button
                     key={candidate}
                     type="button"
                     aria-pressed={isSelected}
                     onClick={() => onCategory(candidate)}
                     className={`h-[26px] whitespace-nowrap rounded-full border px-[9px] text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                           ? 'border-[color-mix(in_srgb,var(--color-text)_24%,var(--color-panel-head))] bg-[color-mix(in_srgb,var(--color-text)_13%,var(--color-panel-head))] text-text'
                           : 'border-border text-muted hover:border-faint hover:text-text'
                     }`}
                  >
                     {catalogCategoryLabel(candidate, t)}
                  </button>
               )
            })}
         </div>
      </div>
   )
}
