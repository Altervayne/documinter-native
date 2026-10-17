// -- React Imports --
import { useEffect } from 'react'

// -- Util Imports --
import { clearErrorLog, closeErrorLog, fillCounted, openErrorLog } from '../../../lib/errors'

// -- Hook Imports --
import { useErrorLog } from '../../../hooks/useErrorLog'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { SectionContent, SectionStrip, StripConfirm, StripNote } from '../SectionParts'
import { ErrorLogBody } from './ErrorLogBody'

interface ErrorLogSectionProps {
   /** Clear was asked for on row 2 and waits for its answer here, in the strip. */
   asking: boolean
   onAsk:  (asking: boolean) => void
}

/** The Error log as a Main menu section: the privacy line (or Clear's question) in the strip, the log under it.
 *  Copy all and Clear are row 2's verbs (MainMenuActions). Having the section on screen is what marks every failure
 *  so far as seen (the effect below, not the mounting of the app) and what keeps new ones from counting; leaving it
 *  ends that. Any `openErrorLog()` caller (the toast, the crash bars, the band's count) reaches it: App shows this
 *  section when the store says the log is open. */
export function ErrorLogSection({ asking, onAsk }: ErrorLogSectionProps) {
   const { t } = useLang()
   const { session, earlier } = useErrorLog()
   const total = session.length + earlier.length

   useEffect(() => {
      openErrorLog()
      return closeErrorLog
   }, [])

   return (
      <>
         <SectionStrip>
            {asking && total > 0 ? (
               <StripConfirm
                  text={fillCounted(total, t.logClearConfirmOne, t.logClearConfirm)}
                  cancelLabel={t.binderUnsavedCancel}
                  confirmLabel={t.logClear}
                  onCancel={() => onAsk(false)}
                  onConfirm={() => { clearErrorLog(); onAsk(false) }}
               />
            ) : (
               <StripNote text={t.logPrivacy} />
            )}
         </SectionStrip>
         <SectionContent>
            <ErrorLogBody />
         </SectionContent>
      </>
   )
}
