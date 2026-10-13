// -- React Imports --
import type { MouseEvent, ReactNode, Ref } from 'react'

// -- Library Imports --
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

/** `quiet`: a frequent action shown at rest in the faint tone, lifted to muted while its header is hovered (the
 *  header carries Tailwind's `group`). `normal`: muted at rest (More). `band`: on a window header's band. */
export type HeaderActionTone = 'quiet' | 'normal' | 'band'

interface HeaderActionButtonProps {
   label:    string
   icon:     ReactNode
   onClick:  (event: MouseEvent<HTMLButtonElement>) => void
   tone?:    HeaderActionTone
   /** Its menu is open: drawn as hovered. */
   open?:    boolean
   disabled?: boolean
   /** The tooltip, when it says more than the label (a shortcut). */
   title?:   string
   ref?:     Ref<HTMLButtonElement>
}

// #############
// # COMPONENT #
// #############

/** An icon action in a panel, pane or window header. It stops the press so the header's own drag never starts
 *  from it. */
export function HeaderActionButton({ label, icon, onClick, tone = 'normal', open = false, disabled = false, title, ref }: HeaderActionButtonProps) {
   return (
      <button
         ref={ref}
         type="button"
         aria-label={label}
         title={title ?? label}
         aria-expanded={open ? true : undefined}
         disabled={disabled}
         onPointerDown={event => event.stopPropagation()}
         onClick={onClick}
         className={clsx(
            'shrink-0 w-6 h-6 inline-flex items-center justify-center rounded-[5px] border-0 bg-transparent cursor-pointer transition-colors',
            'disabled:opacity-40 disabled:cursor-not-allowed',
            tone === 'band'
               ? clsx(open ? 'text-band-text bg-band-hover' : 'text-band-muted', 'enabled:hover:text-band-text enabled:hover:bg-band-hover')
               : clsx(
                  open ? 'text-text bg-hover' : tone === 'quiet' ? 'text-faint group-hover:text-muted' : 'text-muted',
                  'enabled:hover:text-text enabled:hover:bg-hover',
               ),
         )}
      >
         {icon}
      </button>
   )
}
