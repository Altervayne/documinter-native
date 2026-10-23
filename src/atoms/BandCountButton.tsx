/*
 * A band button that carries a count: the error and recovery counts. An icon, then the count in a pill, inside one
 * 28 px box that grows with its content (57 px at one digit: 9 px left, 8 right, a 6 px gap, an 18 px pill). The
 * hover fill contains all of it. Tight (the last give-way level) drops it to 51 px: 8 / 7 px padding, a 4 px gap, a
 * 16 px pill.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { clsx } from '../lib/clsx'
import { ONE_LINE_LEADING } from '../lib/oneLineText'

// -- Atom Imports --
import { BandIcon } from './BandButton'
import { CountDigits } from './CountDigits'

// #########
// # TYPES #
// #########

interface BandCountButtonProps {
   icon:    ReactNode
   count:   number
   title:   string
   onClick: () => void
   /** The last give-way level: the narrower box. */
   tight?:  boolean
}

// #############
// # COMPONENT #
// #############

export function BandCountButton({ icon, count, title, onClick, tight = false }: BandCountButtonProps) {
   return (
      <button
         type="button"
         onClick={onClick}
         title={title}
         aria-label={title}
         className={clsx(
            'group shrink-0 h-7 inline-flex items-center rounded-md border-0 bg-transparent text-band-text cursor-pointer transition-colors duration-120',
            'font-sans text-[13px] font-medium whitespace-nowrap hover:bg-band-hover', ONE_LINE_LEADING,
            tight ? 'gap-1 pl-2 pr-[7px]' : 'gap-1.5 pl-[9px] pr-2',
         )}
      >
         <BandIcon>{icon}</BandIcon>
         <span
            data-band-count=""
            className={clsx(
               'grid place-items-center rounded-full bg-band-text/20 font-sans text-[11.5px] leading-none font-semibold',
               tight ? 'min-w-4 h-4 px-1' : 'min-w-[18px] h-[18px] px-[5px]',
            )}
         >
            <CountDigits value={count} fontSize={11.5} />
         </span>
      </button>
   )
}
