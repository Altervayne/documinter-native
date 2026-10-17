// -- React Imports --
import type { ReactNode } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { CrashBar } from '../../molecules/errors/CrashBar'
import { SurfaceBoundary } from './SurfaceBoundary'

// #############
// # COMPONENT #
// #############

/** The tab strip, row two of the band: its fallback is a one-line stand-in filling the same row, so the band keeps
 *  its height and the page below stays where it was and stays editable; only switching tabs waits for Reload the
 *  tabs. */
export function TabStripBoundary({ children }: { children: ReactNode }) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation="render.tab-strip"
         context={{ surface: 'tab-strip' }}
         shown={t.crashTabsTitle}
         fallback={crash => (
            <CrashBar
               entry={crash.entry}
               title={t.crashTabsTitle}
               body={t.crashTabsBody}
               reloadLabel={t.crashReloadTabs}
               onReload={crash.reset}
               place="tabs"
            />
         )}
      >
         {children}
      </SurfaceBoundary>
   )
}
