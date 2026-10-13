/*
 * The Block panel's column alignment of a table: the column holding the caret in the table window (the first
 * column until one is chosen there, and again once a row or a column comes or goes), named by its header, aligned
 * left (the default), center or right. A column of numbers reads best aligned right.
 */

// -- Icon Imports --
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useRuleBuilder } from '../contexts/ruleBuilder'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'

// -- Lib Imports --
import { tableColumnCount } from '../lib/typst/model/bindingOperations'
import { tableShapeKey } from '../lib/typst/model/tableShape'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// -- Type Imports --
import type { BlockNode, ColumnAlign } from '../lib/typst/model/types'

export function TypstColumnAlignField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const commands = useTypstNodeCommands()
   const { focusedCell } = useRuleBuilder()
   const { document } = useTypstEditing()
   const columns = tableColumnCount(table)
   if (columns === 0) return null
   const isFocused = focusedCell !== null && focusedCell.tableId === table.id && focusedCell.shape === tableShapeKey(document, table.id)
   const column = isFocused && focusedCell.column < columns ? focusedCell.column : 0
   const header = (table.richHeaders?.[column] ?? []).map(run => run.text).join('').trim()
   const name = header === '' ? String(column + 1) : header
   const choose = (align: ColumnAlign): void => commands.setColumnAlign(table.id, column, align)
   const align = table.columnAlign?.[column] ?? 'left'
   return (
      <TypstInspectorField label={t.typstTableColumnAlign} reset={align === 'left' ? null : { to: t.typstCanvasAlignLeft, onReset: () => choose('left') }}>
         <span className="text-xs text-muted">{t.typstTableColumnOf.replace('{name}', () => name)}</span>
         <SegmentedIconToggle<ColumnAlign>
            options={[
               { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
               { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
               { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
            ]}
            value={align}
            onChange={choose}
            ariaLabel={t.typstTableColumnAlign}
            iconOnly
         />
      </TypstInspectorField>
   )
}
