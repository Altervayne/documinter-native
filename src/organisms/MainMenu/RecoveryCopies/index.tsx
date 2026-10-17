// -- Util Imports --
import { discardAllConfirmText } from '../../../lib/recovery/recoveryText'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useRecovery } from '../../../contexts/RecoveryContext'

// -- Component Imports --
import { SectionContent, SectionStrip, StripConfirm, StripNote } from '../SectionParts'
import { RecoveryCopiesBody } from './RecoveryCopiesBody'

interface RecoveryCopiesSectionProps {
   /** Discard all was asked for on row 2 and waits for its answer here, in the strip. */
   asking: boolean
   onAsk:  (asking: boolean) => void
}

/** The Recovery copies as a Main menu section: every copy kept, this Binder first, each with Open and a bin that
 *  asks in the row. The privacy line (or Discard all's question) stands in the strip; Discard all is row 2's verb.
 *  Opened by the band's recovery count (`openCopies`). Outside App there is no recovery, and the page is empty. */
export function RecoveryCopiesSection({ asking, onAsk }: RecoveryCopiesSectionProps) {
   const { t } = useLang()
   const recovery = useRecovery()
   const copies = recovery === null ? [] : [...recovery.rows.here, ...recovery.rows.elsewhere]

   return (
      <>
         <SectionStrip>
            {recovery !== null && asking && copies.length > 0 ? (
               <StripConfirm
                  text={discardAllConfirmText(copies, t)}
                  cancelLabel={t.binderUnsavedCancel}
                  confirmLabel={t.recoveryDiscardAll}
                  onCancel={() => onAsk(false)}
                  onConfirm={() => { onAsk(false); recovery.discardAll() }}
               />
            ) : (
               <StripNote text={t.recoveryPrivacy} />
            )}
         </SectionStrip>
         <SectionContent>
            {recovery !== null && <RecoveryCopiesBody recovery={recovery} />}
         </SectionContent>
      </>
   )
}
