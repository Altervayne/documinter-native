import type { ReactNode, Ref } from 'react'
import { DocumentMiniPreview } from '../../atoms/DocumentMiniPreview'
import type { DocMeta, PreviewSection } from '../../types'

/** The 176 px band a card opens with, holding the top of a page that runs past its bottom edge. */
export function CardBandFrame({ children, frameRef }: { children: ReactNode; frameRef?: Ref<HTMLDivElement> }) {
   return (
      <div ref={frameRef} className="flex h-44 shrink-0 justify-center overflow-hidden border-b border-border bg-canvas px-3 pt-3">
         {children}
      </div>
   )
}

interface DocumentCardPreviewProps {
   meta:            DocMeta
   previewSections: PreviewSection[]
   docTheme:        'light' | 'dark'
   docAccent:       string
}

/** The head of a Documint card: a 176 px band holding a read-only DocumentMiniPreview (scaled `.doc-render`) of the top of
 *  the document. The page runs past the band's bottom edge, so it reads as the top of a page that continues, not as
 *  a small card with four rounded corners. No iframe. */
export function DocumentCardPreview({ meta, previewSections, docTheme, docAccent }: DocumentCardPreviewProps) {
   return (
      <CardBandFrame>
         <div className="h-[188px] w-full max-w-[208px] shrink-0 shadow-sm">
            <DocumentMiniPreview
               meta={meta}
               previewSections={previewSections}
               docTheme={docTheme}
               docAccent={docAccent}
            />
         </div>
      </CardBandFrame>
   )
}
