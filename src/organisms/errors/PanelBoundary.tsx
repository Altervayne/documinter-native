// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { RotateCcw } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import { formatReport, messageText } from '../../lib/errors'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { CopyDetailsButton } from '../../molecules/errors/CopyDetailsButton'
import { RecoveryCard } from '../../molecules/errors/RecoveryCard'
import { SurfaceBoundary, type SurfaceCrash } from './SurfaceBoundary'

// -- Type Imports --
import type { ErrorContext, ErrorOperation } from '../../lib/errors'

// #########
// # TYPES #
// #########

interface PanelBoundaryProps {
   operation: ErrorOperation
   context:   ErrorContext
   /** The words the log keeps for this failure; defaults to the card's title. */
   shown?:    string
   /** Classes of the box the card sits in, in place of the panel body's (fills and pads it). */
   className?: string
   children:  ReactNode
}

// #############
// # COMPONENT #
// #############

/** A surface that is not the writing surface (a dock panel, a side pane, the tab strip, the workspace):
 *  on a crash its body becomes the panel card, with Reload panel remounting it. */
export function PanelBoundary({ operation, context, shown, className, children }: PanelBoundaryProps) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation={operation}
         context={context}
         shown={shown ?? t.crashPanelTitle}
         fallback={crash => <PanelRecovery crash={crash} className={className} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function PanelRecovery({ crash, className }: { crash: SurfaceCrash; className?: string }) {
   const { t } = useLang()
   return (
      <div className={clsx('overflow-auto', className ?? 'flex-1 min-h-0 p-2.5')}>
         <RecoveryCard
            title={t.crashPanelTitle}
            again={crash.crashedAgain ? t.crashPanelAgain : null}
            body={t.crashPanelBody}
            message={messageText(crash.entry)}
            actions={
               <>
                  <Button size="sm" variant="primary" onClick={crash.reset}>
                     <RotateCcw size={12} />{t.crashReloadPanel}
                  </Button>
                  <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
               </>
            }
         />
      </div>
   )
}
