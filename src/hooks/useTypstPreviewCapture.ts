// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'

// -- Lib Imports --
import { previewCaptureRequestOf } from '../lib/typst/cardPreview/cardPreview'
import { previewWriterFor, type PreviewStore } from '../lib/typst/cardPreview/previewWriter'
import { savedTypstContentOf } from '../lib/typst/cardPreview/savedTypstContent'

// -- Type Imports --
import type { SaveStatus } from '../types'
import type { TypstPreviewResult } from '../lib/typst/compilePreview'
import type { TypstDocument } from '../lib/typst/model/types'

/** The tab whose page one is captured, as the canvas editor shows it. */
export interface PreviewCaptureTab {
   documentId:      string | null
   syncedUpdatedAt: string | null
   saveStatus:      SaveStatus
   typst:           TypstDocument
   title:           string
}

/** The settled compile the capture reads. */
export interface PreviewCaptureCompile {
   result:         TypstPreviewResult | null
   resultDocument: TypstDocument | null
   resultTitle:    string | null
}

/**
 * Stores page one of a saved Typst document from the compile the canvas already runs, for its Binder card. Looked at
 * when a compile settles or the tab's save state moves, never per key: an edited tab is dirty and asks nothing. Writes
 * only the preview cache, never the document. A null `store` (no Binder) captures nothing.
 */
export function useTypstPreviewCapture(compile: PreviewCaptureCompile, tab: PreviewCaptureTab, store: PreviewStore | null): void {
   const { result, resultDocument, resultTitle } = compile
   const { documentId, syncedUpdatedAt, saveStatus } = tab
   // The compile and disk version last handed over, so a save state that moves on alone (saved fading to clean)
   // asks nothing again.
   const askedRef = useRef<{ result: TypstPreviewResult; documentId: string; forUpdatedAt: string } | null>(null)

   const contentOf = useEffectEvent(() => ({ typst: tab.typst, title: tab.title }))

   useEffect(() => {
      if (store === null || documentId === null) return
      const request = previewCaptureRequestOf({
         documentId, syncedUpdatedAt, saveStatus, result, resultDocument, resultTitle,
         ...contentOf(),
         saved: savedTypstContentOf(documentId),
      })
      if (request === null || result === null) return
      const asked = askedRef.current
      if (asked !== null && asked.result === result && asked.documentId === documentId && asked.forUpdatedAt === request.forUpdatedAt) return
      askedRef.current = { result, documentId, forUpdatedAt: request.forUpdatedAt }
      void previewWriterFor(store).capture(request)
   }, [store, documentId, syncedUpdatedAt, saveStatus, result, resultDocument, resultTitle])
}
