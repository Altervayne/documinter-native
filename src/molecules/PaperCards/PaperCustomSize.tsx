// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Lib Imports --
import { enteredMillimetres, formatLength, storedMillimetres } from '../../lib/lengthUnits'
import { CUSTOM_PAPER_MAX_MM, CUSTOM_PAPER_MIN_MM, CUSTOM_PAPER_RANGE } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'

// -- Type Imports --
import type { PaperDimensions } from '../../lib/typst/paperCatalog'

interface PaperCustomSizeProps {
   size:     PaperDimensions
   onChange: (side: keyof PaperDimensions, millimetres: number) => void
   /** The Width input's id, so the grid can focus it when Custom is picked. */
   widthId:  string
}

/** Custom's Width and Height under the paper grid, a notch pointing up at the Custom card. */
export function PaperCustomSize({ size, onChange, widthId }: PaperCustomSizeProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const field = (side: keyof PaperDimensions, label: string, id?: string) => (
      <label className="paper-custom-field">
         <span>{label}</span>
         <LengthField
            id={id}
            value={storedMillimetres(size[side])}
            range={CUSTOM_PAPER_RANGE}
            ariaLabel={`${t.typstPaperCustomSize}: ${label}`}
            onCommit={value => { if (value !== null) onChange(side, enteredMillimetres(value)) }}
            className="w-24"
         />
      </label>
   )
   return (
      <div className="paper-custom" data-paper-custom="">
         <span className="paper-custom-label">{t.typstPaperCustomSize}</span>
         {field('width', t.typstPaperWidth, widthId)}
         {field('height', t.typstPaperHeight)}
         <span className="paper-custom-range">
            {t.typstPaperCustomRange
               .replace('{min}', () => formatLength(CUSTOM_PAPER_MIN_MM, lengthFormat))
               .replace('{max}', () => formatLength(CUSTOM_PAPER_MAX_MM, lengthFormat))}
         </span>
      </div>
   )
}
