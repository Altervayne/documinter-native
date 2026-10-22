// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Check, Copy } from 'lucide-react'

// -- Lib Imports --
import { decodePalette, encodePalette, type PaletteInputs } from '../../../../lib/palette'

// -- Context Imports --
import { useLang } from '../../../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../../../atoms/Button'
import { TextInput } from '../../../../atoms/TextInput'

// #########
// # TYPES #
// #########

interface PaletteShareFieldProps {
   inputs:  PaletteInputs
   onApply: (inputs: PaletteInputs) => void
}

// #############
// # COMPONENT #
// #############

/** The palette as its share line, with Copy, and a field that applies a pasted line as soon as it reads as one.
 *  A line that does not is named so on Enter or when the field is left. */
export function PaletteShareField({ inputs, onApply }: PaletteShareFieldProps) {
   const { t } = useLang()
   const share = encodePalette(inputs)
   const [copiedShare, setCopiedShare] = useState<string | null>(null)
   const [pasted, setPasted] = useState('')
   const [invalid, setInvalid] = useState(false)

   function handleCopy(): void {
      if (navigator.clipboard === undefined) {
         console.error('No clipboard to copy the palette to')
         return
      }
      void navigator.clipboard.writeText(share).then(() => setCopiedShare(share), (failure: unknown) => {
         console.error('Could not copy the palette', failure)
      })
   }

   function handlePastedChange(text: string): void {
      setPasted(text)
      const decoded = decodePalette(text)
      if (decoded !== null) {
         setInvalid(false)
         onApply(decoded)
      }
   }

   function judgePasted(): void {
      setInvalid(pasted.trim() !== '' && decodePalette(pasted) === null)
   }

   const copied = copiedShare === share
   return (
      <>
         <div className="palette-share-row">
            <TextInput className="flex-1 font-mono" value={share} readOnly aria-label={t.paletteShareCode} onFocus={event => event.currentTarget.select()} />
            <Button variant="default" size="sm" onClick={handleCopy}>
               {copied ? <Check size={13} /> : <Copy size={13} />}
               {copied ? t.paletteCopied : t.paletteCopy}
            </Button>
         </div>
         <TextInput
            className="w-full font-mono"
            value={pasted}
            placeholder={`${t.palettePaste}: dmp1...`}
            aria-label={t.palettePaste}
            aria-invalid={invalid || undefined}
            spellCheck={false}
            onChange={event => handlePastedChange(event.target.value)}
            onBlur={judgePasted}
            onKeyDown={event => { if (event.key === 'Enter') judgePasted() }}
         />
         {invalid && <span className="palette-invalid" role="alert">{t.paletteInvalid}</span>}
      </>
   )
}
