/*
 * The Fill of the grid cell a node sits straight in, beside its Align content: the color behind everything the cell
 * holds, none until set. In a repeated grid row the fill can be read from the data (the row's item), the color set
 * here then being the fallback. Each change is one undo step. Nothing for a node outside a grid cell.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { cellOfNode } from '../../lib/typst/model/cellAlign'
import { setCellFill } from '../../lib/typst/model/cellFill'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'

// -- Component Imports --
import { BindableField } from './BindableField'
import { ColorField } from './ColorField'

// -- Type Imports --
import type { NodeId } from '../../lib/typst/model/types'

export function CellFillField({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const home = cellOfNode(editing.document, nodeId)
   if (home === null) return null
   const cellId = home.cell.id
   const fill = home.cell.fill
   const setFill = (next: string | null): void => {
      editing.commit(typstPropertyUndoKind(cellId, 'cell-fill'), document => setCellFill(document, cellId, next))
   }
   return (
      <BindableField
         target={{ nodeId: home.grid.id, cellId, property: 'fill' }}
         label={t.typstCellFill}
         reset={fill === undefined ? null : { to: t.typstNoFill, onReset: () => setFill(null) }}
      >
         <ColorField color={fill ?? null} title={t.typstCellFill} noneLabel={t.typstNoFill} onPick={setFill} onClear={() => setFill(null)} />
      </BindableField>
   )
}
