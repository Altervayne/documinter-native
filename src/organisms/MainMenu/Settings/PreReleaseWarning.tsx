// -- React Imports --
import { useEffect, useState } from 'react'

// -- Icon Imports --
import { TriangleAlert } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../../atoms/Button'
import { Checkbox } from '../../../atoms/Checkbox'

// -- Molecule Imports --
import { ModalFrame } from '../../../molecules/ModalFrame'
import { ModalHeader } from '../../../molecules/ModalHeader'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

interface PreReleaseWarningProps {
   onCancel:  () => void
   onConfirm: () => void
}

/** What installing pre-releases without being asked can cost. It is confirmed only once the writer says that a copy of
 *  the Binders is kept. */
export function PreReleaseWarning({ onCancel, onConfirm }: PreReleaseWarningProps) {
   const { t } = useLang()
   const [keepsCopy, setKeepsCopy] = useState(false)

   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onCancel])

   const points = [
      { lead: t.preReleaseWarnDamage, text: t.preReleaseWarnDamageText },
      { lead: t.preReleaseWarnBack,   text: t.preReleaseWarnBackText },
      { lead: t.preReleaseWarnAsk,    text: t.preReleaseWarnAskText },
   ]

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={t.preReleaseWarnTitle}
         className="w-full max-w-md"
         header={<ModalHeader title={t.preReleaseWarnTitle} onClose={onCancel} closeLabel={t.preReleaseWarnCancel} />}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onCancel}>{t.preReleaseWarnCancel}</Button>
               <Button size="sm" variant="primary" disabled={!keepsCopy} className="disabled:opacity-45 disabled:cursor-not-allowed" onClick={onConfirm}>{t.preReleaseAuto}</Button>
            </div>
         }
      >
         <div className="flex flex-col items-start gap-3.5 px-4 py-4">
            <p className="text-sm text-muted leading-relaxed">{t.preReleaseWarnLead}</p>
            <div className="flex w-full gap-3 rounded-lg border border-yellow/50 bg-yellow/10 px-3.5 py-3">
               <TriangleAlert size={20} className="shrink-0 text-yellow" />
               <ul className="flex flex-col gap-3">
                  {points.map(point => (
                     <li key={point.lead} className="flex flex-col gap-0.5">
                        <b className="text-[13px] font-semibold text-text">{point.lead}</b>
                        <span className="text-xs leading-relaxed text-muted">{point.text}</span>
                     </li>
                  ))}
               </ul>
            </div>
            <Checkbox checked={keepsCopy} onChange={setKeepsCopy} label={t.preReleaseWarnCheck} />
         </div>
      </ModalFrame>
   )
}
