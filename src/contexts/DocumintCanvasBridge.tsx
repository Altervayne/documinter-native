/*
 * The bridge between the Documint canvas and the dock panels beside it. The canvas registers what a panel reads at
 * click time (its scroll element, its sections and its selection) after every render and withdraws it on unmount, so
 * a panel always reads the canvas of the tab in front. The object is stable: registering never renders a panel.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
// -- React Imports --
import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'

// -- Type Imports --
import type { Section } from '../types'

// #########
// # TYPES #
// #########

/** The canvas as its last render left it. */
export interface DocumintCanvasHandle {
   /** The canvas scroll element, the block selection's focus host. */
   host:            HTMLElement
   activeTabKey:    string | undefined
   sections:        Section[]
   selectedBlockId: string | null
   /** Selects a block a write in the same batch adds, and scrolls it into view once it renders. */
   selectInserted:  (blockId: string) => void
}

export interface DocumintCanvasBridge {
   /** Registers the canvas; the returned function withdraws that registration. */
   register: (handle: DocumintCanvasHandle) => () => void
   /** The registered canvas, or null when no Documint canvas is shown. */
   read:     () => DocumintCanvasHandle | null
}

// ###########
// # CONTEXT #
// ###########

const DocumintCanvasBridgeContext = createContext<DocumintCanvasBridge | null>(null)

function createBridge(): DocumintCanvasBridge {
   let current: DocumintCanvasHandle | null = null
   return {
      register: handle => {
         current = handle
         return () => { if (current === handle) current = null }
      },
      read: () => current,
   }
}

export function DocumintCanvasBridgeProvider({ children }: { children: ReactNode }) {
   const [bridge] = useState(createBridge)
   return <DocumintCanvasBridgeContext.Provider value={bridge}>{children}</DocumintCanvasBridgeContext.Provider>
}

/** The bridge, or null outside its provider (a canvas rendered on its own registers nowhere). */
export function useDocumintCanvasBridge(): DocumintCanvasBridge | null {
   return useContext(DocumintCanvasBridgeContext)
}
