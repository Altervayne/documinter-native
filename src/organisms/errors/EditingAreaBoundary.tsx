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
import { SurfaceBoundary } from './SurfaceBoundary'

// #############
// # COMPONENT #
// #############

/** Everything under the menu bar (the Binder or the tabs, panels and panes, and App's dialogs): its card takes
 *  their place at the top, where the Binder card sits. The open documents and their undo live above it, and
 *  the menu bar with the save status and Save still works. */
export function EditingAreaBoundary({ children }: { children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.app-body"
         context={{ surface: 'app' }}
         shown={t.crashBodyTitle}
         fallback={crash => (
            <div className="flex-1 min-h-0 overflow-auto flex items-start justify-center p-8 bg-canvas">
               <div className="w-[540px] max-w-full">
                  <RecoveryCard
                     title={t.crashBodyTitle}
                     again={crash.crashedAgain ? t.crashPanelAgain : null}
                     body={t.crashBodyBody}
                     message={messageText(crash.entry)}
                     actions={
                        <>
                           <Button size="sm" variant="primary" onClick={crash.reset}>
                              <RotateCcw size={12} />{t.crashReloadBody}
                           </Button>
                           <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
                        </>
                     }
                  />
               </div>
            </div>
         )}
      >
         {children}
      </SurfaceBoundary>
   )
}
