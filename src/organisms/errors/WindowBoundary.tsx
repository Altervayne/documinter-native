// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { RotateCcw } from 'lucide-react'

// -- Util Imports --
import { formatReport, messageText } from '../../lib/errors'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { CopyDetailsButton } from '../../molecules/errors/CopyDetailsButton'
import { RecoveryCard } from '../../molecules/errors/RecoveryCard'
import { SurfaceBoundary, type SurfaceCrash } from './SurfaceBoundary'

// -- Type Imports --
import type { ErrorOperation, ErrorSurface } from '../../lib/errors'

// #########
// # TYPES #
// #########

interface WindowBoundaryProps {
   /** Closes the window the card stands in. */
   onClose:    () => void
   operation?: ErrorOperation
   surface?:   ErrorSurface
   resetKey?:  string | number
   children:   ReactNode
}

// #############
// # COMPONENT #
// #############

/** The body of a floating window. The card replaces the body inside the window frame, so the window still
 *  moves and its own close still works; Reload window remounts the body. */
export function WindowBoundary({ onClose, operation = 'render.window', surface = 'block-window', resetKey, children }: WindowBoundaryProps) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation={operation}
         context={{ surface }}
         shown={t.crashWindowTitle}
         resetKey={resetKey}
         fallback={crash => <WindowRecoveryCard crash={crash} onClose={onClose} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

/** The window card: what is safe, the message, Reload window and Close. In a window of its own, standing in for
 *  an editor, it leaves out the Error log link. */
export function WindowRecoveryCard({ crash, onClose, logLink = true }: { crash: SurfaceCrash; onClose: () => void; logLink?: boolean }) {
   const { t } = useLang()
   return (
      <RecoveryCard
         title={t.crashWindowTitle}
         again={crash.crashedAgain ? t.crashPanelAgain : null}
         body={t.crashWindowBody}
         message={messageText(crash.entry)}
         logLink={logLink}
         actions={
            <>
               <Button size="sm" variant="primary" onClick={crash.reset}>
                  <RotateCcw size={12} />{t.crashReloadWindow}
               </Button>
               <Button size="sm" variant="default" onClick={onClose}>{t.close}</Button>
               <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
            </>
         }
      />
   )
}
