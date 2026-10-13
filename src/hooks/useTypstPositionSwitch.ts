/*
 * The Position switch of a placed item, run where the page's geometry is: Stay on page makes a flow item an item of
 * the page template of the page it is drawn on and opens template mode with it selected; Move with text anchors a
 * page template item to the block under its top edge on the page it was selected on and closes template mode with
 * it selected. Either way it keeps its place on that page, in one undo step. The toolbar calls it directly; the
 * Block panel asks through the editing seam, and the page runs the request once.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { findNode } from '../lib/typst/model/nodeIndex'
import { repositionPlaced } from '../lib/typst/model/placedOperations'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { placedCanvasTarget } from '../lib/typst/placedCanvasTarget'
import { planMoveWithText, planStayOnPage } from '../lib/typst/placedPosition'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'

interface PositionSwitchOptions {
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   pages:         readonly TypstPageDescriptor[]
   regions:       readonly ClickRegion[]
   /** The page template of each shown page, by page index. */
   pageMasterIds: readonly NodeId[]
}

/** Switches a placed item between staying on the page and moving with the text. */
export function useTypstPositionSwitch({ drawnDocument, pages, regions, pageMasterIds }: PositionSwitchOptions): (itemId: NodeId, to: 'page' | 'flow') => void {
   const { t } = useLang()
   const { showToast } = useToast()
   const editing = useTypstEditing()
   const { document } = editing

   function switchTo(itemId: NodeId, to: 'page' | 'flow'): void {
      const location = findNode(document, itemId)
      if (location === null || location.node.kind !== 'placed' || drawnDocument === null) return
      const isFlowItem = location.region === 'flow'
      if (isFlowItem !== (to === 'page')) return
      const item = placedCanvasTarget(document, drawnDocument, itemId, editing.selectedPage, regions, isFlowItem ? 'content' : 'template', editing.selectedCopy)
      if (item === null) return

      if (to === 'page') {
         const size = pages[item.page]
         const masterId = pageMasterIds[item.page] ?? document.masters[0].id
         if (size === undefined) return
         const plan = planStayOnPage(item, size, masterId)
         const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => repositionPlaced(current, itemId, plan.target, plan.position), { coalesce: false })
         if (touched.length === 0) return
         editing.enterTemplate(masterId, itemId, item.page)
         editing.notePosition({ itemId, kind: 'page', page: item.page })
         return
      }

      const plan = planMoveWithText(drawnDocument, item, regions)
      if (plan === null) {
         showToast(t.typstPlacedNoAnchorHere, { type: 'warning' })
         return
      }
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => repositionPlaced(current, itemId, plan.target, plan.position), { coalesce: false })
      if (touched.length === 0) return
      editing.leaveTemplate()
      editing.select(itemId, item.page)
      editing.notePosition({ itemId, kind: 'flow', page: item.page })
   }

   // A switch asked from the Block panel runs here, where the geometry is, once per request.
   const { positionRequest } = editing
   const handledSerial = useRef(0)
   const runRequest = useEffectEvent((itemId: NodeId, to: 'page' | 'flow') => switchTo(itemId, to))
   useEffect(() => {
      if (positionRequest === null || positionRequest.serial === handledSerial.current) return
      handledSerial.current = positionRequest.serial
      runRequest(positionRequest.itemId, positionRequest.to)
   }, [positionRequest])

   return switchTo
}
