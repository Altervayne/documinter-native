/*
 * The Columns section of a grid row: how many columns it has (lowering the count hands the removed cells' content
 * to the last cell kept in each row, never deleting it), the Column widths list tables share, the gap between the
 * columns (none by default), and where the cells sit in a row taller than they are (the top by default). A row
 * repeated for each item adds the space between its rows (the flow's block spacing by default) and whether each row
 * is kept on one page (by default).
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Hook Imports --
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Lib Imports --
import { setGridColumns } from '../lib/typst/model/trackSizing'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { enteredLength, formatLength, storedMillimetres } from '../lib/lengthUnits'
import { storedLengthOf } from '../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../lib/typst/paperCatalog'

// -- Component Imports --
import { Checkbox } from '../atoms/Checkbox'
import { LengthField } from '../atoms/LengthField'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstColumnWidthsField } from './TypstColumnWidthsField'

// -- Type Imports --
import type { NodeOperations } from '../hooks/useTypstNodeOperations'
import type { GridNode, NodeId } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

type VerticalAlign = 'top' | 'horizon' | 'bottom'

// #############
// # CONSTANTS #
// #############

const MAX_OFFERED_COLUMNS = 4

const GAP_RANGE = { minMm: 0, maxMm: CUSTOM_PAPER_MAX_MM }

// #############
// # COMPONENT #
// #############

export function TypstGridInspector({ grid, operations }: { grid: GridNode; operations: NodeOperations }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const lengthFormat = useLengthFormat()
   const auto = t.typstCanvasImageHeightAuto
   const count = grid.columns.length
   const counts = Array.from({ length: Math.max(MAX_OFFERED_COLUMNS, count) }, (_unused, index) => String(index + 1))

   function setCount(next: number): void {
      // One id list per commit: the operation runs again against the freshest state, and both runs must mint the
      // same cell ids.
      const ids: NodeId[] = []
      const gridId = grid.id
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         let issued = 0
         return setGridColumns(document, gridId, next, () => {
            if (issued === ids.length) ids.push(crypto.randomUUID())
            issued += 1
            return ids[issued - 1]
         })
      }, { coalesce: false })
   }

   return (
      <>
         <TypstInspectorField label={t.typstGridColumns}>
            <SegmentedIconToggle
               options={counts.map(value => ({ value, label: value }))}
               value={String(count)}
               onChange={value => setCount(Number(value))}
               ariaLabel={t.typstGridColumns}
            />
         </TypstInspectorField>
         <TypstColumnWidthsField nodeId={grid.id} hint={t.typstGridWidthsHint} />
         <TypstInspectorField
            label={t.typstGridGap}
            reset={grid.columnGap === undefined ? null : { to: formatLength(0, lengthFormat), onReset: () => operations.patchNode('grid', { columnGap: undefined }, 'columnGap') }}
         >
            <LengthField
               value={storedLengthOf(grid.columnGap) ?? storedMillimetres(0)}
               range={GAP_RANGE}
               ariaLabel={t.typstGridGap}
               onCommit={next => { if (next !== null) operations.patchNode('grid', { columnGap: enteredLength(next) }, 'columnGap') }}
               className="w-full"
            />
         </TypstInspectorField>
         {grid.repeat !== undefined && (
            <TypstInspectorField
               label={t.typstGridRowGap}
               reset={grid.rowGap === undefined ? null : { to: auto, onReset: () => operations.patchNode('grid', { rowGap: undefined }, 'rowGap') }}
            >
               <LengthField
                  value={storedLengthOf(grid.rowGap)}
                  range={GAP_RANGE}
                  allowEmpty
                  placeholder={auto}
                  ariaLabel={t.typstGridRowGap}
                  onCommit={next => operations.patchNode('grid', { rowGap: next === null ? undefined : enteredLength(next) }, 'rowGap')}
                  className="w-full"
               />
            </TypstInspectorField>
         )}
         <TypstInspectorField
            label={t.typstGridVerticalAlign}
            reset={grid.verticalAlign === undefined ? null : { to: t.typstGridAlignTop, onReset: () => operations.patchNode('grid', { verticalAlign: undefined }, 'verticalAlign') }}
         >
            <SegmentedIconToggle<VerticalAlign>
               options={[
                  { value: 'top',     label: t.typstGridAlignTop },
                  { value: 'horizon', label: t.typstGridAlignCenter },
                  { value: 'bottom',  label: t.typstGridAlignBottom },
               ]}
               value={grid.verticalAlign ?? 'top'}
               onChange={value => operations.patchNode('grid', { verticalAlign: value === 'top' ? undefined : value }, 'verticalAlign')}
               ariaLabel={t.typstGridVerticalAlign}
            />
         </TypstInspectorField>
         {grid.repeat !== undefined && (
            <TypstInspectorField label={t.typstGridRowBreaks} help={t.typstGridKeepRowsHint}>
               <Checkbox
                  checked={grid.splitRows !== true}
                  onChange={checked => operations.patchNode('grid', { splitRows: checked ? undefined : true }, 'splitRows')}
                  label={t.typstGridKeepRows}
               />
            </TypstInspectorField>
         )}
      </>
   )
}
