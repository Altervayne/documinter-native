// -- React Imports --
import type { ReactElement, ReactNode } from 'react'

// -- Library Imports --
import { CornerDownRight, Minus, Pencil, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { dataTypeLabel } from '../../lib/typst/press/dataLabels'
import { settingsWords } from './changeWords'

// -- Component Imports --
import { WordsAround } from './WordsAround'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { SchemaChange, SchemaChangeKind } from '../../lib/typst/schemas/compareSchemas'

const CHANGE_ICONS: Record<SchemaChangeKind, ReactElement> = {
   added:    <Plus size={14} />,
   renamed:  <Pencil size={14} />,
   moved:    <CornerDownRight size={14} />,
   retyped:  <RefreshCw size={14} />,
   settings: <SlidersHorizontal size={14} />,
   removed:  <Minus size={14} />,
}

function verbOf(kind: SchemaChangeKind, t: T): string {
   switch (kind) {
      case 'added':    return t.schemaChangeAdded
      case 'renamed':  return t.schemaChangeRenamed
      case 'moved':    return t.schemaChangeMoved
      case 'retyped':  return t.schemaChangeRetyped
      case 'settings': return t.schemaChangeSettings
      case 'removed':  return t.schemaChangeRemoved
   }
}

interface ChangeRowsProps {
   changes:   readonly SchemaChange[]
   /** What a change does, in a column of its own. */
   detailOf?: (change: SchemaChange) => ReactNode
}

/** The changes of a schema, one to a row, in plain words. */
export function ChangeRows({ changes, detailOf }: ChangeRowsProps) {
   const { t } = useLang()
   return changes.map(change => (
      <div key={`${change.fieldId} ${change.kind}`} data-change-row={change.kind} className={clsx('grid items-start gap-2 border-t border-border px-3 py-2 text-[12.5px] leading-[18px] text-text first:border-t-0', detailOf === undefined ? 'grid-cols-[16px_106px_minmax(0,1fr)]' : 'grid-cols-[16px_106px_minmax(0,1fr)_minmax(0,1fr)]')}>
         <span className="mt-0.5 text-faint">{CHANGE_ICONS[change.kind]}</span>
         <span className="text-muted">{verbOf(change.kind, t)}</span>
         <span className="min-w-0 break-words">{wordsOf(change, changes, t)}</span>
         {detailOf !== undefined && <span className="min-w-0 text-xs leading-[18px] break-words text-muted">{detailOf(change)}</span>}
      </div>
   ))
}

function wordsOf(change: SchemaChange, changes: readonly SchemaChange[], t: T): ReactNode {
   const { kind, before, after } = change
   if (kind === 'renamed' && before !== undefined && after !== undefined) {
      // The field's place is the business of its own row when it moved as well.
      const isMoved = changes.some(other => other.fieldId === change.fieldId && other.kind === 'moved')
      return <WordsAround text={t.schemaChangeNow} values={isMoved ? { before: before.field.key, after: after.field.key } : { before: before.path, after: after.path }} />
   }
   if (kind === 'moved' && before !== undefined && after !== undefined) return <WordsAround text={t.schemaChangeNow} values={{ before: before.path, after: after.path }} />
   if (kind === 'retyped' && before !== undefined && after !== undefined) {
      const types = { before: dataTypeLabel(before.field.type, t), after: dataTypeLabel(after.field.type, t) }
      return <WordsAround text={t.schemaChangeType} values={{ path: after.path }} plain={types} />
   }
   const placed = after ?? before
   if (placed === undefined) return null
   return <><code className="font-mono text-xs">{placed.path}</code> <span className="text-muted">{kind === 'settings' ? settingsWords(change, t) : dataTypeLabel(placed.field.type, t)}</span></>
}
