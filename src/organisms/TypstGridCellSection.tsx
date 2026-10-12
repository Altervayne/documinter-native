/*
 * The Grid cell section of the Block panel of a node sitting in a grid cell: the cell's Align content, as a placed
 * frame's, applying to everything the cell holds. A cell is as tall as its row, so the vertical toggle never dims.
 * Until the cell sets its own, the vertical shows the grid row's Vertical align and says so; once set, Follow the
 * grid row hands it back. Each change is one undo step.
 */

// -- Icon Imports --
import { Rows3 } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { cellAlignOf, cellOfNode, setCellAlign, type CellAlignChange } from '../lib/typst/model/cellAlign'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { ContentAlignToggles } from '../molecules/ContentAlignToggles'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPanelSection } from '../molecules/TypstPanelSection'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

export function TypstGridCellSection({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const home = cellOfNode(editing.document, nodeId)
   if (home === null) return null
   const cellId = home.cell.id
   const align = cellAlignOf(home.cell, home.grid)

   const change = (next: CellAlignChange): void => {
      editing.commit(typstPropertyUndoKind(cellId, 'cell-align'), document => setCellAlign(document, cellId, next), { coalesce: false })
   }

   return (
      <TypstPanelSection title={t.typstGridCellSection}>
         <TypstInspectorField label={t.typstContentAlign} help={align.followsRow ? t.typstCellFollowsRow : undefined}>
            <div className="flex flex-col items-start gap-1.5" data-grid-cell-align="">
               <ContentAlignToggles
                  horizontal={align.horizontal}
                  vertical={align.vertical}
                  onHorizontal={horizontal => change({ horizontal })}
                  onVertical={vertical => change({ vertical })}
               />
               {!align.followsRow && (
                  <Button variant="ghost" size="sm" onClick={() => change({ vertical: null })}>
                     <Rows3 size={13} />{t.typstCellFollowRow}
                  </Button>
               )}
            </div>
         </TypstInspectorField>
      </TypstPanelSection>
   )
}
