/*
 * The pieces the error log and the Recovery copies window share: the small-caps section label with its count,
 * the footer bar, the line that asks in the footer before something is deleted, and the empty state.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { CircleCheck, Trash2 } from 'lucide-react'

// -- Component Imports --
import { Button } from '../../atoms/Button'

/** A section of the list, with its count. */
export function LogSectionLabel({ label, count }: { label: string; count: string }) {
   return (
      <div className="flex items-baseline gap-2 border-border bg-panel-head px-3 py-2 text-[0.6rem] font-semibold leading-none tracking-[.05em] uppercase text-muted not-first:border-t">
         {label}
         <span className="text-[11px] font-medium normal-case tracking-normal">{count}</span>
      </div>
   )
}

export function LogFooter({ children }: { children: ReactNode }) {
   return <div className="flex shrink-0 items-center gap-2 border-t border-border bg-footer px-3 py-2">{children}</div>
}

/** Where the list is kept and what it never holds; takes the footer's free width. */
export function LogPrivacy({ text }: { text: string }) {
   return <span className="min-w-0 flex-1 text-[11px] leading-[1.4] text-muted">{text}</span>
}

interface LogConfirmProps {
   text:         string
   cancelLabel:  string
   confirmLabel: string
   onCancel:     () => void
   onConfirm:    () => void
}

/** Asks before a delete that cannot be undone, in the place of the footer's own actions. */
export function LogConfirm({ text, cancelLabel, confirmLabel, onCancel, onConfirm }: LogConfirmProps) {
   return (
      <>
         <span className="min-w-0 flex-1 text-xs leading-[1.4] text-text">{text}</span>
         <Button size="sm" variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
         <Button size="sm" variant="danger" onClick={onConfirm}><Trash2 size={12} />{confirmLabel}</Button>
      </>
   )
}

/** Nothing listed: a green check, the title and an optional line. */
export function LogEmpty({ title, body }: { title: string; body?: string }) {
   return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 py-10 text-center">
         <CircleCheck size={26} className="text-green" />
         <b className="text-[13px] font-semibold text-text">{title}</b>
         {body !== undefined && <span className="text-xs leading-normal text-muted">{body}</span>}
      </div>
   )
}
