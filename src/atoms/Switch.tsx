/*
 * The app's on/off switch, drawn from the theme tokens: a 30 by 18 pill with a knob, the accent when it is on. A
 * button with the switch role, so Space toggles it and it takes the focus like any control. Settings uses it for the
 * view settings that are plain on/off.
 */

// -- Utils Imports --
import { clsx } from '../lib/clsx'

interface SwitchProps {
   checked:   boolean
   onChange:  (checked: boolean) => void
   /** The accessible name: the setting the switch belongs to. */
   ariaLabel: string
   disabled?: boolean
}

export function Switch({ checked, onChange, ariaLabel, disabled = false }: SwitchProps) {
   return (
      <button
         type="button"
         role="switch"
         aria-checked={checked}
         aria-label={ariaLabel}
         disabled={disabled}
         onClick={() => onChange(!checked)}
         className={clsx(
            'relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-fill',
            checked ? 'bg-accent-fill' : 'bg-faint',
         )}
      >
         <span
            aria-hidden="true"
            className={clsx(
               'absolute top-0.5 size-3.5 rounded-full transition-[left] duration-120',
               checked ? 'left-3.5 bg-on-accent' : 'left-0.5 bg-white',
            )}
         />
      </button>
   )
}
