// -- React Imports --
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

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
import type { ErrorSurface } from '../../lib/errors'

// #########
// # TYPES #
// #########

interface DialogBoundaryProps {
   /** The dialog's own cancel: Close leaves exactly as cancelling would. */
   onClose:  () => void
   surface?: ErrorSurface
   children: ReactNode
}

// #############
// # COMPONENT #
// #############

/** A dialog: its card comes in the same dimmed modal frame, with Close calling the dialog's cancel. The dialog's
 *  action never ran, so nothing changed. */
export function DialogBoundary({ onClose, surface = 'dialog', children }: DialogBoundaryProps) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.dialog"
         context={{ surface }}
         shown={t.crashDialogTitle}
         fallback={crash => <DialogRecovery crash={crash} onClose={onClose} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function DialogRecovery({ crash, onClose }: { crash: SurfaceCrash; onClose: () => void }) {
   const { t } = useLang()

   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape') onClose()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onClose])

   return createPortal(
      <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 px-4">
         <div className="w-full max-w-md" style={{ animation: 'menu-in 120ms ease-out both' }}>
            <RecoveryCard
               title={t.crashDialogTitle}
               body={t.crashDialogBody}
               message={messageText(crash.entry)}
               logLink={false}
               raised
               actions={
                  <>
                     <Button size="sm" variant="primary" onClick={onClose}>{t.close}</Button>
                     <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
                  </>
               }
            />
         </div>
      </div>,
      document.body,
   )
}
