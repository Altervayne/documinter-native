/*
 * The Block panel's Header row field of a table: with a header row or without one, then, while it has one, whether
 * it prints again at the top of every page the table runs onto (the default) or on its first page only. Turning the
 * header row off keeps its cells and lines for when it comes back. One undo step per change.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { setTableHeaderRepeat, setTableHeaderRow } from '../lib/typst/model/bindingOperations'
import { hasTableHeader } from '../lib/typst/model/tableLines'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TableLinesGlyph } from '../atoms/TableLinesGlyph'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// -- Type Imports --
import type { BlockNode } from '../lib/typst/model/types'

type HeaderShown = 'on' | 'off'
type HeaderRepeat = 'repeat' | 'once'

export function TypstTableHeaderField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const tableId = table.id
   const hasHeader = hasTableHeader(table)
   const isDefault = table.headerRow !== false && table.headerRepeat !== false
   // Back to a header row printing on every page, the two settings in one step.
   const resetHeader = (): void => {
      editing.commit(typstPropertyUndoKind(tableId, 'headerRow'), document => {
         const shown = setTableHeaderRow(document, tableId, true)
         const repeated = setTableHeaderRepeat(shown.document, tableId, true)
         return { document: repeated.document, touched: [...new Set([...shown.touched, ...repeated.touched])] }
      }, { coalesce: false })
   }
   return (
      <TypstInspectorField
         label={t.typstTableHeaderRow}
         reset={isDefault ? null : { to: `${t.typstTableHeaderWith}, ${t.typstTableHeaderRepeat}`, onReset: resetHeader }}
      >
         <div className="flex flex-col items-start gap-1.5" data-table-header-row="">
            <SegmentedIconToggle<HeaderShown>
               options={[
                  { value: 'on',  label: t.typstTableHeaderWith,    icon: <TableLinesGlyph name="header-on" /> },
                  { value: 'off', label: t.typstTableHeaderWithout, icon: <TableLinesGlyph name="header-off" /> },
               ]}
               value={hasHeader ? 'on' : 'off'}
               onChange={value => editing.commit(
                  typstPropertyUndoKind(tableId, 'headerRow'),
                  document => setTableHeaderRow(document, tableId, value === 'on'),
                  { coalesce: false },
               )}
               ariaLabel={t.typstTableHeaderRow}
               iconOnly
            />
            {hasHeader && (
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
            )}
         </div>
      </TypstInspectorField>
   )
}
