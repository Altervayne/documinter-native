// -- Icon Imports --
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'

// -- Lib Imports --
import { fieldAt } from '../../lib/typst/model/dataPath'
import { planFieldMove } from '../../lib/typst/model/pressFieldMoves'
import { siblingsAt } from '../../lib/typst/model/pressFields'
import { pressOf } from '../../lib/typst/model/pressLayer'
import { messageText, moveDestinations, moveProblemHint, moveProblemMessage } from '../../lib/typst/press/fieldMoveText'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { DataPath, TypstDocument } from '../../lib/typst/model/types'
import type { DataFieldRow } from '../../lib/typst/press/dataPanelRows'

// The keys shown beside Move up and Move down: Alt with the up and down arrows.
const MOVE_UP_KEYS = `Alt+${String.fromCodePoint(0x2191)}`
const MOVE_DOWN_KEYS = `Alt+${String.fromCodePoint(0x2193)}`

interface FieldRowMenuOptions {
   document: TypstDocument
   row:      DataFieldRow
   t:        T
   onNudge:  (direction: -1 | 1) => void
   onMoveTo: (parentPath: DataPath | null, index: number) => void
   onDelete: () => void
}

/** A field row's right-click menu, the keyboard's way to move: up, down, or into the root or any object or array
 *  of objects. A destination it cannot take stays listed but off, the short reason beside it and the full one in
 *  its tooltip. */
export function fieldRowMenuEntries({ document, row, t, onNudge, onMoveTo, onDelete }: FieldRowMenuOptions): ContextMenuEntry[] {
   const fields = pressOf(document).fields
   const siblingCount = siblingsAt(fields, row.parentPath)?.length ?? 0
   const entries: ContextMenuEntry[] = [
      { label: t.typstDataMoveUp, icon: <ArrowUp size={13} />, shortcut: MOVE_UP_KEYS, disabled: row.index === 0, onSelect: () => onNudge(-1) },
      { label: t.typstDataMoveDown, icon: <ArrowDown size={13} />, shortcut: MOVE_DOWN_KEYS, disabled: row.index >= siblingCount - 1, onSelect: () => onNudge(1) },
      { type: 'separator' },
      { type: 'header', label: t.typstDataMoveTo },
   ]
   for (const destination of moveDestinations(fields)) {
      const { path } = destination
      const index = path === null ? fields.length : fieldAt(fields, path)?.fields?.length ?? 0
      const isHere = path === row.parentPath
      const plan = isHere ? null : planFieldMove(document, row.path, path, index)
      const problem = plan?.problem ?? null
      const message = problem === null ? null : moveProblemMessage(problem, row.path, path, t)
      let label = t.typstDataMoveTop
      let labelContent = null
      if (path !== null) {
         const [before, after = ''] = (destination.isArray ? t.typstDataMoveEachItem : '{name}').split('{name}')
         label = `${before}${path}${after}`
         labelContent = <>{before}<code className="font-mono text-[11.5px]">{path}</code>{after}</>
      }
      entries.push({
         label,
         ...(labelContent === null ? {} : { labelContent }),
         disabled: isHere || problem !== null,
         hint:     isHere ? t.typstDataMoveHintHere : problem === null ? undefined : moveProblemHint(problem, row.path, t),
         title:    message === null ? undefined : messageText(message),
         onSelect: () => onMoveTo(path, index),
      })
   }
   entries.push({ type: 'separator' }, { label: t.typstDataDeleteField, icon: <Trash2 size={13} />, danger: true, onSelect: onDelete })
   return entries
}
