// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { CUSTOM_PAPER_MAX_MM, CUSTOM_PAPER_MIN_MM } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { NumberField } from '../../atoms/NumberField'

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
   const field = (side: keyof PaperDimensions, label: string, id?: string) => (
      <label className="paper-custom-field">
         <span>{label}</span>
         <NumberField
            id={id}
            value={size[side]}
            min={CUSTOM_PAPER_MIN_MM}
            max={CUSTOM_PAPER_MAX_MM}
            unit="mm"
            ariaLabel={`${t.typstPaperCustomSize}: ${label}`}
            invalidHint={t.fieldNotANumber}
            onCommit={value => { if (value !== null) onChange(side, value) }}
            className="w-24"
         />
      </label>
   )
   return (
      <div className="paper-custom" data-paper-custom="">
         <span className="paper-custom-label">{t.typstPaperCustomSize}</span>
         {field('width', t.typstPaperWidth, widthId)}
         {field('height', t.typstPaperHeight)}
         <span className="paper-custom-range">{t.typstPaperCustomRange}</span>
      </div>
   )
}
