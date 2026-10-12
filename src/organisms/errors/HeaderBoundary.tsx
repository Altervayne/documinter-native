// -- React Imports --
import type { ReactNode } from 'react'

// -- Util Imports --
import { isTauri } from '../../lib/platform'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { CrashBar } from '../../molecules/errors/CrashBar'
import { SaveStatusIndicator } from '../../molecules/SaveStatusIndicator'
import { WindowControls } from '../../molecules/WindowControls'
import { SurfaceBoundary, type SurfaceCrash } from './SurfaceBoundary'

// -- Type Imports --
import type { SaveStatus } from '../../types'

// #########
// # TYPES #
// #########

interface HeaderBoundaryProps {
   /** The active document's save status, kept in view when the menus are gone. */
   saveStatus: SaveStatus
   neverSaved: boolean
   children:   ReactNode
}

// #############
// # COMPONENT #
// #############

/** The menu bar. It is also the window's title bar (the window is frameless), so its fallback is a bar of
 *  the same height that still drags the window and keeps the window controls, and the save status: with the
 *  menus gone, whether the work is saved is the one fact the writer needs. Ctrl+S lives in App, above it. */
export function HeaderBoundary({ saveStatus, neverSaved, children }: HeaderBoundaryProps) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.header"
         context={{ surface: 'header' }}
         shown={t.crashHeaderTitle}
         fallback={crash => <HeaderRecoveryBar crash={crash} saveStatus={saveStatus} neverSaved={neverSaved} />}
      >
         {children}
      </SurfaceBoundary>
   )
}

function HeaderRecoveryBar({ crash, saveStatus, neverSaved }: { crash: SurfaceCrash; saveStatus: SaveStatus; neverSaved: boolean }) {
   const { t } = useLang()
   return (
      <CrashBar
         entry={crash.entry}
         title={t.crashHeaderTitle}
         body={t.crashHeaderBody}
         reloadLabel={t.crashReloadHeader}
         onReload={crash.reset}
         place="header"
         trailing={
            <>
               <div data-tauri-drag-region className="flex-1 self-stretch" />
               <div className="shrink-0 flex items-center pointer-events-none">
                  <SaveStatusIndicator status={saveStatus} neverSaved={neverSaved} />
               </div>
               {isTauri() && <WindowControls />}
            </>
         }
      />
   )
}
