// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { RotateCcw } from 'lucide-react'

// -- Lib / Context Imports --
import { clsx } from '../lib/clsx'
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

/** A field holding a value off its default: the default's name, and the edit that goes back to it. */
export interface FieldReset {
   to:      string
   onReset: () => void
}

interface TypstInspectorFieldProps {
   label:    string
   children: ReactNode
   /** A line under the control saying what the choice does. */
   help?:    string
   /** Present while the value is off its default: the label turns full contrast and gets a reset arrow. */
   reset?:   FieldReset | null
   /** Content at the end of the label row (an action on the field). */
   trailing?: ReactNode
}

// #############
// # COMPONENT #
// #############

/** One field of a Typst Block panel: its label over its control, and an optional help line. */
export function TypstInspectorField({ label, children, help, reset, trailing }: TypstInspectorFieldProps) {
   const { t } = useLang()
   const resetTitle = reset == null ? '' : t.typstFieldResetTo.replace('{value}', () => reset.to)
   return (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
         <div className="flex min-h-4 items-center gap-1">
            <span data-field-label="" className={clsx('min-w-0 truncate text-[11.5px] leading-4 font-medium', reset == null ? 'text-muted' : 'text-text')}>{label}</span>
            {reset != null && (
               <button
                  type="button"
                  data-field-reset=""
                  title={resetTitle}
                  aria-label={`${label}: ${resetTitle}`}
                  onClick={reset.onReset}
                  className="ml-auto inline-flex h-[18px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted transition-colors hover:bg-control hover:text-text"
               >
                  <RotateCcw size={12} />
               </button>
            )}
            {trailing !== undefined && <span className={clsx('flex shrink-0 items-center', reset == null && 'ml-auto')}>{trailing}</span>}
         </div>
         {children}
         {help !== undefined && <span className="text-[11px] leading-snug text-muted">{help}</span>}
      </div>
   )
}
