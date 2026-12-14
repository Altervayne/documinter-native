import type { BinderDocumentRecord } from '../../types'
import { useLang } from '../../contexts/LangContext'
import { KindMark } from '../../atoms/KindMark'
import { formatRelativeTime } from '../../lib/relativeTime'
import { cardPageCountLabel } from '../../lib/typst/cardPreview/pageCountLabel'

interface DocumentCardMetaProps {
   record: BinderDocumentRecord
}

/** The foot of a card, fed entirely from the light record: the kind mark and the title, then how many sections (a
 *  Typst document: pages, none until its page is stored) it holds and when it was last saved. */
export function DocumentCardMeta({ record }: DocumentCardMetaProps) {
   const { t, lang } = useLang()
   const { meta, sectionTitles, updatedAt } = record

   const sectionCount = sectionTitles.length
   const sectionLabel = sectionCount === 1 ? t.binderSectionOne : t.binderSectionMany
   const countLabel = record.kind === 'typst' ? cardPageCountLabel(record, t) : `${sectionCount} ${sectionLabel}`

   return (
      <div className="flex min-w-0 flex-col gap-[5px] px-[11px] pt-[9px] pb-2.5">
         <div className="flex min-w-0 items-center gap-[7px]">
            <KindMark kind={record.kind} press={record.press === true} tone="list" />
            <span className="min-w-0 truncate text-[13px] font-semibold leading-tight text-text">
               {meta.title || t.untitledDoc}
            </span>
         </div>
         <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
            {countLabel !== null && <span className="shrink-0">{countLabel}</span>}
            {countLabel !== null && <span className="shrink-0">&middot;</span>}
            <span className="truncate">{formatRelativeTime(updatedAt, lang)}</span>
         </div>
      </div>
   )
}
