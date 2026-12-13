// -- React Imports --
import { useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

// -- Lib Imports --
import { paginateDocument, EMPTY_HEIGHTS, type DocumentPages, type MeasuredHeights } from '../lib/pageLayout'
import { reportError } from '../lib/errors'

// -- Type Imports --
import type { DocFormat } from '../lib/format'
import type { DocumentKind, Section } from '../types'

// #############
// # CONSTANTS #
// #############

// Empty layout for before the first measure and non-paged documents. paginateDocument with EMPTY_HEIGHTS
// yields the forced-break-only placeholder (zero heights never auto-break), so nothing overflows until the
// heights land.
const EMPTY_DOCUMENT_PAGES: DocumentPages = { pages: [], tooTallPageIds: new Set(), heights: EMPTY_HEIGHTS }

// #########
// # TYPES #
// #########

interface DocumentPagesInput {
   /** Whether the document is laid out on pages; otherwise it has none. */
   isPaged:  boolean
   /** Holds the last layout: a paragraph is typed (its length is not in the model until blur) or a block editor
    *  window is open (a reflow would remount the block and close the window). */
   isHeld:   boolean
   /** Changes with the active tab and the page kind: the heights and the held layout start over then. */
   resetKey: string
   sections: Section[]
   format:   DocFormat | undefined
   kind:     DocumentKind
}

interface DocumentPagesState {
   documentPages:     DocumentPages
   setMeasuredHeights: Dispatch<SetStateAction<MeasuredHeights>>
}

// ########
// # HOOK #
// ########

/** The document's ONE page layout, fed identically to the editor canvas, Pages panel, and Preview. Computed
 *  SYNCHRONOUSLY during render from (sections, format, measured heights) through the pure paginateDocument, the
 *  same pagination Save-as-PDF / HTML export runs, so all five surfaces match by construction. A render-phase
 *  computation with a ref cache (NOT useMemo): paginateDocument is pure arithmetic, so recomputing per render is
 *  free, and the ref keeps the layout a held render shows. The heights come from the offscreen measure pass, set
 *  through `setMeasuredHeights`; they reset DURING render (adjust-state-on-prop-change) when `resetKey` changes, so
 *  a new tab paginates from scratch until measured and never flashes the outgoing heights. */
export function useDocumentPages({ isPaged, isHeld, resetKey, sections, format, kind }: DocumentPagesInput): DocumentPagesState {
   const [measuredHeights, setMeasuredHeights] = useState<MeasuredHeights>(EMPTY_HEIGHTS)
   const lastResetKeyRef = useRef(resetKey)
   const lastDocumentPagesRef = useRef<DocumentPages>(EMPTY_DOCUMENT_PAGES)
   if (lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey
      setMeasuredHeights(EMPTY_HEIGHTS)
      lastDocumentPagesRef.current = EMPTY_DOCUMENT_PAGES
   }

   let documentPages: DocumentPages
   if (!isPaged) {
      documentPages = EMPTY_DOCUMENT_PAGES
   } else if (isHeld) {
      documentPages = lastDocumentPagesRef.current
   } else {
      try {
         documentPages = paginateDocument(sections, format, measuredHeights)
         lastDocumentPagesRef.current = documentPages
      } catch (error) {
         // App's own render sits above every surface boundary, so a layout that cannot be computed keeps the
         // last one instead of taking the whole app down. Reported after the render, never during it.
         queueMicrotask(() => reportError('pagination.paginate', error, { documentKind: kind, surface: 'workspace-pane' }, { kind: 'degraded' }))
         documentPages = lastDocumentPagesRef.current
      }
   }
   return { documentPages, setMeasuredHeights }
}
