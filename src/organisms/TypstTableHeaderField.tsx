/*
 * The Block panel's Header row field of a table with a header: printed again at the top of every page the table
 * runs onto, or on its first page only. One undo step per change.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { setTableHeaderRepeat } from '../lib/typst/model/bindingOperations'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// -- Type Imports --
import type { BlockNode } from '../lib/typst/model/types'

type HeaderRepeat = 'repeat' | 'once'

export function TypstTableHeaderField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   if ((table.richHeaders?.length ?? 0) === 0) return null
   const tableId = table.id
   return (
      <TypstInspectorField label={t.typstTableHeaderRow}>
         <SegmentedIconToggle<HeaderRepeat>
            options={[
               { value: 'repeat', label: t.typstTableHeaderRepeat },
               { value: 'once',   label: t.typstTableHeaderOnce },
            ]}
            value={table.headerRepeat === false ? 'once' : 'repeat'}
            onChange={value => editing.commit(
               typstPropertyUndoKind(tableId, 'headerRepeat'),
               document => setTableHeaderRepeat(document, tableId, value === 'repeat'),
               { coalesce: false },
            )}
            ariaLabel={t.typstTableHeaderRow}
         />
      </TypstInspectorField>
   )
}
