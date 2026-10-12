// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Trash2 } from 'lucide-react'

// -- Util Imports --
import { fillCounted } from '../../lib/errors'
import { discardAllConfirmText } from '../../lib/recovery/recoveryText'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { LogConfirm, LogEmpty, LogFooter, LogPrivacy, LogSectionLabel } from '../../molecules/errors/LogWindowParts'
import { RecoveryCopyRow } from './RecoveryCopyRow'

// -- Type Imports --
import type { RecoveryControls } from '../../contexts/RecoveryContext'
import type { CopyRow } from '../../lib/recovery/recoveryView'

// #############
// # COMPONENT #
// #############

/** The Recovery copies window's content: This Binder, then Other Binders, each with a count; the privacy line
 *  and Discard all, which asks in the footer first. A row's bin asks in the row. */
export function RecoveryCopiesBody({ recovery }: { recovery: RecoveryControls }) {
   const { t } = useLang()
   // The row asking before its copy is deleted, or 'all' for the footer.
   const [confirming, setConfirming] = useState<string | null>(null)
   // The day a time is said against: a copy written today reads as its clock time alone.
   const [now] = useState(() => Date.now())
   const { here, elsewhere } = recovery.rows
   const total = here.length + elsewhere.length

   if (total === 0) {
      return (
         <>
            <LogEmpty title={t.recoveryEmpty} />
            <LogFooter><LogPrivacy text={t.recoveryPrivacy} /></LogFooter>
         </>
      )
   }

   function section(label: string, rows: readonly CopyRow[]) {
      if (rows.length === 0) return null
      return (
         <>
            <LogSectionLabel label={label} count={fillCounted(rows.length, t.recoveryCountOne, t.recoveryCountMany)} />
            {rows.map(row => (
               <RecoveryCopyRow
                  key={row.name}
                  row={row}
                  now={now}
                  confirming={confirming === row.name}
                  onOpen={() => recovery.open(row.name)}
                  onOpenBinder={recovery.openBinder}
                  onAskDiscard={() => setConfirming(row.name)}
                  onCancelDiscard={() => setConfirming(null)}
                  onDiscard={() => { setConfirming(null); recovery.discard(row.name) }}
               />
            ))}
         </>
      )
   }

   return (
      <>
         <div className="min-h-0 flex-1 overflow-y-auto">
            {section(t.recoveryThisBinder, here)}
            {section(t.recoveryOtherBinders, elsewhere)}
         </div>
         <LogFooter>
            {confirming === 'all' ? (
               <LogConfirm
                  text={discardAllConfirmText([...here, ...elsewhere], t)}
                  cancelLabel={t.binderUnsavedCancel}
                  confirmLabel={t.recoveryDiscardAll}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() => { setConfirming(null); recovery.discardAll() }}
               />
            ) : (
               <>
                  <LogPrivacy text={t.recoveryPrivacy} />
                  <Button size="sm" variant="ghost" onClick={() => setConfirming('all')}><Trash2 size={12} />{t.recoveryDiscardAll}</Button>
               </>
            )}
         </LogFooter>
      </>
   )
}
