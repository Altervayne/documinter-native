import type { BinderDocumentRecord } from '../../types'
import { useLang } from '../../contexts/LangContext'
import { KindMark } from '../../atoms/KindMark'
import { formatRelativeTime } from '../../lib/relativeTime'
import { cardPageCountLabel } from '../../lib/typst/cardPreview/pageCountLabel'

interface DocumentRowBodyProps {
   record:    BinderDocumentRecord
   /** "Currently editing" (the active tab) or "Open" (some other tab), as a small label before the date; null for neither. */
   badge?:    string | null
}

/** A document as one list row: the kind mark, the title, a Typst document's page count once its page is stored, and
 *  when it was last saved. */
export function DocumentRowBody({ record, badge = null }: DocumentRowBodyProps) {
   const { t, lang } = useLang()
   const pageCount = cardPageCountLabel(record, t)
   return (
      <>
         <KindMark kind={record.kind} press={record.press === true} tone="list" />
         <span className="min-w-0 flex-1 truncate">{record.meta.title || t.untitledDoc}</span>
         {badge !== null && (
            <span className="shrink-0 rounded-md bg-hover px-2 py-0.5 text-[0.6rem] font-mono font-semibold text-muted">{badge}</span>
         )}
         {pageCount !== null && <span className="shrink-0 text-[11.5px] text-muted">{pageCount}</span>}
         <span className="w-[120px] shrink-0 truncate text-[11.5px] text-muted">{formatRelativeTime(record.updatedAt, lang)}</span>
      </>
   )
}
