// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Trash2 } from 'lucide-react'

// -- Util Imports --
import { clearErrorLog, errorCountText, fillCounted, formatReportLog } from '../../lib/errors'

// -- Hook Imports --
import { useErrorLog } from '../../hooks/useErrorLog'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { CopyDetailsButton } from '../../molecules/errors/CopyDetailsButton'
import { LogConfirm, LogEmpty, LogFooter, LogPrivacy, LogSectionLabel } from '../../molecules/errors/LogWindowParts'
import { ErrorLogEntryRow } from './ErrorLogEntryRow'

// -- Type Imports --
import type { ErrorEntry } from '../../lib/errors'

// #############
// # COMPONENT #
// #############

/** The error log's content: This session, then Earlier sessions, each entry opening on its report; the
 *  privacy line, Copy all and Clear (which asks in the footer first). Live: a new failure lands in it. */
export function ErrorLogBody() {
   const { t } = useLang()
   const { session, earlier } = useErrorLog()
   const [openId, setOpenId] = useState<string | null>(null)
   const [confirming, setConfirming] = useState(false)
   const total = session.length + earlier.length

   function handleClear(): void {
      clearErrorLog()
      setConfirming(false)
      setOpenId(null)
   }

   if (total === 0) {
      return (
         <>
            <LogEmpty title={t.logEmptyTitle} body={t.logEmptyBody} />
            <LogFooter><LogPrivacy text={t.logPrivacy} /></LogFooter>
         </>
      )
   }

   function section(label: string, entries: readonly ErrorEntry[], earlierSession: boolean) {
      if (entries.length === 0) return null
      return (
         <>
            <LogSectionLabel label={label} count={errorCountText(entries.length, t)} />
            {entries.map(entry => (
               <ErrorLogEntryRow
                  key={entry.id}
                  entry={entry}
                  earlierSession={earlierSession}
                  open={openId === entry.id}
                  onToggle={() => setOpenId(current => current === entry.id ? null : entry.id)}
               />
            ))}
         </>
      )
   }

   return (
      <>
         <div className="min-h-0 flex-1 overflow-y-auto">
            {section(t.logThisSession, session, false)}
            {section(t.logEarlier, earlier, true)}
         </div>
         <LogFooter>
            {confirming ? (
               <LogConfirm
                  text={fillCounted(total, t.logClearConfirmOne, t.logClearConfirm)}
                  cancelLabel={t.binderUnsavedCancel}
                  confirmLabel={t.logClear}
                  onCancel={() => setConfirming(false)}
                  onConfirm={handleClear}
               />
            ) : (
               <>
                  <LogPrivacy text={t.logPrivacy} />
                  <CopyDetailsButton text={() => formatReportLog([...session, ...earlier])} label={t.logCopyAll} look="sm" />
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}><Trash2 size={12} />{t.logClear}</Button>
               </>
            )}
         </LogFooter>
      </>
   )
}
