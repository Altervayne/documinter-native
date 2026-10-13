/*
 * A dialog's title row, drawn on the band that ModalFrame paints behind its header slot: the title in band text,
 * an optional icon and subtitle, controls of its own, and a close button. Everything here is a band control, never
 * the accent or the plain text tones (near black on the band in light).
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { X } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

interface ModalHeaderProps {
   title:       ReactNode
   icon?:       ReactNode
   subtitle?:   ReactNode
   /** Band controls before the close button (`Button` with the `band` or `band-active` variant). */
   actions?:    ReactNode
   onClose?:    () => void
   closeLabel?: string
   /** Padding override, to line the title up with a body that is padded wider than `px-4`. */
   className?:  string
}

// #############
// # COMPONENT #
// #############

export function ModalHeader({ title, icon, subtitle, actions, onClose, closeLabel, className }: ModalHeaderProps) {
   return (
      <div data-modal-title-row="" className={clsx('flex items-center gap-2 px-4 py-3 text-band-text', className)}>
         {icon !== undefined && <span className="flex shrink-0 items-center">{icon}</span>}
         <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">{title}</div>
            {subtitle !== undefined && <div className="mt-0.5 text-xs text-band-muted">{subtitle}</div>}
         </div>
         {actions}
         {onClose !== undefined && (
            <button
               type="button"
               onClick={onClose}
               aria-label={closeLabel}
               title={closeLabel}
               className="-my-1 -mr-1.5 inline-flex h-6.5 w-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-band-muted transition-colors hover:bg-band-hover hover:text-band-text"
            >
               <X size={15} />
            </button>
         )}
      </div>
   )
}
