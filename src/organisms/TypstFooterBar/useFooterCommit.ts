/*
 * What a commit in the position footer writes, as the Block panel's fields write it (the same undo kinds): X and Y
 * as a placed item's offsets, W and H as its frame size, and a flow block's W as its column percent. X and Y are
 * read off the page, so an edit typed while a compile is pending or a gesture holds the item waits until the page
 * has settled, then counts from what the page shows. The last value typed in each field is the one that lands.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'

// -- Context Imports --
import { useTypstEditingActions } from '../../contexts/TypstEditingContext'

// -- Utils Imports --
import { enteredLength } from '../../lib/lengthUnits'
import { flowWidthPercentForMm, placedOffsetsForPagePosition } from '../../lib/typst/footerGeometry'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { updateLeaf } from '../../lib/typst/model/operations'
import { setPlacedGeometry } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { placedFractions } from '../../lib/typst/placedGeometry'
import { storedWidthPercent } from '../../lib/typst/widthResize'

// -- Type Imports --
import type { TypstEditingActions } from '../../contexts/TypstEditingContext'
import type { EnteredLength } from '../../lib/lengthUnits'
import type { CanvasReadout, FooterSelection } from '../../lib/typst/canvasReadout'
import type { NodeId } from '../../lib/typst/model/types'

// #########
// # TYPES #
// #########

export type FooterKey = 'x' | 'y' | 'w' | 'h'

interface WaitingEdit {
   nodeId: NodeId
   length: EnteredLength
}

// ###########
// # HELPERS #
// ###########

function applyEdit(editing: TypstEditingActions, selection: FooterSelection, key: FooterKey, length: EnteredLength): void {
   const id = selection.nodeId
   if (selection.kind === 'flow') {
      const width = selection.flowWidth
      if (key !== 'w' || width === null || width === 'auto') return
      const percent = flowWidthPercentForMm(length.mm, width.columnPt)
      editing.commit(typstPropertyUndoKind(id, 'blockWidth'), document => updateLeaf(document, id, { blockWidth: storedWidthPercent(percent) }))
      return
   }
   if (key === 'w' || key === 'h') {
      const size = enteredLength(length)
      editing.commit(
         typstPropertyUndoKind(id, key === 'w' ? 'width' : 'height'),
         document => setPlacedGeometry(document, id, key === 'w' ? { width: size } : { height: size }),
      )
      return
   }
   const document = editing.readDocument()
   const node = findNode(document, id)?.node
   if (node?.kind !== 'placed' || selection.drawnOffsets === null) return
   const geometry = placedOffsetsForPagePosition(
      node,
      placedFractions(document, id) ?? [0, 0],
      { frame: selection.box, ...selection.drawnOffsets },
      key === 'x' ? { xMm: length.mm } : { yMm: length.mm },
   )
   editing.commit(typstPropertyUndoKind(id, key === 'x' ? 'dx' : 'dy'), document => setPlacedGeometry(document, id, geometry))
}

// ########
// # HOOK #
// ########

export function useFooterCommit(readout: CanvasReadout): (key: FooterKey, length: EnteredLength) => void {
   const editing = useTypstEditingActions()
   const waiting = useRef(new Map<FooterKey, WaitingEdit>())

   // An edit that waited lands only on the item it was typed for.
   const applyWaiting = useEffectEvent(() => {
      const selection = readout.selection
      const edits = Array.from(waiting.current)
      waiting.current.clear()
      edits.forEach(([key, edit]) => {
         if (selection !== null && selection.nodeId === edit.nodeId) applyEdit(editing, selection, key, edit.length)
      })
   })
   useEffect(() => {
      if (!readout.isSettling && waiting.current.size > 0) applyWaiting()
   }, [readout])

   return (key, length) => {
      const selection = readout.selection
      if (selection === null) return
      if (readout.isSettling) waiting.current.set(key, { nodeId: selection.nodeId, length })
      else applyEdit(editing, selection, key, length)
   }
}
