/*
 * The verbs of a Main menu section, at the right end of row 2 in the band's own button. Home: New document. Error
 * log: Copy all and Clear (which asks first, in the section's strip). Recovery copies: Discard all (likewise).
 * Binder, Templates and Settings add theirs with their pages. The destructive two only set `asking`; the question and
 * the answer are the section's strip, so the page and its verbs share one flag, held by App.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { Check, Copy, FilePlus, Trash2 } from 'lucide-react'

// -- Atom Imports --
import { BandButton } from '../../atoms/BandButton'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useRecovery } from '../../contexts/RecoveryContext'

// -- Hook Imports --
import { useCopyFeedback } from '../../hooks/useCopyFeedback'
import { useErrorLog } from '../../hooks/useErrorLog'

// -- Utils Imports --
import { formatReportLog } from '../../lib/errors'

// -- Type Imports --
import type { MainMenuSection } from '../../lib/appView'

interface MainMenuActionsProps {
   section:       MainMenuSection
   /** Clear or Discard all was asked for and waits for its answer in the strip. */
   asking:        boolean
   onAsk:         (asking: boolean) => void
   onNewDocument: () => void
}

export function MainMenuActions({ section, asking, onAsk, onNewDocument }: MainMenuActionsProps) {
   if (section === 'home') return <Verbs><NewDocument onNewDocument={onNewDocument} /></Verbs>
   if (section === 'errorLog') return <ErrorLogVerbs asking={asking} onAsk={onAsk} />
   if (section === 'recovery') return <RecoveryVerbs asking={asking} onAsk={onAsk} />
   return null
}

function Verbs({ children }: { children: ReactNode }) {
   return <div data-main-menu-actions="" className="shrink-0 self-center flex items-center gap-1 pr-2.5">{children}</div>
}

function NewDocument({ onNewDocument }: { onNewDocument: () => void }) {
   const { t } = useLang()
   return <BandButton icon={<FilePlus size={16} />} label={t.newDocument} name={t.newDocument} title={`${t.newDocument} (Ctrl+N)`} onClick={onNewDocument} />
}

function ErrorLogVerbs({ asking, onAsk }: Pick<MainMenuActionsProps, 'asking' | 'onAsk'>) {
   const { t } = useLang()
   const { session, earlier } = useErrorLog()
   const { copied, copy } = useCopyFeedback(() => formatReportLog([...session, ...earlier]), 'the error report')
   if (session.length + earlier.length === 0) return null
   return (
      <Verbs>
         <BandButton
            icon={copied ? <Check size={16} /> : <Copy size={16} />}
            label={copied ? t.errorCopied : t.logCopyAll}
            name={t.logCopyAll}
            onClick={copy}
         />
         <BandButton icon={<Trash2 size={16} />} label={t.logClear} name={t.logClear} onClick={() => onAsk(true)} on={asking} />
      </Verbs>
   )
}

function RecoveryVerbs({ asking, onAsk }: Pick<MainMenuActionsProps, 'asking' | 'onAsk'>) {
   const { t } = useLang()
   const recovery = useRecovery()
   if (recovery === null || recovery.rows.here.length + recovery.rows.elsewhere.length === 0) return null
   return (
      <Verbs>
         <BandButton icon={<Trash2 size={16} />} label={t.recoveryDiscardAll} name={t.recoveryDiscardAll} onClick={() => onAsk(true)} on={asking} />
      </Verbs>
   )
}
