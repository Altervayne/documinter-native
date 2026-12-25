/*
 * The pieces of the review's right side: its head, scrolled body and foot, the labels over its boxes, and a row naming
 * one document with what happened to it or will.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { LayoutTemplate } from 'lucide-react'

// -- Atom Imports --
import { KindMark } from '../../atoms/KindMark'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { titleOf } from './reviewWords'

// -- Type Imports --
import type { ReviewEntry } from '../../lib/schemaReview'

interface PaneProps {
   head:     ReactNode
   /** Left and right of the foot. */
   note:     ReactNode
   actions:  ReactNode
   children: ReactNode
}

export function Pane({ head, note, actions, children }: PaneProps) {
   return (
      <>
         <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-[18px] pb-6">
            <div className="mb-3.5 flex items-center gap-[9px]">{head}</div>
            {children}
         </div>
         <div className="flex shrink-0 items-center gap-2 border-t border-border bg-footer px-6 py-[11px]">
            <span className="min-w-0 flex-1 text-xs text-muted">{note}</span>
            {actions}
         </div>
      </>
   )
}

export function PaneTitle({ children }: { children: ReactNode }) {
   return <h2 className="min-w-0 truncate text-base leading-[22px] font-semibold text-text">{children}</h2>
}

export function GroupLabel({ text, count, className = 'px-0.5 pt-3.5 pb-[7px] first:pt-0' }: { text: string; count?: number; className?: string }) {
   return (
      <h3 className={`flex items-center gap-2 text-[10.5px] leading-none font-semibold tracking-[.06em] text-muted uppercase ${className}`}>
         {text}
         {count !== undefined && <span className="text-[11.5px] font-normal tracking-normal">{count}</span>}
      </h3>
   )
}

export function Box({ children }: { children: ReactNode }) {
   return <div className="overflow-hidden rounded-lg border border-border bg-raised">{children}</div>
}

export function EntryMark({ entry, size = 16 }: { entry: Pick<ReviewEntry, 'kind'>; size?: number }) {
   return entry.kind === 'template' ? <LayoutTemplate size={size} className="shrink-0 text-muted" /> : <KindMark kind="typst" press size={size} title={null} />
}

export function EntryRow({ entry, text, children }: { entry: ReviewEntry; text: string; children?: ReactNode }) {
   const { t } = useLang()
   return (
      <div data-review-row={entry.key} className="flex items-center gap-2.5 border-t border-border px-3 py-2.5 text-[12.5px] leading-[17px] text-text first:border-t-0">
         <EntryMark entry={entry} />
         <span className="min-w-0 flex-1">
            <b className="block truncate font-medium">{titleOf(entry, t)}</b>
            <small className="block text-xs text-muted">{text}</small>
         </span>
         {children}
      </div>
   )
}
