import { DocumentMiniPreview } from '../../atoms/DocumentMiniPreview'
import type { DocMeta, PreviewSection } from '../../types'

interface DocumentCardPreviewProps {
   meta:            DocMeta
   previewSections: PreviewSection[]
   docTheme:        'light' | 'dark'
   docAccent:       string
}

/** The head of a card: a 112 px band holding a read-only DocumentMiniPreview (scaled `.doc-render`) of the top of
 *  the document, drawn as a page in the middle of it. No iframe. */
export function DocumentCardPreview({ meta, previewSections, docTheme, docAccent }: DocumentCardPreviewProps) {
   return (
      <div className="flex h-28 shrink-0 justify-center overflow-hidden border-b border-border bg-canvas pt-3">
         <div className="h-full w-[136px] shadow-sm">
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
