// -- Icon Imports --
import { FileText, Library, Trash2 } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../../lib/clsx'
import { copyStandingText, discardConfirmText } from '../../../lib/recovery/recoveryText'
import { shortWhen } from '../../../lib/shortDate'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../../atoms/Button'

// -- Type Imports --
import type { CopyRow } from '../../../lib/recovery/recoveryView'

// #########
// # TYPES #
// #########

interface RecoveryCopyRowProps {
   row:             CopyRow
   /** The day times are said against. */
   now:             number
   confirming:      boolean
   onOpen:          () => void
   onOpenBinder:    ((path: string) => void) | null
   onAskDiscard:    () => void
   onCancelDiscard: () => void
   onDiscard:       () => void
}

// #############
// # COMPONENT #
// #############

/** One copy: its title, where it stands, when it was written, Open (or Open that Binder) and a bin that asks in
 *  the row before deleting. */
export function RecoveryCopyRow({ row, now, confirming, onOpen, onOpenBinder, onAskDiscard, onCancelDiscard, onDiscard }: RecoveryCopyRowProps) {
   const { t, lang } = useLang()
   const binder = row.binder
   return (
      <div className="border-t border-border first:border-t-0">
         <div className="grid grid-cols-[14px_1fr_auto] items-start gap-x-2 gap-y-0.5 px-3 py-[9px]">
            <FileText size={13} className="mt-0.5 text-muted" />
            <span className="flex min-w-0 flex-col gap-0.5">
               <span className="truncate text-xs leading-4 font-medium text-text">{row.title || t.untitledDoc}</span>
               <span className={clsx('text-[11.5px] leading-4', row.standing.state === 'gone' ? 'text-yellow' : 'text-muted')}>
                  {copyStandingText(row, t, lang, now)}
               </span>
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[10.5px] leading-4 text-muted">
               <span>{shortWhen(row.writtenAt, now, lang)}</span>
               {binder !== null ? (
                  <Button size="sm" variant="default" className="px-2 py-0.5" disabled={onOpenBinder === null} onClick={() => onOpenBinder?.(binder.path)}>
                     <Library size={12} />{t.recoveryOpenBinder}
                  </Button>
               ) : (
                  <Button size="sm" variant="default" className="px-2 py-0.5" onClick={onOpen}>{t.recoveryOpen}</Button>
               )}
               <Button size="icon" variant="ghost" title={t.recoveryDiscard} aria-label={t.recoveryDiscard} onClick={onAskDiscard}>
                  <Trash2 size={13} />
               </Button>
            </span>
         </div>
         {confirming && (
            <div className="flex flex-wrap items-center gap-1.5 pr-3 pb-2.5 pl-[34px] text-xs leading-[1.4] text-text">
               <span className="min-w-[200px] flex-1">{discardConfirmText(row, t)}</span>
               <Button size="sm" variant="ghost" onClick={onCancelDiscard}>{t.binderUnsavedCancel}</Button>
               <Button size="sm" variant="danger" onClick={onDiscard}><Trash2 size={12} />{t.recoveryDiscardButton}</Button>
            </div>
         )}
      </div>
   )
}
