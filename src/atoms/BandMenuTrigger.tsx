// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { bandControlClassName } from '../lib/bandControl'
import { clsx } from '../lib/clsx'

// -- Atom Imports --
import { BandIcon } from './BandButton'

// #########
// # TYPES #
// #########

interface BandMenuTriggerProps {
   open:      boolean
   onClick:   () => void
   /** The menu's name: the whole button, in sans 13 medium. */
   label:     string
   title?:    string
   disabled?: boolean
   /** A 16 px icon, for the menus that fold to it or keep it beside the name (see `folded`, `keepIcon`). Menus
    *  that are only words (File, View, Document) pass none. */
   icon?:     ReactNode
   /** The give-way level that turns this trigger into its icon alone; the label stays its accessible name. */
   folded?:   boolean
   /** Draw the icon beside the label while unfolded (the Binder name), and let a long label truncate. */
   keepIcon?: boolean
}

// #############
// # COMPONENT #
// #############

/** A menu trigger on the band: a 28 px box with no outline and no chevron, band text, the hover fill while it is
 *  hovered or its menu is open. The band is never the accent, so nothing here takes it. */
export function BandMenuTrigger({ open, onClick, label, title, disabled = false, icon, folded = false, keepIcon = false }: BandMenuTriggerProps) {
   const iconOnly = icon !== undefined && folded
   const showIcon = icon !== undefined && (folded || keepIcon)
   return (
      <button
         type="button"
         onClick={onClick}
         title={title ?? label}
         aria-label={iconOnly ? label : undefined}
         aria-haspopup="true"
         aria-expanded={open}
         disabled={disabled}
         data-on={open ? '' : undefined}
         className={clsx(bandControlClassName(iconOnly), keepIcon && !iconOnly && 'max-w-44')}
      >
         {showIcon && <BandIcon>{icon}</BandIcon>}
         {!iconOnly && <span className={keepIcon ? 'truncate' : undefined}>{label}</span>}
      </button>
   )
}
