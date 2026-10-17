/*
 * The one button of the band's first row: a 28 px control box, a 16 px icon, a sans 13 medium label, no outline.
 * "On" (a menu open, a toggle engaged, the Main menu shown) is the hover fill and nothing else. The menu triggers
 * (BandMenuTrigger) and the count buttons (BandCountButton) wear the same box, so the row reads as one family.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { bandControlClassName } from '../lib/bandControl'

// #########
// # STYLE #
// #########

/** The icon slot: muted at rest, full band text on hover or while the control is on. */
export function BandIcon({ children }: { children: ReactNode }) {
   return <span className="shrink-0 flex text-band-muted group-enabled:group-hover:text-band-text group-data-[on]:text-band-text">{children}</span>
}

// #########
// # TYPES #
// #########

interface BandButtonProps {
   /** A 16 px icon. */
   icon:       ReactNode
   /** The words. Null draws the icon alone, and the label becomes the accessible name. */
   label:      string | null
   /** The name for an icon-only button, and the tooltip: defaults to the label. */
   name:       string
   title?:     string
   onClick:    () => void
   on?:        boolean
   disabled?:  boolean
}

// #############
// # COMPONENT #
// #############

export function BandButton({ icon, label, name, title, onClick, on = false, disabled = false }: BandButtonProps) {
   return (
      <button
         type="button"
         onClick={onClick}
         disabled={disabled}
         title={title ?? name}
         aria-label={label === null ? name : undefined}
         aria-pressed={on ? true : undefined}
         data-on={on ? '' : undefined}
         className={bandControlClassName(label === null)}
      >
         <BandIcon>{icon}</BandIcon>
         {label !== null && <span>{label}</span>}
      </button>
   )
}
