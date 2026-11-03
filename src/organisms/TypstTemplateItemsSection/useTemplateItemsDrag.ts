/*
 * The drag of the Template items list. The source row dims in place while a copy follows the pointer, a drop line
 * marks where the row will land, and the item is ringed on the page for the length of the drag. The line only shows
 * over a row the drag can land on: the item stays in its own layer and page scope. The release asks for one move.
 */

// -- React Imports --
import { useState } from 'react'

// -- DnD Imports --
import { PointerSensor, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core'

// -- Utils Imports --
import { templateItemDropSide, templateItemMove } from '../../lib/typst/templateItemRows'

// -- Type Imports --
import type { NodeId } from '../../lib/typst/model/types'
import type { TemplateItemMove, TemplateItemRow } from '../../lib/typst/templateItemRows'

// #########
// # TYPES #
// #########

export interface DropMark {
   rowId: NodeId
   side:  'before' | 'after'
}

export interface TemplateItemsDrag {
   sensors:      ReturnType<typeof useSensors>
   activeId:     NodeId | null
   dropMark:     DropMark | null
   onDragStart:  (event: DragStartEvent) => void
   onDragOver:   (event: DragOverEvent) => void
   onDragEnd:    (event: DragEndEvent) => void
   onDragCancel: () => void
}

// ########
// # HOOK #
// ########

export function useTemplateItemsDrag(
   rows:        readonly TemplateItemRow[],
   onMove:      (move: TemplateItemMove) => void,
   previewRing: (nodeId: NodeId | null) => void,
): TemplateItemsDrag {
   const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
   const [activeId, setActiveId] = useState<NodeId | null>(null)
   const [overId, setOverId] = useState<NodeId | null>(null)

   const finish = (): void => {
      setActiveId(null)
      setOverId(null)
      previewRing(null)
   }

   const side = activeId !== null && overId !== null ? templateItemDropSide(rows, activeId, overId) : null

   return {
      sensors,
      activeId,
      dropMark: side === null || overId === null ? null : { rowId: overId, side },
      onDragStart: event => {
         setActiveId(String(event.active.id))
         previewRing(String(event.active.id))
      },
      onDragOver: event => setOverId(event.over === null ? null : String(event.over.id)),
      onDragEnd: event => {
         const move = event.over === null ? null : templateItemMove(rows, String(event.active.id), String(event.over.id))
         finish()
         if (move !== null) onMove(move)
      },
      onDragCancel: finish,
   }
}
