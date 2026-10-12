// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { ChevronDown } from 'lucide-react'

// -- Library Imports --
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

interface BandMenuTriggerProps {
   open:      boolean
   onClick:   () => void
   icon:      ReactNode
   /** The menu's name; folds away with the other title-bar labels when the bar runs compact. */
   label:     ReactNode
   title?:    string
   disabled?: boolean
   /** The Binder trigger: an outlined chip in sans, its label always shown and truncated. */
   outlined?: boolean
}

// #############
// # COMPONENT #
// #############

/** A menu trigger on the title bar's band: muted at rest, full band text with the band hover when hovered or
 *  open. The band is never the accent, so nothing here takes it. */
export function BandMenuTrigger({ open, onClick, icon, label, title, disabled = false, outlined = false }: BandMenuTriggerProps) {
   return (
      <button
         type="button"
         onClick={onClick}
         title={title}
         disabled={disabled}
         aria-expanded={open}
         className={clsx(
            'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer',
            'disabled:opacity-45 disabled:cursor-not-allowed',
            outlined ? 'max-w-48 border-band-border text-band-text' : 'font-mono border-transparent',
            open
               ? 'bg-band-hover text-band-text'
               : outlined ? 'enabled:hover:bg-band-hover' : 'text-band-muted enabled:hover:text-band-text enabled:hover:bg-band-hover',
         )}
      >
         <span className="shrink-0 flex">{icon}</span>
         {outlined ? <span className="truncate">{label}</span> : <span className="hdr-collapse">{label}</span>}
         <ChevronDown size={11} className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>
   )
}
