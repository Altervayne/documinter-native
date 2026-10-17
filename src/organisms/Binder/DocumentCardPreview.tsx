import { DocumentMiniPreview } from '../../atoms/DocumentMiniPreview'
import type { DocMeta, PreviewSection } from '../../types'

interface DocumentCardPreviewProps {
   meta:            DocMeta
   previewSections: PreviewSection[]
   docTheme:        'light' | 'dark'
   docAccent:       string
}

/** The head of a card: a 176 px band holding a read-only DocumentMiniPreview (scaled `.doc-render`) of the top of
 *  the document. The page runs past the band's bottom edge, so it reads as the top of a page that continues, not as
 *  a small card with four rounded corners. No iframe. */
export function DocumentCardPreview({ meta, previewSections, docTheme, docAccent }: DocumentCardPreviewProps) {
   return (
      <div className="flex h-44 shrink-0 justify-center overflow-hidden border-b border-border bg-canvas px-3 pt-3">
         <div className="h-[188px] w-full max-w-[208px] shrink-0 shadow-sm">
            <DocumentMiniPreview
               meta={meta}
               previewSections={previewSections}
               docTheme={docTheme}
               docAccent={docAccent}
            />
         </div>
      </div>
   )
}
