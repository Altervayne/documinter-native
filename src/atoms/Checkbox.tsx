/*
 * The app's checkbox, drawn from the theme tokens in place of the browser's own: a box that fills with the
 * accent and shows a check. A button with the checkbox role, so Space toggles it and it takes the focus like
 * any control; an optional label sits beside it and toggles it too.
 */

// -- React Imports --
import type { CSSProperties, ReactNode } from 'react'

// -- Icon Imports --
import { Check } from 'lucide-react'

// -- Utils Imports --
import { clsx } from '../lib/clsx'

// -- Style Imports --
import './fieldControls.css'

interface CheckboxProps {
   checked:    boolean
   onChange:   (checked: boolean) => void
   /** Shown beside the box; also its accessible name when no `ariaLabel` is given. */
   label?:     ReactNode
   ariaLabel?: string
   disabled?:  boolean
   title?:     string
   className?: string
   /** The box's own class, for a surface that tints it (the document page). */
   boxClassName?: string
   style?:     CSSProperties
}

export function Checkbox({ checked, onChange, label, ariaLabel, disabled, title, className, boxClassName, style }: CheckboxProps) {
   return (
      <button
         type="button"
         role="checkbox"
         aria-checked={checked}
         aria-label={ariaLabel}
         aria-disabled={disabled || undefined}
         title={title}
         className={clsx('app-checkbox', checked && 'is-checked', disabled && 'is-disabled', className)}
         style={style}
         onClick={() => { if (!disabled) onChange(!checked) }}
      >
         <span className={clsx('app-checkbox-box', boxClassName)} aria-hidden="true">
            {checked && <Check size={11} strokeWidth={3} />}
         </span>
         {label !== undefined && <span className="app-checkbox-label">{label}</span>}
      </button>
   )
}
