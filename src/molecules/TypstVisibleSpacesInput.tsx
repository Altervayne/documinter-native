/*
 * A one-line text field of the Typst Block panel that shows its leading and trailing spaces as faint dots, so a space
 * at the edge of the text is seen and is not lost to a tidy-up. The dots are drawn over the input in the same mono
 * font, where a dot takes the width of a space; the text between them is hidden in the overlay.
 */

// -- Library Imports --
import { clsx } from '../lib/clsx'

// -- Component Imports --
import { PANEL_INPUT_CLASS } from './typstPanelClasses'

interface TypstVisibleSpacesInputProps {
   value:      string
   onChange:   (value: string) => void
   ariaLabel:  string
   disabled?:  boolean
   /** Sizes the field (a width); the input fills it. */
   className?: string
}

const DOT = '\u00B7'

export function TypstVisibleSpacesInput({ value, onChange, ariaLabel, disabled, className }: TypstVisibleSpacesInputProps) {
   const lead = value.length - value.trimStart().length
   const trail = lead === value.length ? 0 : value.length - value.trimEnd().length
   return (
      <span className={clsx('relative block', className)}>
         <input
            type="text"
            value={value}
            disabled={disabled}
            spellCheck={false}
            aria-label={ariaLabel}
            onChange={event => onChange(event.target.value)}
            className={clsx(PANEL_INPUT_CLASS, 'h-7 font-mono', disabled && 'cursor-not-allowed')}
         />
         {lead + trail > 0 && (
            <span data-space-dots="" aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[9px] flex items-center whitespace-pre font-mono text-xs text-faint">
               {DOT.repeat(lead)}<span className="invisible">{value.slice(lead, value.length - trail)}</span>{DOT.repeat(trail)}
            </span>
         )}
      </span>
   )
}
