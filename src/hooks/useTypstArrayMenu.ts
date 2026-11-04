/*
 * The array menu of a Repeat with no array, over the page: opened by its hairline's "Repeat: choose the array", or
 * by itself for a Repeat just inserted (useTypstInsertion asks for it) once the page shows that Repeat's hairline
 * and while the Repeat is still the selection. The request goes with the selection.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'
import type { RefObject } from 'react'

// -- Context Imports --
import { useTypstEditingActions, useTypstTabState } from '../contexts/TypstEditingContext'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

export interface TypstArrayMenu {
   /** The open menu: its Repeat and where it opens on screen, null when closed. */
   menu:  { repeatId: NodeId; x: number; y: number } | null
   /** Opens the menu under a box on screen (the hairline's button). */
   open:  (repeatId: NodeId, anchor: DOMRect) => void
   close: () => void
}

// The menu's gap under the button it opens from.
const MENU_GAP_PX = 4

/** `drawn` changes each time the page shows a new compile, when an asked menu looks for its hairline again. */
export function useTypstArrayMenu(scrollRef: RefObject<HTMLElement | null>, drawn: unknown): TypstArrayMenu {
   const { requestArrayMenu } = useTypstEditingActions()
   const { arrayMenuFor, selectedId } = useTypstTabState()
   const [menu, setMenu] = useState<TypstArrayMenu['menu']>(null)
   const open = (repeatId: NodeId, anchor: DOMRect): void => setMenu({ repeatId, x: anchor.left, y: anchor.bottom + MENU_GAP_PX })

   const openAsked = useEffectEvent((repeatId: NodeId) => {
      if (selectedId !== repeatId) {
         requestArrayMenu(null)
         return
      }
      const button = scrollRef.current?.querySelector(`[data-repeat-choose="${CSS.escape(repeatId)}"]`) ?? null
      if (button === null) return
      requestArrayMenu(null)
      open(repeatId, button.getBoundingClientRect())
   })
   useEffect(() => {
      if (arrayMenuFor !== null) openAsked(arrayMenuFor)
   }, [arrayMenuFor, drawn])

   return { menu, open, close: () => setMenu(null) }
}
