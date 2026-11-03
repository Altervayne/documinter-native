// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Library Imports --
import { clsx } from '../../lib/clsx'

/** What a numbering level prints for its first item, as the page prints it; "no number" in italics when it prints none. */
export function NumberingResultChip({ text, title }: { text: string; title: string }) {
   const { t } = useLang()
   const isEmpty = text === ''
   return (
      <span
         data-level-result=""
         title={title}
         className={clsx(
            'max-w-[150px] shrink-0 truncate',
            isEmpty ? 'px-1 text-[11px] leading-4 italic text-faint' : 'rounded border border-border bg-control px-[7px] py-px font-mono text-[11.5px] leading-4 text-text',
         )}
      >
         {isEmpty ? t.typstTreeNumNoNumber : text}
      </span>
   )
}
