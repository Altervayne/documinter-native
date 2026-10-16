/*
 * The Block panel's Lines field of a table: All lines, Rows (the default), Header only, None or Custom, icons only,
 * each name in its tooltip. Custom starts from the lines the table prints and opens the lines mode on the page;
 * picked again, or through Edit lines, it reopens the mode. A preset picked over custom lines replaces them at once,
 * and says so when lines were lost. One undo step per change; entering and leaving the mode are none. Under it,
 * Line color: every printed line can take one color read from the data; with none, each line keeps its own.
 */

// -- Icon Imports --
import { Pencil } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'

// -- Lib Imports --
import { hasTableHeader, setTableLines, tableLinesChoice, TABLE_LINES_CHOICES, type TableLinesChoice } from '../lib/typst/model/tableLines'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { tableLinesChoiceLabel } from '../lib/typst/tableLinesWords'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'
import { resolveColors } from '../lib/typst/documintStyle'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TableLinesGlyph } from '../atoms/TableLinesGlyph'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { BindableField } from './TypstBlockPanel/BindableField'

// -- Type Imports --
import type { BlockNode } from '../lib/typst/model/types'

export function TypstTableLinesField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const commands = useTypstNodeCommands()
   const { showToast } = useToast()
   const tableId = table.id
   const choice = tableLinesChoice(table)
   const hasHeader = hasTableHeader(table)
   const undoKind = typstPropertyUndoKind(tableId, 'lines')

   function pick(next: TableLinesChoice): void {
      if (next === 'custom') {
         commands.enterLines(tableId)
         return
      }
      if (next === choice) return
      let lostLines = false
      editing.commit(undoKind, document => {
         const change = setTableLines(document, tableId, next)
         lostLines = change.lostLines
         return change.result
      }, { coalesce: false })
      editing.leaveLines()
      if (lostLines) showToast(t.typstTableLinesReplaced.replace('{preset}', () => tableLinesChoiceLabel(next, t)))
   }

   return (
      <>
         <TypstInspectorField label={t.typstTableLines} reset={choice === 'rows' ? null : { to: tableLinesChoiceLabel('rows', t), onReset: () => pick('rows') }}>
            <SegmentedIconToggle<TableLinesChoice>
               options={TABLE_LINES_CHOICES.map(option => {
                  const isDisabled = option === 'header' && !hasHeader
                  return {
                     value:    option,
                     label:    tableLinesChoiceLabel(option, t),
                     icon:     <TableLinesGlyph name={option} />,
                     disabled: isDisabled,
                     title:    isDisabled ? t.typstTableLinesHeaderNone : undefined,
                  }
               })}
               value={choice}
               onChange={pick}
               ariaLabel={t.typstTableLines}
               iconOnly
            />
            {choice === 'custom' && editing.linesMode !== tableId && (
               <div>
                  <Button variant="ghost" size="sm" onClick={() => commands.enterLines(tableId)}><Pencil size={13} />{t.typstTableLinesEdit}</Button>
               </div>
            )}
         </TypstInspectorField>
         <BindableField
            target={{ nodeId: tableId, property: 'lineColor' }}
            label={t.typstLinesColorTitle}
            fallbackHelp={path => t.typstLineColorHelp.replace('{field}', () => path)}
         >
            <div className="flex items-center gap-2 text-xs text-text">
               <span className="size-4 shrink-0 rounded-[3px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.18)]" style={{ background: resolveColors(TYPST_DOCUMENT_LOOK.docTheme).border }} />
               <span className="min-w-0 truncate">{t.typstLineColorOwn}</span>
               <span className="shrink-0 text-muted">({t.typstLinesColorRule})</span>
            </div>
         </BindableField>
      </>
   )
}
