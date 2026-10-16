// -- Component Imports --
import { ColorSwatchField } from '../../molecules/ColorSwatchField'

interface ColorFieldProps {
   color:     string | null
   title:     string
   noneLabel: string
   onPick:    (color: string) => void
   onClear:   () => void
}

/** A swatch opening the app's color picker, with the color's hex beside it, or "None". */
export function ColorField({ color, title, noneLabel, onPick, onClear }: ColorFieldProps) {
   return (
      <div className="flex items-center gap-2">
         <ColorSwatchField
            value={color ?? 'transparent'}
            title={title}
            ariaLabel={title}
            onChange={onPick}
            onReset={onClear}
            resetLabel={noneLabel}
         />
         <span className="min-w-0 truncate font-mono text-xs text-muted">{color ?? noneLabel}</span>
      </div>
   )
}
