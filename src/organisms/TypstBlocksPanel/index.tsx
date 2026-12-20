// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Icon Imports --
import { LayoutTemplate } from 'lucide-react'

// -- Type Imports --
import type { CatalogBlockKind } from '../../lib/typst/blockKinds'
import type { CatalogCategory } from '../../lib/blockCatalog'
import type { CatalogDropTarget } from '../../lib/typst/catalogDropTarget'
import type { InsertionPlace } from '../../lib/typst/catalogInsertion'
import type { InsertionHold } from '../../hooks/useTypstInsertion'

// -- Lib / Context / Hook Imports --
import { filterCatalog, isActionCardKind, isShapeCardKind, isTemplateOnlyKind } from '../../lib/typst/blockKinds'
import { CATALOG_CATEGORIES, catalogEmptyText, normalizedCatalogQuery } from '../../lib/blockCatalog'
import { shortcutText } from '../../lib/shortcuts/shortcutText'
import { placeOfDrop } from '../../lib/typst/catalogDropTarget'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditingActions, useTypstTabState } from '../../contexts/TypstEditingContext'
import { useTypstShell } from '../../contexts/typstShell'
import { useToast } from '../../contexts/ToastContext'
import { useTypstInsertion } from '../../hooks/useTypstInsertion'
import { insertionAfterLastInView } from '../../lib/typst/insertionGap'
import { useCatalogCardDrag } from './useCatalogCardDrag'
import { useStoredChoice } from '../../hooks/useStoredChoice'
import { BLOCKS_CATEGORY_CHOICE } from '../../lib/panelSettings'
import { anchorRectOfDrop, findCanvas, holdOfDrop, lastPageOf, readFlowBoxes, readTemplateClickDrop, shapeClickPlacement } from './canvasGeometry'

// -- Component Imports --
import { BlockCard } from './BlockCard'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'
import { CatalogDragOverlay } from './CatalogDragOverlay'
import { CatalogSearchHead } from '../../molecules/CatalogCard/CatalogSearchHead'

// #############
// # COMPONENT #
// #############

/** The Blocks dock panel of a Typst document: the block catalog. A search, category chips and a card per block
 *  type; a click (or Enter on a focused card) inserts after the selected block, or with nothing selected after the
 *  last block in view on the page, and a drag places the block between two flow blocks, or inside a grid cell or a
 *  placed item; a Placed item card lands where it is held, anchored to the block under it. While the page template
 *  is open every card goes into it: into its header or footer, or as an item of the page where it is held (a click,
 *  at the center of the page in view), and the Page number card, offered only then, joins them. The Path card inserts
 *  nothing and is never dragged: a click arms the pen, and a click while it is armed puts the pen away. The Library card
 *  opens the Shape library window, or brings it forward when it is open. The head stays put
 *  while the cards scroll; All blocks... in a node's Insert menu brings the panel forward with its search focused. */
export function TypstBlocksPanel() {
   const { t } = useLang()
   const editing = useTypstEditingActions()
   const tabState = useTypstTabState()
   const insert = useTypstInsertion()
   const { showToast } = useToast()
   const [search, setSearch] = useState('')
   const [category, setCategory] = useStoredChoice(BLOCKS_CATEGORY_CHOICE)
   const [lastInserted, setLastInserted] = useState<CatalogBlockKind | null>(null)
   const searchRef = useRef<HTMLInputElement>(null)

   // All blocks... in an Insert menu asks for the search, which this panel may only take once it is shown.
   const shell = useTypstShell()
   const isSearchRequested = shell?.catalogSearchRequested === true
   useEffect(() => {
      if (!isSearchRequested || searchRef.current === null) return
      searchRef.current.focus()
      searchRef.current.select()
      shell?.takeCatalogSearch()
   }, [isSearchRequested, shell])

   const templateMasterId = tabState.templateMode

   function handleDrop(kind: CatalogBlockKind, target: CatalogDropTarget): void {
      setLastInserted(kind)
      const canvas = findCanvas()
      insert(kind, placeOfDrop(target), anchorRectOfDrop(target), canvas === null ? null : holdOfDrop(canvas, target))
   }
   const cardDrag = useCatalogCardDrag(editing.readDocument, templateMasterId, handleDrop, () => showToast(t.typstPlacedDropNoAnchorWhy, { type: 'warning' }))

   /** Where a click inserts, and the page the new block lands on: after the selection, or with nothing selected
    *  after the last flow block in view; at the end of the flow when the page is not on screen. A Shapes card
    *  lands at the center of the page in view, as a page item behind the text. */
   function clickPlacement(kind: CatalogBlockKind): { place: InsertionPlace; hold: InsertionHold | null } | null {
      const canvas = findCanvas()
      const { selectedId } = tabState
      const document = editing.readDocument()
      if (isShapeCardKind(kind)) return canvas === null ? null : shapeClickPlacement(document, canvas, templateMasterId, kind)
      if (templateMasterId !== null) {
         const drop = canvas === null ? null : readTemplateClickDrop(document, canvas, templateMasterId)
         if (drop === null) return null
         return {
            place: { kind: 'pageItem', masterId: templateMasterId, itemId: crypto.randomUUID(), dx: drop.dx, dy: drop.dy },
            hold:  { page: drop.page, shape: { kind: 'outline', box: drop.framePt } },
         }
      }
      if (selectedId !== null) {
         const page = canvas === null ? null : lastPageOf(canvas, selectedId)
         return { place: { kind: 'after', nodeId: selectedId }, hold: page === null ? null : { page, shape: null } }
      }
      if (canvas === null) return { place: { kind: 'end' }, hold: null }
      const view = canvas.getBoundingClientRect()
      const spot = insertionAfterLastInView(readFlowBoxes(document, canvas, true), view.top, view.bottom)
      if (spot === null) return { place: { kind: 'end' }, hold: null }
      return { place: { kind: 'flowIndex', index: spot.index }, hold: { page: spot.page, shape: null } }
   }

   function handleCardClick(kind: CatalogBlockKind, card: HTMLElement): void {
      if (cardDrag.takeDragClick()) return
      const placement = clickPlacement(kind)
      if (placement === null) return
      setLastInserted(kind)
      insert(kind, placement.place, card.getBoundingClientRect(), placement.hold)
   }

   const isPenActive = tabState.pen === 'armed' || tabState.pen === 'drawing'

   /** An action card's click: the Path card arms the pen, or puts it away while it is armed. */
   function handleActionClick(): void {
      if (isPenActive) editing.disarmPen()
      else editing.armPen()
   }

   // A level offers fewer categories; a chosen one it does not offer reads as All until the level offers it again.
   const categories: (CatalogCategory | 'all')[] = ['all', ...CATALOG_CATEGORIES.filter(candidate =>
      filterCatalog({ density: tabState.density, category: candidate, query: '' }, t).length > 0)]
   const shownCategory = categories.includes(category) ? category : 'all'
   const entries = filterCatalog({ density: tabState.density, category: shownCategory, query: search }, t)

   return (
      <div data-catalog="" className="@container flex min-h-0 flex-1 flex-col">
         <CatalogSearchHead
            search={search}
            onSearch={setSearch}
            searchRef={searchRef}
            categories={categories}
            shownCategory={shownCategory}
            onCategory={setCategory}
         />

         <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {templateMasterId !== null && (
               <div className="mb-2">
                  <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstTemplateBlocksLead}</TypstPanelNote>
               </div>
            )}
            {entries.length === 0 ? (
               <div className="px-2 py-5 text-center text-xs text-muted">
                  {catalogEmptyText(normalizedCatalogQuery(search), shownCategory, t)}
               </div>
            ) : (
               <div className="grid grid-cols-1 gap-2 @min-[258px]:grid-cols-2">
                  {entries.map(entry => {
                     const { kind } = entry
                     if (isActionCardKind(kind) && kind === 'library') {
                        return (
                           <BlockCard
                              key={kind}
                              kind={kind}
                              variant={tabState.shapeLibrary === null ? 'default' : 'armed'}
                              onClick={() => editing.openShapeLibrary()}
                           />
                        )
                     }
                     if (isActionCardKind(kind)) {
                        return (
                           <BlockCard
                              key={kind}
                              kind={kind}
                              variant={isPenActive ? 'armed' : 'default'}
                              onClick={handleActionClick}
                              keyCap={shortcutText('penTool', t)}
                           />
                        )
                     }
                     return (
                        <BlockCard
                           key={kind}
                           kind={kind}
                           variant={cardDrag.drag?.kind === kind ? 'lifted' : lastInserted === kind ? 'selected' : 'default'}
                           onClick={card => handleCardClick(kind, card)}
                           onPointerDown={event => cardDrag.beginDrag(kind, event)}
                           disabledHint={templateMasterId === null && isTemplateOnlyKind(kind) ? t.typstCatalogPageNumberOff : undefined}
                        />
                     )
                  })}
               </div>
            )}
         </div>

         {cardDrag.drag !== null && <CatalogDragOverlay drag={cardDrag.drag} />}
      </div>
   )
}
