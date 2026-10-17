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

/** The page of a Main menu section: its card takes the page's place, under the band and beside the rail, so the
 *  rail and the way back to the documents keep working; Reload the page remounts it, and moving to another section
 *  starts it fresh (`resetKey`). The Binder section has its own card on top of this one (BinderBoundary). */
export function MainMenuBoundary({ resetKey, children }: { resetKey: string; children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.main-menu"
         context={{ surface: 'main-menu' }}
         shown={t.crashMainMenuTitle}
         resetKey={resetKey}
         fallback={crash => <MainMenuRecovery crash={crash} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function MainMenuRecovery({ crash }: { crash: SurfaceCrash }) {
   const { t } = useLang()
   return (
      <div className="flex-1 min-h-0 overflow-auto flex items-start justify-center p-8">
         <div className="w-[540px] max-w-full">
            <RecoveryCard
               title={t.crashMainMenuTitle}
               again={crash.crashedAgain ? t.crashPanelAgain : null}
               body={t.crashMainMenuBody}
               message={messageText(crash.entry)}
               actions={
                  <>
                     <Button size="sm" variant="primary" onClick={crash.reset}>
                        <RotateCcw size={12} />{t.crashReloadMainMenu}
                     </Button>
                     <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
                  </>
               }
            />
         </div>
      </div>
   )
}
