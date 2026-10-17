/*
 * The pieces the floating windows that remain share with the error log and Recovery copies sections: the footer
 * bar and the empty state.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { CircleCheck } from 'lucide-react'

export function LogFooter({ children }: { children: ReactNode }) {
   return <div className="flex shrink-0 items-center gap-2 border-t border-border bg-footer px-3 py-2">{children}</div>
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
