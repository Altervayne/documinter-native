/*
 * The edits the Shape section makes on a shape item, each one undo step: a change to the shape's own parameters, to
 * its frame (paint and stroke), to its geometry (a line's length and angle) and to its opacity. A property keeps one
 * undo kind, so a drag through a slider or a picker is one step.
 */

// -- Context Imports --
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Utils Imports --
import { setPlacedFrame, setPlacedGeometry, setPlacedOpacity, setPlacedShape } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'

// -- Type Imports --
import type { PlacedFramePatch, PlacedGeometry } from '../../lib/typst/model/placedOperations'
import type { NodeId, PlacedShape } from '../../lib/typst/model/types'

export interface ShapeEdits {
   /** `isNewKind` makes the change a step of its own, apart from the edits of the same property around it. */
   setFrame:    (patch: PlacedFramePatch, property: string, isNewKind?: boolean) => void
   /** `isNewKind` makes the change a step of its own, apart from the sides or points edits around it. */
   setShape:    (shape: PlacedShape, isNewKind?: boolean) => void
   setGeometry: (geometry: PlacedGeometry, property: string) => void
   setOpacity:  (opacity: number | null) => void
}

export function useShapeEdits(nodeId: NodeId): ShapeEdits {
   const editing = useTypstEditing()
   return {
      setFrame:    (patch, property, isNewKind = false) => {
         editing.commit(typstPropertyUndoKind(nodeId, `frame-${property}`), document => setPlacedFrame(document, nodeId, patch), isNewKind ? { coalesce: false } : undefined)
      },
      setShape:    (shape, isNewKind = false) => {
         editing.commit(typstPropertyUndoKind(nodeId, 'shape'), document => setPlacedShape(document, nodeId, shape), { coalesce: !isNewKind })
      },
      setGeometry: (geometry, property) => { editing.commit(typstPropertyUndoKind(nodeId, property), document => setPlacedGeometry(document, nodeId, geometry)) },
      setOpacity:  opacity => { editing.commit(typstPropertyUndoKind(nodeId, 'opacity'), document => setPlacedOpacity(document, nodeId, opacity)) },
   }
}
