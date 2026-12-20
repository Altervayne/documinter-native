/*
 * The bridge between the Documint canvas and the dock panels beside it. The canvas registers what a panel reads at
 * click time (its scroll element, its sections and its selection) after every render and withdraws it on unmount, so
 * a panel always reads the canvas of the tab in front. The object is stable: registering never renders a panel. It
 * also carries the drop line a card dragged from a panel lights on the canvas.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
// -- React Imports --
import { createContext, useContext, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'

// -- Lib Imports --
import { createDropLineStore, type DropLineStore } from '../lib/documintCatalog/dropLineStore'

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
   /** The drop line a dragged card lights. */
   dropLine: DropLineStore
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
      dropLine: createDropLineStore(),
   }
}

// Outside the provider no card is ever dragged, so no line lights.
const NO_DROP_LINE = createDropLineStore()

export function DocumintCanvasBridgeProvider({ children }: { children: ReactNode }) {
   const [bridge] = useState(createBridge)
   return <DocumintCanvasBridgeContext.Provider value={bridge}>{children}</DocumintCanvasBridgeContext.Provider>
}

/** The bridge, or null outside its provider (a canvas rendered on its own registers nowhere). */
export function useDocumintCanvasBridge(): DocumintCanvasBridge | null {
   return useContext(DocumintCanvasBridgeContext)
}

/** Whether a dragged card lights the drop line of `lineKey`: a block's id, or a list end's key. Only the blocks whose
 *  answer changes render on a pointer move. */
export function useCatalogDropLine(lineKey: string): boolean {
   const store = useContext(DocumintCanvasBridgeContext)?.dropLine ?? NO_DROP_LINE
   return useSyncExternalStore(store.subscribe, () => store.read() === lineKey)
}
