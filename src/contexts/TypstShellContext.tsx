/*
 * The provider of the Typst shell requests (typstShell.ts), mounted by App beside the dock it reveals panels in.
 */

// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Context Imports --
import { TypstShellContext, TypstShellMenusContext, TypstShownStyleContext } from './typstShell'

// -- Type Imports --
import type { TypstShell, TypstShellMenus, TypstShownStyle } from './typstShell'
import type { PanelId } from '../lib/dockLayout'
import type { StyleCardId } from '../lib/typst/styles/resolve'

// ############
// # PROVIDER #
// ############

interface TypstShellProviderProps {
   revealPanel: (panelId: PanelId) => void
   /** The header's Document menu, Page view and Highlight data fields, the same objects the header reads. */
   menus?:      TypstShellMenus | null
   children:    ReactNode
}

function ShownStyleProvider({ children }: { children: ReactNode }) {
   const [shownStyle, showStyle] = useState<TypstShownStyle['shownStyle']>(null)
   return <TypstShownStyleContext.Provider value={{ shownStyle, showStyle }}>{children}</TypstShownStyleContext.Provider>
}

export function TypstShellProvider({ revealPanel, menus = null, children }: TypstShellProviderProps) {
   const [catalogSearchRequested, setCatalogSearchRequested] = useState(false)
   const [styleCardRequest, setStyleCardRequest] = useState<StyleCardId | 'accent' | null>(null)
   const [styleNameRequested, setStyleNameRequested] = useState(false)
   const shell: TypstShell = {
      revealPanel,
      requestCatalogSearch: () => {
         revealPanel('blocks')
         setCatalogSearchRequested(true)
      },
      catalogSearchRequested,
      takeCatalogSearch: () => setCatalogSearchRequested(false),
      requestStyleCard: styleId => {
         revealPanel('styles')
         setStyleCardRequest(styleId)
         setStyleNameRequested(false)
      },
      requestStyleName: styleId => {
         revealPanel('styles')
         setStyleCardRequest(styleId)
         setStyleNameRequested(true)
      },
      styleCardRequest,
      styleNameRequested,
      takeStyleCard: () => setStyleCardRequest(null),
   }
   return (
      <TypstShellContext.Provider value={shell}>
         <TypstShellMenusContext.Provider value={menus}><ShownStyleProvider>{children}</ShownStyleProvider></TypstShellMenusContext.Provider>
      </TypstShellContext.Provider>
   )
}
