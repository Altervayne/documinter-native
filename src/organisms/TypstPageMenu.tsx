/*
 * The menu of the Typst page where no node is (pageMenuEntries.tsx): empty page space, or the canvas around the
 * pages. Insert here lands a kind where a catalog card dropped at the right-click's point lands, read again when the
 * kind is chosen, selected, holding its mark until the page shows it, one undo step. Paste lands where a card of the
 * clipboard's kind of block would (clipboard/pagePlace.ts). The Document menu, Page view and
 * Highlight data fields are the header's own (the shell's menus).
 */

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstShell, useTypstShellMenus } from '../contexts/typstShell'
import { usePasteMenu } from '../hooks/usePasteMenu'
import { useTypstClipboard } from '../hooks/useTypstClipboard'
import { useTypstInsertion } from '../hooks/useTypstInsertion'

// -- Lib Imports --
import { placeOfDrop } from '../lib/typst/catalogDropTarget'
import { pagePastePlace } from '../lib/typst/clipboard/pagePlace'
import { pageMenuEntries } from '../lib/typst/pageMenuEntries'
import { anchorRectOfDrop, findCanvas, holdOfDrop } from './TypstBlocksPanel/canvasGeometry'
import { catalogDropAt, isRefusedCardDrop } from './TypstBlocksPanel/useCatalogCardDrag'

// -- Component Imports --
import { ContextMenu } from '../molecules/ContextMenu'

// -- Type Imports --
import type { CatalogBlockKind } from '../lib/typst/blockKinds'
import type { CatalogDropTarget } from '../lib/typst/catalogDropTarget'
import type { GuideAxis } from '../lib/typst/guideGesture'
import type { PageMenuPlace } from '../lib/typst/pageMenuEntries'

// #########
// # TYPES #
// #########

/** The page menu as it was asked for: where, the point, and where each kind would land there when it opened. */
export interface PageMenuRequest {
   place: PageMenuPlace
   /** Where the menu opens and Insert here lands, in viewport coordinates. */
   point: { x: number; y: number }
   drops: ReadonlyMap<CatalogBlockKind, CatalogDropTarget | null>
   /** Opened from the keys (Shift+F10, the Menu key): the first row takes the focus. */
   keyboard?: boolean
}

interface TypstPageMenuProps {
   request:     PageMenuRequest
   onClose:     () => void
   /** The percent the page is shown at, for the zoom's level. */
   zoomPercent: number | null
   /** A new guide at a point of the page, as a ruler drag released there lands. */
   onAddGuide:  (axis: GuideAxis, clientX: number, clientY: number) => void
}

// #############
// # COMPONENT #
// #############

export function TypstPageMenu({ request, onClose, zoomPercent, onAddGuide }: TypstPageMenuProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const shell = useTypstShell()
   const menus = useTypstShellMenus()
   const chips = useFieldChips()
   const { showToast } = useToast()
   const insert = useTypstInsertion()
   const clipboard = useTypstClipboard()
   const { x, y } = request.point
   // Where Paste lands is held as "before node X" or the end of the flow, so it survives the wait on the clipboard.
   const pasteMenu = usePasteMenu(payload => pagePastePlace(editing.document, payload, kind => request.drops.get(kind) ?? null))

   function insertHere(kind: CatalogBlockKind): void {
      const target = catalogDropAt(editing.document, editing.templateMode, kind, x, y, false)
      if (target === null) {
         if (isRefusedCardDrop(editing.document, kind, editing.templateMode, true)) showToast(t.typstPlacedDropNoAnchorWhy, { type: 'warning' })
         return
      }
      const canvas = findCanvas()
      insert(kind, placeOfDrop(target), anchorRectOfDrop(target), canvas === null ? null : holdOfDrop(canvas, target))
   }

   const entries = pageMenuEntries({
      t,
      document:         editing.document,
      templateMasterId: editing.templateMode,
      place:            request.place,
      dropOf:           kind => request.drops.get(kind) ?? null,
      paste:            pasteMenu.availability,
      pageView:       menus?.pageView ?? null,
      zoomPercent,
      highlight:        chips?.hasFields === true ? menus?.highlightDataFields ?? null : null,
      lastGuideCategory: editing.lastGuideCategory,
      documentMenu:     menus?.documentMenu ?? null,
      commands:         {
         insertHere,
         paste:         () => { if (pasteMenu.place !== null) clipboard.paste(pasteMenu.place) },
         revealCatalog: () => shell?.requestCatalogSearch(),
         addGuide:      axis => onAddGuide(axis, x, y),
         leaveTemplate: editing.leaveTemplate,
      },
   })
   return <ContextMenu position={request.point} entries={entries} onClose={onClose} focusFirst={request.keyboard === true} />
}
