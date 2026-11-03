/*
 * The chip that names an SVG image as a vector drawing, in the neutral muted style of the Locked and Moves with text
 * chips. Inline in a row or a header, or floating over the page, where its style places it.
 */

// -- Icon Imports --
import { Spline } from 'lucide-react'

// -- Type Imports --
import type { CSSProperties } from 'react'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

interface VectorBadgeProps {
   /** Floating draws the chip over the page: absolute at `style`'s point, shadowed, never taking the pointer. */
   floating?: boolean
   style?:    CSSProperties
   /** A smaller chip, for a list row. */
   compact?:  boolean
}

// #############
// # COMPONENT #
// #############

export function VectorBadge({ floating = false, style, compact = false }: VectorBadgeProps) {
   const { t } = useLang()
   return (
      <span
         data-vector-badge=""
         style={style}
         className={clsx(
            'inline-flex h-4 shrink-0 items-center gap-1 rounded-full border border-border bg-raised px-1.5 text-[10px] leading-[14px] font-medium whitespace-nowrap text-muted',
            floating && 'pointer-events-none absolute z-[36] shadow-[0_1px_3px_#0000003d]',
         )}
      >
         <Spline size={compact ? 9 : 10} aria-hidden />
         {t.typstVectorBadge}
      </span>
   )
}
