// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { TriangleAlert } from 'lucide-react'

// -- Lib Imports --
import { clsx } from '../../../../lib/clsx'
import { nearestSafeAccent, normalizeHex, protectedHueClash, type ProtectedHueId } from '../../../../lib/palette'

// -- Context Imports --
import { useLang } from '../../../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../../../atoms/Button'
import { TextInput } from '../../../../atoms/TextInput'
import { ColorSwatchField } from '../../../../molecules/ColorSwatchField'

// -- Type Imports --
import type { T } from '../../../../lib/i18n'

// #########
// # TYPES #
// #########

interface PaletteAccentFieldProps {
   label:      string
   value:      string
   /** A few ready colors under the field. */
   quickPicks: readonly string[]
   onChange:   (hex: string) => void
   help?:      string
}

// ###########
// # HELPERS #
// ###########

function clashText(id: ProtectedHueId, t: T): string {
   switch (id) {
      case 'template': return t.clashTemplate
      case 'data':     return t.clashData
      case 'overflow': return t.clashOverflow
      case 'red':      return t.clashRed
   }
}

// #############
// # COMPONENT #
// #############

/**
 * An accent input: the app's swatch and picker, the color code (applied as soon as it reads as six hex digits),
 * quick picks, and a warning with a fix when the color comes near a hue the app already uses for something else.
 */
export function PaletteAccentField({ label, value, quickPicks, onChange, help }: PaletteAccentFieldProps) {
   const { t } = useLang()
   // The code as typed, while it is not yet a color; the field shows the applied color otherwise.
   const [draft, setDraft] = useState<string | null>(null)
   const clash = protectedHueClash(value)

   function applyHex(text: string): void {
      const hex = normalizeHex(text)
      if (hex !== null) onChange(hex)
   }

   return (
      <div className="app-colors-field">
         <span className="app-colors-label">{label}</span>
         <div className="palette-accent-row">
            <ColorSwatchField value={value} title={label} ariaLabel={label} onChange={applyHex} />
            <TextInput
               className="w-[7.5rem] font-mono"
               value={draft ?? value}
               aria-label={`${label}: ${t.paletteAccentHex}`}
               spellCheck={false}
               onChange={event => {
                  setDraft(event.target.value)
                  applyHex(event.target.value)
               }}
               onBlur={() => setDraft(null)}
               onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
            />
         </div>
         <div className="palette-quick-swatches" role="group" aria-label={label}>
            {quickPicks.map(hex => (
               <button
                  key={hex}
                  type="button"
                  className={clsx('palette-quick-swatch', hex === value && 'is-selected')}
                  style={{ background: hex }}
                  aria-label={hex}
                  aria-pressed={hex === value}
                  title={hex}
                  onClick={() => onChange(hex)}
               />
            ))}
         </div>
         {clash !== null && (
            <div className="palette-note-warning" data-palette-clash={clash.id}>
               <TriangleAlert size={13} />
               <span className="flex flex-col items-start gap-1.5">
                  {clashText(clash.id, t)}
                  <Button variant="default" size="sm" onClick={() => onChange(nearestSafeAccent(value))}>{t.paletteSafeHue}</Button>
               </span>
            </div>
         )}
         {help !== undefined && <span className="app-colors-help">{help}</span>}
      </div>
   )
}
