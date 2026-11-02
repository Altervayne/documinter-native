/*
 * The position footer under a Typst workspace, 24 px: on the left the paper of the page in view, the page and the
 * zoom, always there and read-only; on the right the selection's X, Y, W and H, which come in at the right edge and
 * vanish with nothing selected, so selecting never moves what was already there. It reads the page's readout
 * store alone, so it follows a drag without anything above it rendering.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Hook Imports --
import { useCanvasReadout } from '../../hooks/useCanvasReadout'
import { useLengthFormat } from '../../hooks/useLengthFormat'
import { useFooterCommit } from './useFooterCommit'

// -- Utils Imports --
import { formatSize } from '../../lib/lengthUnits'
import { zoomPercentText } from '../../lib/typst/canvasZoom'

// -- Component Imports --
import { FooterSelectionFields } from './FooterSelectionFields'

// -- Style Imports --
import './typstFooterBar.css'

// #############
// # COMPONENT #
// #############

export function TypstFooterBar() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const readout = useCanvasReadout(editing.readout)
   const format = useLengthFormat()
   const commit = useFooterCommit(readout)
   const { paper, page, zoomPercent, selection } = readout
   const [beforeSize, afterSize = ''] = t.typstFooterPaper.split('{size}')
   const zoomText = zoomPercent === null ? null : zoomPercentText(zoomPercent, t.typstZoomPercent)

   return (
      <div
         data-typst-footer=""
         className="relative z-[6] flex h-6 shrink-0 items-center gap-2.5 border-t border-border bg-footer px-2.5 text-[11.5px] leading-none text-muted"
      >
         {paper !== null && (
            <span data-footer-paper="" className="whitespace-nowrap tabular-nums" title={t.typstFooterPaperTitle}>
               {beforeSize.replace('{paper}', () => paper.name)}
               <b className="font-medium text-text">{formatSize(paper.widthMm, paper.heightMm, format)}</b>
               {afterSize.replace('{paper}', () => paper.name)}
            </span>
         )}
         {(page !== null || zoomText !== null) && <span className="h-3 w-px shrink-0 bg-border" />}
         {page !== null && (
            <span data-footer-page="" className="whitespace-nowrap tabular-nums">
               {t.typstFooterPage.replace('{page}', String(page.number)).replace('{count}', String(page.count))}
            </span>
         )}
         {zoomText !== null && (
            <span data-footer-zoom="" className="whitespace-nowrap tabular-nums" title={t.typstZoomTitle.replace('{level}', () => zoomText)}>
               {zoomText}
            </span>
         )}
         <span className="flex-1" />
         {selection !== null && <FooterSelectionFields key={selection.nodeId} selection={selection} onCommit={commit} />}
      </div>
   )
}
