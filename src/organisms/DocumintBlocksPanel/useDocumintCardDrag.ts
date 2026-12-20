/*
 * Drags a Documint catalog card onto the canvas. A lifted copy of the card follows the pointer; over the canvas it
 * collapses into the puck, and the canvas's own insertion line shows where the block lands: on top of a block, or on a
 * list's Add block row for its end. The line is lit through the bridge's store, so a move renders the blocks whose line
 * changes, not the app. A Two columns card over a column shows the refused puck and a release there does nothing, as
 * does a release off the sheets. Escape cancels the drag.
 */

// -- React Imports --
import { useState } from 'react'

// -- Lib / Hook Imports --
import { documintDropAt, dropLineKey, type DocumintDropTarget } from '../../lib/documintCatalog/dropTarget'
import { isOverCanvasHost, readCanvasDropBoxes } from './canvasDropBoxes'
import { useCardPointerDrag, type CardDragOrigin, type CardPointerDragApi, type CardPointerDragSession } from '../../hooks/useCardPointerDrag'

// -- Type Imports --
import type { DocumintCanvasBridge } from '../../contexts/DocumintCanvasBridge'
import type { DocumintCatalogType } from '../../lib/documintCatalog/entries'
import type { NewBlockPlace } from '../../lib/documintCatalog/clickPlace'

// #########
// # TYPES #
// #########

/** A card on its way to the canvas: the type it inserts, the pointer, the widths its ghost is sized by, whether the
 *  pointer is over the canvas, and whether the spot under it refuses the card. */
export interface DocumintCardDrag {
   type:         DocumintCatalogType
   pointerX:     number
   pointerY:     number
   cardWidth:    number
   catalogWidth: number
   isOverCanvas: boolean
   isRefused:    boolean
}

export interface DocumintCardDragApi extends CardPointerDragApi<DocumintCatalogType> {
   drag: DocumintCardDrag | null
}

// ########
// # HOOK #
// ########

/** A release on a place calls `onDrop` with it. Without a canvas (none shown, or no bridge) a press drags nothing. */
export function useDocumintCardDrag(
   bridge: DocumintCanvasBridge | null,
   onDrop: (type: DocumintCatalogType, place: NewBlockPlace) => void,
): DocumintCardDragApi {
   const [drag, setDrag] = useState<DocumintCardDrag | null>(null)

   function openDrag(type: DocumintCatalogType, origin: CardDragOrigin): CardPointerDragSession | null {
      if (bridge === null || bridge.read() === null) return null
      const targetAt = (pointerX: number, pointerY: number): DocumintDropTarget | null => {
         const canvas = bridge.read()
         return canvas === null ? null : documintDropAt(readCanvasDropBoxes(canvas.host), type, pointerX, pointerY)
      }
      const end = (): void => {
         bridge.dropLine.show(null)
         setDrag(null)
      }
      return {
         move: moveEvent => {
            const { clientX, clientY } = moveEvent
            const canvas = bridge.read()
            const target = targetAt(clientX, clientY)
            bridge.dropLine.show(target?.kind === 'list' ? dropLineKey(target) : null)
            setDrag({
               type,
               pointerX:     clientX,
               pointerY:     clientY,
               cardWidth:    origin.cardWidth,
               catalogWidth: origin.catalogWidth,
               isOverCanvas: canvas !== null && isOverCanvasHost(canvas.host, clientX, clientY),
               isRefused:    target?.kind === 'refused',
            })
         },
         release: upEvent => {
            const target = targetAt(upEvent.clientX, upEvent.clientY)
            end()
            if (target?.kind === 'list') onDrop(type, target)
         },
         cancel: end,
      }
   }

   const { beginDrag, takeDragClick } = useCardPointerDrag(openDrag)
   return { drag, beginDrag, takeDragClick }
}
