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

/** The Templates page of the Main menu: its card takes the page's place, and Reload remounts the page. The templates
 *  are files of the working folder, so the card says they are not affected. A failure files under the Binder area. */
export function TemplatesBoundary({ children }: { children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.templates"
         context={{ surface: 'binder' }}
         shown={t.crashTemplatesTitle}
         fallback={crash => <TemplatesRecovery crash={crash} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function TemplatesRecovery({ crash }: { crash: SurfaceCrash }) {
   const { t } = useLang()
   return (
      <div className="flex-1 min-h-0 overflow-auto flex items-start justify-center p-8">
         <div className="w-[540px] max-w-full">
            <RecoveryCard
               title={t.crashTemplatesTitle}
               again={crash.crashedAgain ? t.crashPanelAgain : null}
               body={t.crashTemplatesBody}
               message={messageText(crash.entry)}
               actions={
                  <>
                     <Button size="sm" variant="primary" onClick={crash.reset}>
                        <RotateCcw size={12} />{t.crashReloadTemplates}
                     </Button>
                     <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
                  </>
               }
            />
         </div>
      </div>
   )
}
