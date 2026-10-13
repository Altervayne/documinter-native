/*
 * The provider of the Typst shell requests (typstShell.ts), mounted by App beside the dock it reveals panels in.
 */

// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Context Imports --
import { TypstShellContext } from './typstShell'

// -- Type Imports --
import type { TypstShell } from './typstShell'
import type { PanelId } from '../lib/dockLayout'

// ############
// # PROVIDER #
// ############

export function TypstShellProvider({ revealPanel, children }: { revealPanel: (panelId: PanelId) => void; children: ReactNode }) {
   const [catalogSearchRequested, setCatalogSearchRequested] = useState(false)
   const shell: TypstShell = {
      revealPanel,
      requestCatalogSearch: () => {
         revealPanel('blocks')
         setCatalogSearchRequested(true)
      },
      catalogSearchRequested,
      takeCatalogSearch: () => setCatalogSearchRequested(false),
   }
   return <TypstShellContext.Provider value={shell}>{children}</TypstShellContext.Provider>
}
