// -- React Imports --
import { useState } from 'react'

// -- Util Imports --
import { fillCounted } from '../../../lib/errors'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { LogEmpty } from '../../../molecules/errors/LogWindowParts'
import { LogBox, LogGroupLabel, LogPage } from '../SectionParts'
import { RecoveryCopyRow } from './RecoveryCopyRow'

// -- Type Imports --
import type { RecoveryControls } from '../../../contexts/RecoveryContext'
import type { CopyRow } from '../../../lib/recovery/recoveryView'

// #############
// # COMPONENT #
// #############

/** The Recovery copies section's content: This Binder, then Other Binders, each with a count. A row's bin asks in
 *  the row; the privacy line and Discard all (which asks in the strip first) belong to the section. */
export function RecoveryCopiesBody({ recovery }: { recovery: RecoveryControls }) {
   const { t } = useLang()
   // The row asking before its copy is deleted.
   const [confirming, setConfirming] = useState<string | null>(null)
   // The day a time is said against: a copy written today reads as its clock time alone.
   const [now] = useState(() => Date.now())
   const { here, elsewhere } = recovery.rows

   if (here.length + elsewhere.length === 0) return <LogEmpty title={t.recoveryEmpty} />

   function group(label: string, rows: readonly CopyRow[]) {
      if (rows.length === 0) return null
      return (
         <>
            <LogGroupLabel label={label} count={fillCounted(rows.length, t.recoveryCountOne, t.recoveryCountMany)} />
            <LogBox>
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
            </LogBox>
         </>
      )
   }

   return (
      <LogPage>
         {group(t.recoveryThisBinder, here)}
         {group(t.recoveryOtherBinders, elsewhere)}
      </LogPage>
   )
}
