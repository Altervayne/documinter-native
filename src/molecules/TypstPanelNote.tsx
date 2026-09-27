// -- React Imports --
import type { ReactNode } from 'react'

interface TypstPanelNoteProps {
   icon:     ReactNode
   children: ReactNode
   /** 'warning' for a refusal or a problem. */
   tone?:    'plain' | 'warning'
}

const TONE_CLASSES = {
   plain:    'border-border bg-el/50 text-muted/70',
   warning:  'border-yellow/40 bg-yellow/10 text-yellow',
} as const

/** A boxed note in a Typst Block panel, with its icon. */
export function TypstPanelNote({ icon, children, tone = 'plain' }: TypstPanelNoteProps) {
   return (
      <div className={`flex gap-2 rounded-md border px-2.5 py-2 text-[0.7rem] leading-relaxed ${TONE_CLASSES[tone]}`}>
         <span className={`mt-0.5 shrink-0 ${tone === 'plain' ? 'text-muted' : ''}`}>{icon}</span>
         <span>{children}</span>
      </div>
   )
}
