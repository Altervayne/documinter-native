// -- React Imports --
import type { ReactNode } from 'react'

interface TypstInspectorFieldProps {
   label:    string
   children: ReactNode
   /** A line under the control saying what the choice does. */
   help?:    string
}

/** One field of a Typst Block panel: a small-caps label over its control, and an optional help line. */
export function TypstInspectorField({ label, children, help }: TypstInspectorFieldProps) {
   return (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{label}</span>
         {children}
         {help !== undefined && <span className="text-[0.68rem] leading-snug text-muted/70">{help}</span>}
      </div>
   )
}
