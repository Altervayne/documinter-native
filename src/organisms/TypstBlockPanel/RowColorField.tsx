/*
 * The text color of a table's repeated rows, their own over Body's or read from each item, their own then the fallback.
 * The header and the rows that do not repeat never take it. Nothing for a table whose rows do not repeat.
 */

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { itemPathOf } from '../../lib/typst/model/dataPath'
import { setRowColor } from '../../lib/typst/model/bindingOperations'
import { repeatedRangeOf } from '../../lib/typst/model/tableLines'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { shownStyles } from '../../lib/typst/styles/accent'
import { resolvedBlock } from '../../lib/typst/styles/resolve'
import { styleName } from '../../lib/typst/styles/styleName'

// -- Component Imports --
import { ColorControl } from '../TypstStylesPanel/StyleControls'
import { BlockBinding } from './BindableField'

// -- Type Imports --
import type { BlockNode, StyleColor } from '../../lib/typst/model/types'

// -- Style Imports --
import '../TypstStylesPanel/stylesPanel.css'

export function RowColorField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const range = repeatedRangeOf(table)
   if (range === null) return null
   const resolved = resolvedBlock(editing.document, 'table', { color: range.color })
   const name = styleName(t, resolved.styleId, editing.document.styles)
   const write = (color: StyleColor | undefined): void => {
      editing.commit(typstPropertyUndoKind(table.id, 'rowColor'), document => setRowColor(document, table.id, range.row, color), { coalesce: false })
   }
   return (
      <BlockBinding
         target={{ nodeId: table.id, row: range.row, property: 'color' }}
         fallbackHelp={path => `${t.typstRowTextColorHelp} ${t.typstFallbackColorHelp.replace('{field}', () => itemPathOf(path)?.inItem ?? path)}`}
         tagsFallback
      >
         {binding => (
            <ColorControl
               label={t.typstRowTextColor}
               resetLabel={t.typstTextColorBack.replace('{style}', name)}
               styles={shownStyles(editing.document.styles, editing.document.press)}
               binding={binding}
               field={{
                  name:         'rowColor',
                  shown:        resolved.color,
                  follows:      resolvedBlock(editing.document, 'table', {}).color,
                  followedName: name,
                  set:          write,
                  reset:        () => write(undefined),
               }}
            />
         )}
      </BlockBinding>
   )
}
