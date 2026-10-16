/*
 * Which cell of a line of a table printing a tree was clicked, and what the page does with a line picked. A click in a
 * line selects the table in that line (selectedCopy) and the page rings the cell clicked; which column that was is view
 * state, kept for the line it was clicked in and given back only while that line stays selected, never part of an edit
 * or an undo step. With a line picked the page selects the table whole for its toolbar, width handles and rulers, and
 * draws no ring of its own on it: the cell's ring (treeChrome.ts) stands in.
 */

// -- React Imports --
import { useState } from 'react'

// -- Lib Imports --
import { sameCopy } from '../lib/typst/copyRegions'
import { isTreeHolder } from '../lib/typst/press/repeatChrome'

// -- Type Imports --
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'

interface ClickedCell {
   nodeId: NodeId
   copy:   CopyTrail
   column: number | null
}

export interface TypstTreeCell {
   /** The selected node is a table printing a tree the page can read lines of. */
   isTreeSelected: boolean
   /** ... and it is picked in one of its lines. */
   isLinePicked:   boolean
   /** The copy the page selects the node in: none for a table picked in a line, else the copy picked. */
   pageCopy:       CopyTrail | null
   /** The column clicked in the line picked; null when it is unknown or the selection was made off the page. */
   column:         number | null
   /** Remembers the column clicked in a line of a table. */
   remember:       (nodeId: NodeId, copy: CopyTrail, column: number | null) => void
}

export function useTypstTreeCell(document: TypstDocument, selectedId: NodeId | null, selectedCopy: CopyTrail | null): TypstTreeCell {
   const [clicked, setClicked] = useState<ClickedCell | null>(null)
   const isTreeSelected = selectedId !== null && isTreeHolder(document, selectedId)
   const isLinePicked = isTreeSelected && selectedCopy !== null
   const isRemembered = clicked !== null && clicked.nodeId === selectedId && sameCopy(clicked.copy, selectedCopy)
   return {
      isTreeSelected,
      isLinePicked,
      pageCopy: isLinePicked ? null : selectedCopy,
      column:   isRemembered ? clicked.column : null,
      remember: (nodeId, copy, column) => setClicked({ nodeId, copy, column }),
   }
}
