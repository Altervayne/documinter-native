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

/** The Schemas page of the Main menu: its card takes the page's place, and Reload remounts the page. The open schema is
 *  held outside the page, so its edits and its undo survive. A failure files under the Binder area. */
export function SchemasBoundary({ children }: { children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.schemas"
         context={{ surface: 'binder' }}
         shown={t.crashSchemasTitle}
         fallback={crash => <SchemasRecovery crash={crash} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function SchemasRecovery({ crash }: { crash: SurfaceCrash }) {
   const { t } = useLang()
   return (
      <div className="flex-1 min-h-0 overflow-auto flex items-start justify-center p-8">
         <div className="w-[540px] max-w-full">
            <RecoveryCard
               title={t.crashSchemasTitle}
               again={crash.crashedAgain ? t.crashPanelAgain : null}
               body={t.crashSchemasBody}
               message={messageText(crash.entry)}
               actions={
                  <>
                     <Button size="sm" variant="primary" onClick={crash.reset}>
                        <RotateCcw size={12} />{t.crashReloadSchemas}
                     </Button>
                     <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
                  </>
               }
            />
         </div>
      </div>
   )
}
