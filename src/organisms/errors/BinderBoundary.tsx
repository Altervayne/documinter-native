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

// #############
// # COMPONENT #
// #############

/** The Binder view: its card takes the Binder's place, and Reload the Binder remounts it at its root. The card
 *  speaks to the files of the working folder; the header keeps Close Binder, the way back to the documents. */
export function BinderBoundary({ children }: { children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.binder"
         context={{ surface: 'binder' }}
         shown={t.crashBinderTitle}
         fallback={crash => <BinderRecovery crash={crash} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function BinderRecovery({ crash }: { crash: SurfaceCrash }) {
   const { t } = useLang()
   return (
      <div className="flex-1 min-h-0 overflow-auto flex items-start justify-center p-8">
         <div className="w-[540px] max-w-full">
            <RecoveryCard
               title={t.crashBinderTitle}
               again={crash.crashedAgain ? t.crashPanelAgain : null}
               body={t.crashBinderBody}
               message={messageText(crash.entry)}
               actions={
                  <>
                     <Button size="sm" variant="primary" onClick={crash.reset}>
                        <RotateCcw size={12} />{t.crashReloadBinder}
                     </Button>
                     <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
                  </>
               }
            />
         </div>
      </div>
   )
}
