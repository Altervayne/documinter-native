// -- React Imports --
import type { ReactNode } from 'react'

// -- Style Imports --
import './catalogCardPreviews.css'

/** A catalog card's miniature box: paper in both app themes. `variant` is how the miniature sits in it: edge to edge
 *  (`is-full-bleed`), on dark code paper, without vertical padding, pushed to the bottom, or centered. Decorative: the
 *  card's name says what it is. */
export function CatalogThumb({ variant, children }: { variant?: string; children: ReactNode }) {
   return (
      <span className={`catalog-thumb${variant === undefined ? '' : ` ${variant}`}`} aria-hidden="true">
         {children}
      </span>
   )
}
