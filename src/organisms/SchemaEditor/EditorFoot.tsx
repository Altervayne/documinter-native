// -- React Imports --
import type { ReactNode } from 'react'

interface EditorFootProps {
   /** Each key with what it does. */
   hints:     readonly (readonly [string, string])[]
   children?: ReactNode
}

/** The line under a view: the keys it answers to. */
export function EditorFoot({ hints, children }: EditorFootProps) {
   return (
      <div className="flex shrink-0 flex-wrap items-center gap-x-[18px] border-t border-border bg-footer px-5 py-1.5 font-sans text-xs leading-5 text-muted">
         {hints.map(([key, text]) => (
            <span key={key} className="inline-flex items-center gap-2">
               <kbd className="rounded border border-border bg-control px-1.5 font-mono text-[10.5px] text-text">{key}</kbd>
               {text}
            </span>
         ))}
         {children}
      </div>
   )
}
