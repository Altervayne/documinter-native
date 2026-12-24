// -- React Imports --
import type { ReactNode } from 'react'

/** The white strip of a section page: 46 px, a hairline under it. */
export function SectionStrip({ children }: { children?: ReactNode }) {
   return (
      <div data-section-strip="" className="flex h-[46px] shrink-0 items-center gap-2.5 border-b border-border bg-strip px-4 text-[12.5px] text-muted">
         {children}
      </div>
   )
}
