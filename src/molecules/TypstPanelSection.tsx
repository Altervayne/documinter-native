// -- React Imports --
import type { ReactNode } from 'react'

interface TypstPanelSectionProps {
   title:    string
   children: ReactNode
}

/** A titled section of a Typst Block panel: a rule above, a small-caps title, then its fields. The first section of
 *  the panel body drops its rule, the panel header already drawing one. */
export function TypstPanelSection({ title, children }: TypstPanelSectionProps) {
   return (
      <section data-panel-section={title} className="flex flex-col gap-4 border-t border-border pt-2.5 first:border-t-0 first:pt-0">
         <span className="text-[0.68rem] font-semibold uppercase tracking-wider text-muted">{title}</span>
         {children}
      </section>
   )
}
