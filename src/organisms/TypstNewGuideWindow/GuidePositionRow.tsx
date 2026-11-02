/*
 * The New guide window's Position/Orientation row: the position field with its unit chooser at a fixed narrow width,
 * then the Vertical / Horizontal toggle filling the rest. The line under the row gives the position in millimetres
 * from the edge the guide is measured from, after the percent of the paper when the guide is a percent.
 */

// -- Icon Imports --
import { SeparatorHorizontal, SeparatorVertical } from 'lucide-react'

// -- Type Imports --
import type { GuidePosition, PageGuide } from '../../lib/typst/model/types'
import type { PaperDimensions } from '../../lib/typst/paperCatalog'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useLengthFormat } from '../../hooks/useLengthFormat'
import { decimalText, formatLength } from '../../lib/lengthUnits'
import { guideMillimetres } from '../../lib/typst/model/guideOperations'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { GuidePositionField } from '../../molecules/GuidePositionField'

// #########
// # TYPES #
// #########

interface GuidePositionRowProps {
   axis:             PageGuide['axis']
   at:               GuidePosition
   /** The paper of the template the guide goes on. */
   paper:            PaperDimensions
   onAxisChange:     (axis: PageGuide['axis']) => void
   onPositionChange: (at: GuidePosition) => void
}

// #############
// # COMPONENT #
// #############

export function GuidePositionRow({ axis, at, paper, onAxisChange, onPositionChange }: GuidePositionRowProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const isVertical = axis === 'vertical'
   const length = formatLength(guideMillimetres({ axis, at }, paper), { ...format, unit: 'mm' })
   const help = at.unit === 'percent'
      ? (isVertical ? t.typstGuideHelpPercentVertical : t.typstGuideHelpPercentHorizontal)
         .replace('{percent}', () => `${decimalText(at.value, 4, format.decimalSeparator)} %`)
         .replace('{length}', () => length)
      : (isVertical ? t.typstGuideHelpVertical : t.typstGuideHelpHorizontal).replace('{length}', () => length)

   return (
      <div className="new-guide-field">
         <span className="new-guide-label">{t.typstGuidePositionOrientation}</span>
         <div className="new-guide-position-row">
            <GuidePositionField
               position={at}
               axis={axis}
               paper={paper}
               ariaLabel={t.typstGuidePosition}
               onCommit={onPositionChange}
            />
            <div className="new-guide-orientation">
               <SegmentedIconToggle<PageGuide['axis']>
                  options={[
                     { value: 'vertical', label: t.typstGuideRowVertical, icon: <SeparatorVertical size={14} /> },
                     { value: 'horizontal', label: t.typstGuideRowHorizontal, icon: <SeparatorHorizontal size={14} /> },
                  ]}
                  value={axis}
                  onChange={onAxisChange}
                  ariaLabel={t.typstGuideOrientation}
               />
            </div>
         </div>
         <span data-new-guide-help="" className="new-guide-help">{help}</span>
      </div>
   )
}
