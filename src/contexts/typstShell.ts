/*
 * What a Typst document's surfaces ask of the app around them: bring a dock panel forward, and have the Blocks
 * panel take the focus in its search (All blocks... in an Insert menu). App provides it beside the dock
 * (TypstShellContext.tsx); a surface rendered without it (a test, a panel alone) reads null and skips the request.
 */

// -- React Imports --
import { createContext, useContext } from 'react'

// -- Type Imports --
import type { PanelId } from '../lib/dockLayout'

export interface TypstShell {
   /** Shows a dock panel, docking it if it is hidden. */
   revealPanel:            (panelId: PanelId) => void
   /** Shows the Blocks panel with its search focused. */
   requestCatalogSearch:   () => void
   /** A search focus the Blocks panel has not taken yet: it may mount only once revealed. */
   catalogSearchRequested: boolean
   takeCatalogSearch:      () => void
}

export const TypstShellContext = createContext<TypstShell | null>(null)

export function useTypstShell(): TypstShell | null {
   return useContext(TypstShellContext)
}
