// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Code, RotateCcw, Save, Undo2 } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import { formatReport, messageText } from '../../lib/errors'
import { clockTime } from '../../lib/recovery/documentStanding'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useSurfaceRecovery, type PageRecovery } from '../../contexts/SurfaceRecoveryContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { CopyDetailsButton } from '../../molecules/errors/CopyDetailsButton'
import { RecoveryCard } from '../../molecules/errors/RecoveryCard'
import { SurfaceBoundary, type SurfaceCrash } from './SurfaceBoundary'

// -- Type Imports --
import type { PaneId } from '../../types'

// #############
// # COMPONENT #
// #############

/** The page view, the one surface that is also the writing surface. Its card is larger and says where the
 *  work stands, with Save now (the document and its undo history live above this view, so both still
 *  work). Stopping again right after a reload points at the last change: undoing it becomes the way out. */
export function PageViewBoundary({ paneId, children }: { paneId: PaneId; children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.workspace-pane"
         context={{ surface: 'workspace-pane', paneId }}
         shown={t.pageStopped}
         fallback={crash => <PageRecoveryView crash={crash} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function PageRecoveryView({ crash }: { crash: SurfaceCrash }) {
   const { t } = useLang()
   const page = useSurfaceRecovery()?.page ?? null
   const onUndo = page?.onUndo ?? null
   const undoFirst = crash.crashedAgain && onUndo !== null

   function handleUndoAndReload(): void {
      onUndo?.()
      crash.reset()
   }

   return (
      <div className="h-full w-full min-h-0 overflow-auto flex items-center justify-center p-8 bg-canvas">
         <RecoveryCard
            size="page"
            title={t.crashPageTitle}
            again={crash.crashedAgain ? t.crashPageAgain : null}
            body={t.crashPageBody}
            standing={page !== null && <SaveStandingLine page={page} />}
            message={messageText(crash.entry)}
            actions={
               <>
                  {undoFirst && (
                     <Button size="sm" variant="primary" onClick={handleUndoAndReload}>
                        <Undo2 size={12} />{t.crashUndoReload}
                     </Button>
                  )}
                  <Button size="sm" variant={undoFirst ? 'default' : 'primary'} onClick={crash.reset}>
                     <RotateCcw size={12} />{t.crashReloadPage}
                  </Button>
                  {page?.onShowSource && (
                     <Button size="sm" variant="default" onClick={page.onShowSource}>
                        <Code size={12} />{t.crashShowSource}
                     </Button>
                  )}
                  <CopyDetailsButton text={() => formatReport(crash.entry)} label={t.errorCopyDetails} look="sm" />
               </>
            }
         />
      </div>
   )
}

/** The last save and what is not saved yet, with Save now while something is. */
function SaveStandingLine({ page }: { page: PageRecovery }) {
   const { t } = useLang()
   const saved = !page.neverSaved && (page.saveStatus === 'clean' || page.saveStatus === 'saved')
   let text: string
   if (page.neverSaved || page.lastSavedAt === null) {
      if (saved) return null
      text = t.neverSaved
   } else if (saved) {
      text = t.crashSavedAll.replace('{time}', clockTime(page.lastSavedAt))
   } else {
      const changeCount = Math.max(1, page.changeCount)
      text = (changeCount === 1 ? t.crashSavedSinceOne : t.crashSavedSince)
         .replace('{time}', clockTime(page.lastSavedAt))
         .replace('{count}', String(changeCount))
   }
   return (
      <div className="flex items-center gap-2 text-xs leading-[1.45] text-text">
         <span className={clsx('size-2 shrink-0 rounded-full', saved ? 'bg-green' : 'bg-yellow')} />
         <span className="flex-1">{text}</span>
         {!saved && (
            <Button size="sm" variant="default" onClick={page.onSaveNow}>
               <Save size={12} />{t.crashSaveNow}
            </Button>
         )}
      </div>
   )
}
