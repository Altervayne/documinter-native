// -- React Imports --
import type { ReactNode } from 'react'

// -- Component Imports --
import { Button } from '../../atoms/Button'

interface SectionHeadProps {
   label:       string
   /** A figure after the label (how many images the list holds). */
   count?:      number
   actionLabel: string
   /** The action's glyph; a plus when omitted. */
   actionIcon:  ReactNode
   onAction:    () => void
   disabled?:   boolean
   /** A menu button after the action. */
   menu?:       ReactNode
}

/** A Data panel section's header: its name, and one action at the end. */
export function SectionHead({ label, count, actionLabel, actionIcon, onAction, disabled, menu }: SectionHeadProps) {
   return (
      <div className="-mx-2 mb-1 flex h-8 shrink-0 items-center justify-between gap-2 border-y border-border bg-panel-head pl-3 pr-1.5 first:-mt-1.5 first:border-t-0">
         <span className="text-[0.6rem] font-semibold uppercase tracking-wider text-muted">
            {label}
            {count !== undefined && <span className="ml-1.5 font-mono font-normal normal-case tracking-normal">{count}</span>}
         </span>
         <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="sm" className="px-2 py-0.5" disabled={disabled} onClick={onAction}>{actionIcon}{actionLabel}</Button>
            {menu}
         </div>
      </div>
   )
}
