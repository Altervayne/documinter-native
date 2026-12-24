/*
 * The parts a line of the Written view is made of, whichever state it is in.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { ChevronDown, ChevronRight, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { indentOf } from './lineLayout'
import { usesText } from './writtenWords'

// -- Type Imports --
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'
import type { ChangeMark } from './changeMarks'

const BAR_CLASS: Record<ChangeMark['tone'], string> = { added: 'bg-green', changed: 'bg-yellow', removed: 'bg-red' }

/** How many places print the field at most. An object prints nothing itself. */
export function UsesCell({ uses, isObject }: { uses: FieldUses | undefined; isObject: boolean }) {
   const { t } = useLang()
   if (isObject) return <span />
   return <span title={usesText(uses, t)} className={clsx('pr-2.5 text-right text-[11.5px] text-muted', uses === undefined && 'italic opacity-85')}>{uses?.count ?? 0}</span>
}

export function ChangeBar({ mark }: { mark: ChangeMark | undefined }) {
   return <span title={mark?.text} data-change={mark?.tone} className={clsx('self-stretch', mark !== undefined && BAR_CLASS[mark.tone])} />
}

export function FoldButton({ isFolded, onToggle }: { isFolded: boolean; onToggle: () => void }) {
   const { t } = useLang()
   const label = isFolded ? t.schemaUnfold : t.schemaFold
   return (
      <button
         type="button"
         tabIndex={-1}
         aria-label={label}
         title={label}
         aria-expanded={!isFolded}
         onClick={event => { event.stopPropagation(); onToggle() }}
         className="cursor-pointer px-[3px] py-1 text-muted hover:text-text"
      >
         {isFolded ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
      </button>
   )
}

/** The hairlines of the groups a line stands in. */
export function Guides({ depth }: { depth: number }) {
   return Array.from({ length: depth }, (_, level) => <i key={level} className="absolute inset-y-0 w-px bg-border" style={{ left: `calc(${indentOf(level)} + 3px)` }} />)
}

/** What is wrong, under its line, with the way out of it. */
export function LineNote({ depth, text, children }: { depth: number; text: string; children?: ReactNode }) {
   return (
      <div role="status" className="flex items-center gap-[7px] pr-5 pb-[5px] font-sans text-xs leading-5 text-yellow" style={{ paddingLeft: `calc(${indentOf(depth)} + 87px)` }}>
         <TriangleAlert size={13} className="shrink-0" />
         <span>{text}</span>
         {children}
      </div>
   )
}
