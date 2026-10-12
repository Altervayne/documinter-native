// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { CanvasZoom, TabZooms } from '../lib/typst/canvasZoom'

// -- Utils Imports --
import { withTabZoom, zoomOfTab } from '../lib/typst/canvasZoom'

export interface TabCanvasZoom {
   zoom:    CanvasZoom
   setZoom: (zoom: CanvasZoom) => void
}

/** The active tab's page zoom. Each open tab keeps its own for the session, in App rather than in the tab's editing
 *  state, which starts over on every tab switch; a closed tab's zoom goes with it. Never saved, never an undo step. */
export function useTabCanvasZoom(activeTabKey: string | null, openTabKeys: readonly string[]): TabCanvasZoom {
   const [zooms, setZooms] = useState<TabZooms>(() => new Map())

   if ([...zooms.keys()].some(key => !openTabKeys.includes(key))) {
      setZooms(current => {
         const kept = new Map<string, CanvasZoom>()
         for (const [key, zoom] of current) if (openTabKeys.includes(key)) kept.set(key, zoom)
         return kept
      })
   }

   return {
      zoom:    zoomOfTab(zooms, activeTabKey),
      setZoom: zoom => {
         if (activeTabKey !== null) setZooms(current => withTabZoom(current, activeTabKey, zoom, openTabKeys))
      },
   }
}
