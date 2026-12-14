import type { BinderDocumentRecord } from '../../types'
import { DocumentCardPreview } from './DocumentCardPreview'
import { TypstCardPreview } from './TypstCardPreview'

/** The head of a card, by kind: a Documint document draws its mini preview, a Typst document its stored page. The
 *  card and its drag clone both come through here, so the two cannot drift. */
export function DocumentCardBand({ record }: { record: BinderDocumentRecord }) {
   if (record.kind === 'typst') return <TypstCardPreview record={record} />
   return (
      <DocumentCardPreview
         meta={record.meta}
         previewSections={record.previewSections}
         docTheme={record.docTheme}
         docAccent={record.docAccent}
      />
   )
}
