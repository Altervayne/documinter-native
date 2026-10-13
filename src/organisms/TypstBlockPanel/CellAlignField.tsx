/*
 * The Align content of the grid cell a node sits straight in, as a placed frame's, applying to everything the cell
 * holds. A cell is as tall as its row, so the vertical toggle never dims. Until the cell sets its own, the vertical
 * shows the grid row's Vertical align and says so; once set, Follow the grid row hands it back. Each change is one
 * undo step. Nothing for a node outside a grid cell.
 */

// -- Icon Imports --
import { Rows3 } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstNodeCommands } from '../../hooks/useTypstNodeCommands'

// -- Lib Imports --
import { cellAlignOf, cellOfNode, type CellAlignChange } from '../../lib/typst/model/cellAlign'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { ContentAlignToggles } from '../../molecules/ContentAlignToggles'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { NodeId } from '../../lib/typst/model/types'

export function CellAlignField({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const commands = useTypstNodeCommands()
   const home = cellOfNode(editing.document, nodeId)
   if (home === null) return null
   const cellId = home.cell.id
   const align = cellAlignOf(home.cell, home.grid)

   const change = (next: CellAlignChange): void => commands.setCellAlign(cellId, next)

   return (
      <TypstInspectorField
         label={t.typstCellAlignField}
         help={align.followsRow ? t.typstCellFollowsRow : undefined}
         reset={home.cell.align === undefined ? null : { to: t.typstContentLeft, onReset: () => change({ horizontal: 'left' }) }}
      >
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
   )
}
