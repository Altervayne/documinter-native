/*
 * The recovery bar under the tab strip: it belongs to the active tab and speaks about that document only, so
 * the writer decides while looking at it. It offers (in the accent, nothing failed), asks before a discard (in
 * red), says a restore went in (green), or frames the read-only tab showing a copy (neutral).
 */

// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { CircleCheck, Eye, History, Save, Trash2, X } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import { fillCounted, fillShown } from '../../lib/errors'
import { shortWhen } from '../../lib/shortDate'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useRecovery } from '../../contexts/RecoveryContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'

// -- Type Imports --
import type { RecoveryControls } from '../../contexts/RecoveryContext'
import type { RecoveryBarModel } from '../../lib/recovery/recoveryView'

// #########
// # TYPES #
// #########

type BarTone = 'offer' | 'done' | 'copy' | 'confirm'

interface BarFrameProps {
   tone:       BarTone
   icon:       ReactNode
   text:       ReactNode
   actions?:   ReactNode
   /** The close button's title; no close button without one. */
   closeTitle?: string
   onClose?:   () => void
   /** A line under the bar's first line (the file saved after the copy). */
   note?:      ReactNode
}

const TONE_CLASSES: Record<BarTone, string> = {
   offer:   'bg-[color-mix(in_srgb,var(--color-accent)_7%,var(--color-raised))] border-accent/30 [&>svg]:text-accent',
   done:    'bg-[color-mix(in_srgb,var(--color-accent)_7%,var(--color-raised))] border-accent/30 [&>svg]:text-green',
   copy:    'bg-raised border-border [&>svg]:text-muted',
   confirm: 'bg-[color-mix(in_srgb,var(--color-red)_5%,var(--color-raised))] border-red/30 [&>svg]:text-red',
}

// #############
// # COMPONENT #
// #############

/** The active tab's recovery bar, or nothing. */
export function RecoveryBar() {
   const recovery = useRecovery()
   if (recovery === null || recovery.bar === null) return null
   return <RecoveryBarContent bar={recovery.bar} recovery={recovery} />
}

function BarFrame({ tone, icon, text, actions, closeTitle, onClose, note }: BarFrameProps) {
   return (
      <div
         role="status"
         className={clsx(
            'relative z-90 flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b py-1.5 pr-2 pl-3.5 text-[12.5px] leading-[18px] text-text',
            TONE_CLASSES[tone],
         )}
      >
         {icon}
         <div className="min-w-[260px] flex-1 [&_b]:font-semibold">{text}</div>
         {actions !== undefined && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
         {closeTitle !== undefined && (
            <button
               type="button"
               onClick={onClose}
               title={closeTitle}
               aria-label={closeTitle}
               className="grid h-6 w-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-border/60 hover:text-text cursor-pointer"
            >
               <X size={14} />
            </button>
         )}
         {note}
      </div>
   )
}

function RecoveryBarContent({ bar, recovery }: { bar: RecoveryBarModel; recovery: RecoveryControls }) {
   const { t, lang } = useLang()
   // The day a time is said against: a copy written today reads as its clock time alone.
   const [now] = useState(() => Date.now())

   if (bar.kind === 'copy') {
      return (
         <BarFrame
            tone="copy"
            icon={<Eye size={15} className="shrink-0" />}
            text={fillShown(t.recoveryCopyTabLine, { title: bar.title || t.untitledDoc, when: shortWhen(bar.writtenAt, now, lang) })}
            actions={
               <>
                  <Button size="sm" variant="primary" onClick={recovery.takeCopy}><History size={12} />{t.recoveryUseThis}</Button>
                  <Button size="sm" variant="default" onClick={recovery.closeCopy}>{t.close}</Button>
               </>
            }
         />
      )
   }

   if (bar.kind === 'restored') {
      return (
         <BarFrame
            tone="done"
            icon={<CircleCheck size={15} className="shrink-0" />}
            text={fillCounted(bar.changeCount, t.recoveryRestoredOne, t.recoveryRestored)}
            closeTitle={t.close}
            onClose={recovery.dismissRestored}
         />
      )
   }

   if (bar.kind === 'confirm') {
      return (
         <BarFrame
            tone="confirm"
            icon={<Trash2 size={15} className="shrink-0" />}
            text={bar.draft ? t.recoveryDiscardDraftConfirm : fillCounted(bar.changeCount, t.recoveryDiscardConfirmOne, t.recoveryDiscardConfirm)}
            actions={
               <>
                  <Button size="sm" variant="ghost" onClick={recovery.cancelDiscard}>{t.binderUnsavedCancel}</Button>
                  <Button size="sm" variant="danger" onClick={() => recovery.discard(bar.name)}><Trash2 size={12} />{t.recoveryDiscardButton}</Button>
               </>
            }
         />
      )
   }

   const lead = <b>{fillShown(t.recoveryBarLead, { when: shortWhen(bar.writtenAt, now, lang) })}</b>
   const discard = (
      <Button size="sm" variant="ghost" onClick={() => recovery.askDiscard(bar.name)}><Trash2 size={12} />{t.recoveryDiscard}</Button>
   )

   if (bar.kind === 'draft') {
      return (
         <BarFrame
            tone="offer"
            icon={<History size={15} className="shrink-0" />}
            text={<>{lead} {bar.gone ? t.recoveryBarGone : t.recoveryBarDraft}</>}
            actions={
               <>
                  <Button size="sm" variant="primary" onClick={recovery.saveDraft}><Save size={12} />{t.recoverySaveDraft}</Button>
                  {discard}
               </>
            }
            closeTitle={t.recoveryLater}
            onClose={() => recovery.later(bar.name)}
         />
      )
   }

   // The file was saved after the copy: look first, so Show the copy leads.
   const fileNewer = bar.fileNewer !== null
   const restore = (
      <Button size="sm" variant={fileNewer ? 'default' : 'primary'} onClick={() => recovery.restore(bar.name)}>
         <History size={12} />{t.recoveryRestore}
      </Button>
   )
   const showCopy = (
      <Button size="sm" variant={fileNewer ? 'primary' : 'default'} onClick={() => recovery.showCopy(bar.name)}>
         <Eye size={12} />{t.recoveryShowCopy}
      </Button>
   )
   return (
      <BarFrame
         tone="offer"
         icon={<History size={15} className="shrink-0" />}
         text={<>{lead} {fillCounted(bar.changeCount, t.recoveryBarChangesOne, t.recoveryBarChanges)}</>}
         actions={<>{fileNewer ? <>{showCopy}{restore}</> : <>{restore}{showCopy}</>}{discard}</>}
         closeTitle={t.recoveryLater}
         onClose={() => recovery.later(bar.name)}
         note={bar.fileNewer !== null && (
            <div className="ml-6 mb-0.5 basis-full rounded-md border border-yellow/35 bg-yellow/10 px-2 py-1 text-xs leading-normal text-yellow">
               {fillShown(t.recoveryFileNewer, { time: shortWhen(bar.fileNewer.savedAt ?? bar.writtenAt, now, lang) })}
            </div>
         )}
      />
   )
}
