/*
 * The position footer's right side: the selection's X, Y, W and H. X and Y count from the paper's left and top
 * edges, as the rulers do; a placed item shows its unrotated frame and edits all four, a flow block shows where the
 * text flow put it, read-only, with a width it can edit only once one is set. Its lock and the canvas mode decide
 * which fields take an edit, as they decide the page's handles.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Utils Imports --
import { decimalText } from '../../lib/lengthUnits'
import { flowWidthRangeMm } from '../../lib/typst/footerGeometry'
import { PT_PER_MM } from '../../lib/typst/pageContentArea'
import { FRAME_SIZE_RANGE } from '../../lib/typst/panelLengths'

// -- Type Imports --
import type { EnteredLength } from '../../lib/lengthUnits'
import type { FooterSelection } from '../../lib/typst/canvasReadout'
import type { FooterKey } from './useFooterCommit'

// -- Component Imports --
import { FooterLengthField } from './FooterLengthField'

// #########
// # TYPES #
// #########

interface FooterSelectionFieldsProps {
   selection: FooterSelection
   onCommit:  (key: FooterKey, length: EnteredLength) => void
}

// #############
// # COMPONENT #
// #############

export function FooterSelectionFields({ selection, onCommit }: FooterSelectionFieldsProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const { box, paperMm } = selection
   const xMm = box.x / PT_PER_MM
   const yMm = box.y / PT_PER_MM
   const widthMm = box.width / PT_PER_MM
   const heightMm = box.height / PT_PER_MM

   if (selection.kind === 'placed') {
      return (
         <span data-footer-selection="placed" className="flex items-center gap-2">
            <FooterLengthField
               mode="edit" label={t.typstFooterX} title={t.typstFooterXTitle} valueMm={xMm}
               range={{ minMm: 0, maxMm: paperMm.width }} disabled={!selection.canMove} onCommit={length => onCommit('x', length)}
            />
            <FooterLengthField
               mode="edit" label={t.typstFooterY} title={t.typstFooterYTitle} valueMm={yMm}
               range={{ minMm: 0, maxMm: paperMm.height }} disabled={!selection.canMove} onCommit={length => onCommit('y', length)}
            />
            <FooterLengthField
               mode="edit" label={t.typstFooterW} title={t.typstPlacedWidth} valueMm={widthMm}
               range={FRAME_SIZE_RANGE} disabled={!selection.canResize} onCommit={length => onCommit('w', length)}
            />
            <FooterLengthField
               mode="edit" label={t.typstFooterH} title={t.typstPlacedHeight} valueMm={heightMm}
               range={FRAME_SIZE_RANGE} disabled={!selection.canResize} onCommit={length => onCommit('h', length)}
            />
         </span>
      )
   }

   const width = selection.flowWidth
   return (
      <span data-footer-selection="flow" className="flex items-center gap-2">
         <FooterLengthField mode="readOnly" label={t.typstFooterX} valueMm={xMm} />
         <FooterLengthField mode="readOnly" label={t.typstFooterY} valueMm={yMm} />
         {width === null || width === 'auto'
            ? <FooterLengthField mode="auto" label={t.typstFooterW} />
            : (
               <FooterLengthField
                  mode="edit"
                  label={t.typstFooterW}
                  title={t.typstPlacedWidth}
                  valueMm={width.percent * width.columnPt / 100 / PT_PER_MM}
                  range={flowWidthRangeMm(width.columnPt)}
                  disabled={!selection.canResize}
                  note={t.typstFooterWidthPercent.replace('{percent}', () => decimalText(width.percent, 1, format.decimalSeparator))}
                  onCommit={length => onCommit('w', length)}
               />
            )}
         <FooterLengthField mode="readOnly" label={t.typstFooterH} valueMm={heightMm} />
      </span>
   )
}
