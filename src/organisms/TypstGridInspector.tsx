/*
 * The Columns section of a grid row: how many columns it has (lowering the count hands the removed cells' content
 * to the last cell kept in each row, never deleting it), the Column widths list tables share, the gap between the
 * columns in millimetres (none by default), and where the cells sit in a row taller than they are (the top by
 * default).
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { setGridColumns } from '../lib/typst/model/trackSizing'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { lengthToPt, ptToMm } from '../lib/typst/pageContentArea'

// -- Component Imports --
import { NumberField } from '../atoms/NumberField'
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

// #############
// # COMPONENT #
// #############

export function TypstGridInspector({ grid, operations }: { grid: GridNode; operations: NodeOperations }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const count = grid.columns.length
   const counts = Array.from({ length: Math.max(MAX_OFFERED_COLUMNS, count) }, (_unused, index) => String(index + 1))
   const gapMm = grid.columnGap === undefined ? 0 : ptToMm(lengthToPt(grid.columnGap))

   function setCount(next: number): void {
      // One id list per commit: the operation runs again against the freshest state, and both runs must mint the
      // same cell ids.
      const ids: NodeId[] = []
      const gridId = grid.id
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         let issued = 0
         return setGridColumns(document, gridId, next, () => {
            while (ids.length <= issued) ids.push(crypto.randomUUID())
            return ids[issued++]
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
            reset={grid.columnGap === undefined ? null : { to: '0 mm', onReset: () => operations.patchNode('grid', { columnGap: undefined }, 'columnGap') }}
         >
            <NumberField
               value={gapMm}
               min={0}
               step={1}
               unit="mm"
               ariaLabel={t.typstGridGap}
               invalidHint={t.fieldNotANumber}
               onCommit={next => { if (next !== null) operations.patchNode('grid', { columnGap: { unit: 'mm', value: next } }, 'columnGap') }}
               className="w-full"
            />
         </TypstInspectorField>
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
      </>
   )
}
