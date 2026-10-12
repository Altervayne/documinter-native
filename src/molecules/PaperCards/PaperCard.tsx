// -- React Imports --
import type { ReactNode, Ref } from 'react'

// -- Icon Imports --
import { Check, LayoutTemplate, Ruler } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { formatLength, sizeNumbers } from '../../lib/lengthUnits'
import { CUSTOM_PAPER_MAX_MM, CUSTOM_PAPER_MIN_MM, orientedPaperSize, pageSizeMm, paperChoiceName } from '../../lib/typst/paperCatalog'
import { cardOrientation } from '../../lib/typst/paperChoice'

// -- Component Imports --
import { PaperSheet } from './PaperSheet'

// -- Type Imports --
import type { PageShape, PaperChoiceId } from '../../lib/typst/paperCatalog'

interface PaperCardProps {
   id:         PaperChoiceId
   /** The page as it is chosen: the card is drawn as a click on it would leave the page. */
   page:       PageShape
   isSelected: boolean
   isTabStop:  boolean
   cardRef:    Ref<HTMLDivElement>
   onPick:     (id: PaperChoiceId) => void
   /** The tooltip of the template mark; given, the card wears it. */
   templateMarkHint?: string
}

/** One card of the paper grid: the paper's silhouette, its name and its size, rounded for room in the unit the grid
 *  names once. Custom shows the size it holds once chosen, until then what it takes. */
export function PaperCard({ id, page, isSelected, isTabStop, cardRef, onPick, templateMarkHint }: PaperCardProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const isCustom = id === 'custom'
   let art: ReactNode
   let sizeText: string
   if (isCustom && !isSelected) {
      art = <span className="paper-sheet is-any-size" aria-hidden="true"><Ruler size={14} /></span>
      sizeText = t.typstPaperCustomLine
         .replace('{min}', () => formatLength(CUSTOM_PAPER_MIN_MM, lengthFormat))
         .replace('{max}', () => formatLength(CUSTOM_PAPER_MAX_MM, lengthFormat))
   } else {
      const size = isCustom ? pageSizeMm(page) : orientedPaperSize(id, cardOrientation(page, id))
      art = <PaperSheet size={size} scale="common" notToScaleHint={t.typstPaperNotToScale} />
      sizeText = sizeNumbers(size.width, size.height, lengthFormat, 'card')
   }
   return (
      <div
         ref={cardRef}
         role="option"
         aria-selected={isSelected}
         tabIndex={isTabStop ? 0 : -1}
         data-paper-card={id}
         className={clsx('paper-card', isCustom && 'is-custom')}
         onClick={() => onPick(id)}
      >
         <span className="paper-card-art">{art}</span>
         <span className="paper-card-name">{paperChoiceName(id, t)}</span>
         <span className="paper-card-size">{sizeText}</span>
         {templateMarkHint !== undefined && (
            <span className="paper-card-template" title={templateMarkHint} data-paper-template-mark="">
               <LayoutTemplate size={11} aria-hidden="true" />
            </span>
         )}
         {isSelected && <span className="paper-card-check" aria-hidden="true"><Check size={10} strokeWidth={3} /></span>}
      </div>
   )
}
