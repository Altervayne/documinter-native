import type { BinderDocumentRecord } from '../../types'
import { cardPreviewOf } from '../../lib/typst/cardPreview/cardPreview'
import { useDocumentPreviewUrl } from '../../hooks/useDocumentPreviewUrl'
import { CardPageImage } from '../../molecules/CardPageImage'
import { CardBandFrame } from './DocumentCardPreview'

/** The head of a Typst card: the stored page one in the card's page box, blank paper while it loads, or a paper
 *  outline when nothing is stored for the current version of the file (never captured, kept with no image, stale,
 *  or unreadable). */
export function TypstCardPreview({ record }: { record: BinderDocumentRecord }) {
   const facts = cardPreviewOf(record)
   const { ref, status, url } = useDocumentPreviewUrl(record.id, facts)
   const isOutline = facts === undefined || status === 'missing'
   return (
      <CardBandFrame frameRef={ref}>
         <CardPageImage url={url} outline={isOutline} widthPt={facts?.widthPt} heightPt={facts?.heightPt} />
      </CardBandFrame>
   )
}
