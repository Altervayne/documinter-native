// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Eye } from 'lucide-react'

// -- Type Imports --
import type { CatalogCategory } from '../../lib/blockCatalog'
import type { ReadOnlyReason } from '../../lib/blockClipboard/menuState'
import type { DocumintCatalogType } from '../../lib/documintCatalog/entries'
import type { NewBlockPlace } from '../../lib/documintCatalog/clickPlace'

// -- Lib / Context / Hook Imports --
import { catalogEmptyText, normalizedCatalogQuery } from '../../lib/blockCatalog'
import { DOCUMINT_CATALOG_CATEGORIES, documintCardDescription, documintCardName, filterDocumintCatalog } from '../../lib/documintCatalog/entries'
import { BLOCKS_CATEGORY_CHOICE } from '../../lib/panelSettings'
import { useLang } from '../../contexts/LangContext'
import { useDocumentMutations } from '../../contexts/DocumentMutationsContext'
import { useDocumintCanvasBridge } from '../../contexts/DocumintCanvasBridge'
import { insertAtPlace, insertFromCard } from './cardClickInsert'
import { useDocumintCardDrag } from './useDocumintCardDrag'
import { useStoredChoice } from '../../hooks/useStoredChoice'

// -- Component Imports --
import { DocumintCardPreview } from './DocumintCardPreview'
import { DocumintCatalogDragOverlay } from './DocumintCatalogDragOverlay'
import { CatalogCard } from '../../molecules/CatalogCard/CatalogCard'
import { CatalogSearchHead } from '../../molecules/CatalogCard/CatalogSearchHead'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'

const CATEGORIES: (CatalogCategory | 'all')[] = ['all', ...DOCUMINT_CATALOG_CATEGORIES]

/** The Blocks dock panel of a Documint document: the block catalog. A search, category chips and a card per block
 *  type, the Typst catalog's look. A click on a card inserts its block and selects it, and a drag puts it between two
 *  blocks of the canvas, or at the end of a section or column; the card of the last block inserted keeps the selected
 *  look. On a read-only tab (preview, recovery copy) every card is disabled and one line
 *  gives the reason. The chosen category is shared with the Typst panel; one this catalog lacks reads as All. */
export function DocumintBlocksPanel({ readOnly }: { readOnly: ReadOnlyReason | null }) {
   const { t } = useLang()
   const [search, setSearch] = useState('')
   const [category, setCategory] = useStoredChoice(BLOCKS_CATEGORY_CHOICE)
   const [lastInserted, setLastInserted] = useState<DocumintCatalogType | null>(null)
   const mutations = useDocumentMutations()
   const canvasBridge = useDocumintCanvasBridge()
   const cardDrag = useDocumintCardDrag(canvasBridge, handleDrop)

   function handleCardClick(type: DocumintCatalogType): void {
      if (cardDrag.takeDragClick() || canvasBridge === null) return
      insertFromCard(canvasBridge, type, mutations.insertNewBlock, () => setLastInserted(type))
   }

   function handleDrop(type: DocumintCatalogType, place: NewBlockPlace): void {
      if (canvasBridge === null) return
      insertAtPlace(canvasBridge, place, type, mutations.insertNewBlock, () => setLastInserted(type))
   }

   const shownCategory = CATEGORIES.includes(category) ? category : 'all'
   const entries = filterDocumintCatalog({ category: shownCategory, query: search }, t)

   return (
      <div data-catalog="" className="@container flex min-h-0 flex-1 flex-col">
         <CatalogSearchHead
            search={search}
            onSearch={setSearch}
            categories={CATEGORIES}
            shownCategory={shownCategory}
            onCategory={setCategory}
         />

         <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {readOnly !== null && (
               <div className="mb-2">
                  <TypstPanelNote icon={<Eye size={13} />}>
                     {readOnly === 'preview' ? t.documintCatalogReadOnlyPreview : t.documintCatalogReadOnlyRecovery}
                  </TypstPanelNote>
               </div>
            )}
            {entries.length === 0 ? (
               <div className="px-2 py-5 text-center text-xs text-muted">
                  {catalogEmptyText(normalizedCatalogQuery(search), shownCategory, t)}
               </div>
            ) : (
               <div className="grid grid-cols-1 gap-2 @min-[258px]:grid-cols-2">
                  {entries.map(entry => {
                     const name = documintCardName(entry.type, t)
                     const description = documintCardDescription(entry.type, t)
                     return (
                        <CatalogCard
                           key={entry.type}
                           name={name}
                           description={description}
                           preview={<DocumintCardPreview type={entry.type} />}
                           variant={cardDrag.drag?.type === entry.type ? 'lifted' : lastInserted === entry.type ? 'selected' : 'default'}
                           onClick={() => handleCardClick(entry.type)}
                           onPointerDown={event => cardDrag.beginDrag(entry.type, event)}
                           title={t.documintCatalogCardHint.replace('{name}', name).replace('{description}', description)}
                           isDisabled={readOnly !== null}
                           keepsFocus
                        />
                     )
                  })}
               </div>
            )}
         </div>
         {cardDrag.drag !== null && <DocumintCatalogDragOverlay drag={cardDrag.drag} />}
      </div>
   )
}
