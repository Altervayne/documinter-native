// -- Icon Imports --
import { ChevronDown, TriangleAlert } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../../lib/clsx'
import { errorArea, formatReport, logHeadline, logRowTime, messageText } from '../../../lib/errors'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { CopyDetailsButton } from '../../../molecules/errors/CopyDetailsButton'
import { ErrorMessageBox } from '../../../molecules/errors/ErrorMessageBox'

// -- Type Imports --
import type { ErrorArea, ErrorEntry } from '../../../lib/errors'
import type { T } from '../../../lib/i18n'

// #########
// # TYPES #
// #########

interface ErrorLogEntryRowProps {
   entry:          ErrorEntry
   earlierSession: boolean
   open:           boolean
   onToggle:       () => void
}

const AREA_LABELS: Record<ErrorArea, keyof T> = {
   binder: 'areaBinder',
   panel:  'areaPanel',
   export: 'areaExport',
   page:   'areaPage',
}

// #############
// # COMPONENT #
// #############

/** One entry of the log: the first sentence the writer saw, the real message, the repeat count, the area
 *  and the time. Opened, it shows the exact text Copy writes, so nothing hidden leaves with it. */
export function ErrorLogEntryRow({ entry, earlierSession, open, onToggle }: ErrorLogEntryRowProps) {
   const { t, lang } = useLang()
   const area = errorArea(entry)
   const message = messageText(entry)
   return (
      <div className="border-t border-border first:border-t-0">
         <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className={clsx(
               'grid w-full grid-cols-[14px_1fr_auto] items-start gap-x-2 gap-y-0.5 px-3 py-2 text-left transition-colors cursor-pointer',
               open ? 'bg-hover' : 'hover:bg-hover',
            )}
         >
            <TriangleAlert size={13} className="mt-0.5 text-red" />
            <span className="flex min-w-0 flex-col gap-0.5">
               <span className="truncate text-xs leading-4 font-medium text-text">{logHeadline(entry, t)}</span>
               <span className="truncate font-mono text-[11px] leading-[15px] text-muted">{message}</span>
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[10.5px] leading-4 text-muted">
               {entry.count > 1 && (
                  <span className="rounded px-[5px] font-mono text-[10px] leading-4 text-red bg-red/14">
                     {t.errorTimes.replace('{count}', String(entry.count))}
                  </span>
               )}
               {area !== null && (
                  <span className="rounded border border-border px-[5px] font-sans text-[10px] leading-[14px]">{t[AREA_LABELS[area]]}</span>
               )}
               <span>{logRowTime(entry, earlierSession, lang)}</span>
               <ChevronDown size={12} className={clsx('transition-transform duration-150', open && 'rotate-180')} />
            </span>
         </button>
         {open && (
            <div className="flex flex-col gap-2 pb-3 pl-[34px] pr-3">
               <ErrorMessageBox text={formatReport(entry)} tall />
               <div className="flex gap-1.5">
                  <CopyDetailsButton text={() => formatReport(entry)} label={t.logCopy} look="sm" />
               </div>
            </div>
         )}
      </div>
   )
}
