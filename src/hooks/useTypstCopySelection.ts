/*
 * The selection in a repeat's copies, over the compiles the page shows. The linked rings flash once when the page
 * lands an edit of the selected node of a template, so the writer sees what else changed. And when a compile of the
 * document as it is now no longer prints the copy the selection was picked in (a sample switched, an array emptied,
 * a filter set), the selection moves to the repeat itself, never to another copy; a table picked in one of its lines
 * moves to the table, never to another line. A stale or failed compile keeps the last good page and the selection
 * together, so it never moves the selection.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { findNode } from '../lib/typst/model/nodeIndex'
import { isTreeHolder, selectionLeavingCopy, templateHolderOf } from '../lib/typst/press/repeatChrome'

// -- Type Imports --
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'

/** A compile the page was served: the document it compiled, whether it succeeded, and its click map. */
export interface ServedClickMap {
   document: TypstDocument
   ok:       boolean
   clickMap: readonly ClickRegion[]
}

interface PulseState {
   drawn:      TypstDocument | null
   selectedId: NodeId | null
   serial:     number
   isOn:       boolean
}

/** The linked rings' flash: a serial that changes each time the page shows an edit of the selected node of a
 *  template or of the selected table printing a tree, null while there is none to play (another selection since, or a page showing no such edit).
 *  Text typed on the page lands one compile after another, so no landing flashes while `isTyping`. */
export function useLinkedRingPulse(drawn: TypstDocument | null, selectedId: NodeId | null, isTyping = false): number | null {
   const [state, setState] = useState<PulseState>({ drawn, selectedId, serial: 0, isOn: false })
   if (state.drawn !== drawn || state.selectedId !== selectedId) {
      const edited = !isTyping && state.selectedId === selectedId && selectedId !== null && state.drawn !== null && drawn !== null
         && findNode(state.drawn, selectedId)?.node !== findNode(drawn, selectedId)?.node
         && (templateHolderOf(drawn, selectedId) !== null || isTreeHolder(drawn, selectedId))
      setState({ drawn, selectedId, serial: edited ? state.serial + 1 : state.serial, isOn: edited })
   }
   return state.isOn ? state.serial : null
}

/** Moves the selection to the repeat (or the table) once a served compile of `current` no longer prints its copy. */
export function useCopySelectionFollow(served: ServedClickMap | null, current: TypstDocument): void {
   const editing = useTypstEditing()
   const follow = useEffectEvent((clickMap: readonly ClickRegion[]) => {
      const target = selectionLeavingCopy(editing.document, clickMap, editing.selectedId, editing.selectedCopy)
      if (target !== null) editing.select(target.nodeId, undefined, target.copy)
   })
   const isCurrent = served !== null && served.ok && served.document === current
   const clickMap = isCurrent ? served.clickMap : null
   useEffect(() => {
      if (clickMap !== null) follow(clickMap)
   }, [clickMap, editing.selectedId, editing.selectedCopy])
}
