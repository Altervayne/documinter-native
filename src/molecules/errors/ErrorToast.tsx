// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { ChevronDown, ScrollText } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import {
   firstSeenClock, formatReport, lastSeenClock, messageText, openErrorLog, operationName,
} from '../../lib/errors'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { CopyDetailsButton } from './CopyDetailsButton'
import { ErrorMessageBox } from './ErrorMessageBox'

// -- Type Imports --
import type { ErrorToastData, ToastEntry } from '../../contexts/ToastContext'

// #########
// # TYPES #
// #########

interface ErrorToastProps {
   toast:     ToastEntry & { error: ErrorToastData }
   onDismiss: (id: string) => void
   onHold:    (id: string, hovered: boolean) => void
   onPin:     (id: string) => void
}

// #############
// # COMPONENT #
// #############

/** The error variant of the toast: same corner and card, the red edge, what failed in the writer's words,
 *  then the real message on one line. Details opens the facts in place and pins the toast; Copy details
 *  copies the full report; Try again shows only when the caller passed a retry. */
export function ErrorToast({ toast, onDismiss, onHold, onPin }: ErrorToastProps) {
   const { t } = useLang()
   const [expanded, setExpanded] = useState(false)
   const { entry, retry } = toast.error
   const message = messageText(entry)
   const whatFailed = operationName(entry, t)

   function handleDetails(): void {
      if (!expanded) onPin(toast.id)
      setExpanded(wasExpanded => !wasExpanded)
   }

   function handleRetry(): void {
      onDismiss(toast.id)
      retry?.()
   }

   return (
      <div
         role="alert"
         onMouseEnter={() => onHold(toast.id, true)}
         onMouseLeave={() => onHold(toast.id, false)}
         className={clsx(
            'flex flex-col gap-2 px-3 py-2.5 rounded-lg border border-border bg-raised shadow-xl',
            'transition-all duration-200 ease-out',
            expanded ? 'w-[440px]' : 'w-[340px]',
            toast.exiting ? 'opacity-0 translate-x-3 pointer-events-none' : 'opacity-100 translate-x-0',
         )}
         style={{ borderLeft: '3px solid var(--color-red)' }}
      >
         <div className="flex items-start gap-2.5">
            <div className="flex-1 min-w-0">
               <div className="text-xs leading-snug font-medium text-text">
                  {toast.message}
                  {entry.count > 1 && (
                     <span className="ml-1.5 inline-block rounded px-[5px] align-[1px] font-mono text-[10px] leading-4 text-red bg-red/14">
                        {t.errorTimes.replace('{count}', String(entry.count))}
                     </span>
                  )}
               </div>
               {!expanded && (
                  <div className="mt-[3px] truncate font-mono text-[11px] leading-[1.45] text-muted" title={message}>
                     {message}
                  </div>
               )}
            </div>
            <button
               type="button"
               onClick={() => onDismiss(toast.id)}
               className="shrink-0 text-muted/50 hover:text-muted transition-colors cursor-pointer text-base leading-none"
               aria-label={t.updateDismiss}
            >
               {'\u00D7'}
            </button>
         </div>

         {expanded && (
            <div className="flex flex-col gap-2 pt-2 border-t border-border">
               <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1">
                  <dt className="font-mono text-[10px] leading-4 tracking-[.05em] uppercase text-muted">{t.errorWhatFailed}</dt>
                  <dd className="text-xs leading-4 text-text">{whatFailed}</dd>
                  <dt className="font-mono text-[10px] leading-4 tracking-[.05em] uppercase text-muted">{t.errorWhen}</dt>
                  <dd className="text-xs leading-4 text-text">
                     {lastSeenClock(entry)}
                     {entry.count > 1 && (
                        <span className="text-muted">
                           {' ('}{t.errorTimesSince.replace('{count}', String(entry.count)).replace('{time}', firstSeenClock(entry))}{')'}
                        </span>
                     )}
                  </dd>
                  <dt className="font-mono text-[10px] leading-4 tracking-[.05em] uppercase text-muted">{t.errorMessage}</dt>
                  <dd />
               </dl>
               <ErrorMessageBox text={message} />
               <p className="text-[11px] leading-[1.45] text-muted">{t.errorCopyHint}</p>
            </div>
         )}

         <div className="flex flex-wrap items-center gap-1.5">
            <button
               type="button"
               onClick={handleDetails}
               aria-expanded={expanded}
               className="-ml-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs leading-4 text-muted hover:text-text hover:bg-border/50 transition-colors cursor-pointer whitespace-nowrap"
            >
               <span>{t.errorDetails}</span>
               <ChevronDown size={12} className={clsx('transition-transform duration-150', expanded && 'rotate-180')} />
            </button>
            {expanded && (
               <>
                  <CopyDetailsButton text={() => formatReport(entry)} label={t.errorCopyDetails} look="toast" />
                  <button
                     type="button"
                     onClick={openErrorLog}
                     className="shrink-0 inline-flex items-center gap-[5px] rounded border border-border px-2.5 py-0.5 text-xs leading-4 font-medium text-muted hover:text-text transition-colors cursor-pointer whitespace-nowrap"
                  >
                     <ScrollText size={12} />
                     <span>{t.errorOpenLog}</span>
                  </button>
               </>
            )}
            {retry !== undefined && (
               <button
                  type="button"
                  onClick={handleRetry}
                  className="ml-auto shrink-0 text-accent border border-accent/40 rounded px-2.5 py-0.5 text-xs leading-4 font-medium hover:bg-accent/10 transition-colors cursor-pointer whitespace-nowrap"
               >
                  {t.errorTryAgain}
               </button>
            )}
         </div>
      </div>
   )
}
