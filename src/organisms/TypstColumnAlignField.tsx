/*
 * The Block panel's column alignment of a table: the column holding the caret in the table window (the first
 * column until one is chosen there), named by its header, aligned left, center or right. A column of numbers
 * reads best aligned right.
 */

// -- Icon Imports --
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useRuleBuilder } from '../contexts/ruleBuilder'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { setColumnAlign, tableColumnCount } from '../lib/typst/model/bindingOperations'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'

// -- Type Imports --
import type { BlockNode, ColumnAlign } from '../lib/typst/model/types'

export function TypstColumnAlignField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { focusedCell } = useRuleBuilder()
   const columns = tableColumnCount(table)
   if (columns === 0) return null
   const column = focusedCell !== null && focusedCell.tableId === table.id && focusedCell.column < columns ? focusedCell.column : 0
   const header = (table.richHeaders?.[column] ?? []).map(run => run.text).join('').trim()
   const name = header === '' ? String(column + 1) : header
   return (
      <div className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{t.typstTableColumnAlign}</span>
         <span className="text-xs text-muted">{t.typstTableColumnOf.replace('{name}', () => name)}</span>
         <SegmentedIconToggle<ColumnAlign>
            options={[
               { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
               { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
               { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
            ]}
            value={table.columnAlign?.[column] ?? 'left'}
            onChange={align => editing.commit(typstPropertyUndoKind(table.id, `columnAlign:${column}`), document => setColumnAlign(document, table.id, column, align))}
            ariaLabel={t.typstTableColumnAlign}
            iconOnly
         />
      </div>
   )
}
