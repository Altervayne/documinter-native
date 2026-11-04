/*
 * The position footer under a Typst workspace, 24 px: on the left the paper of the page in view, the page and the
 * zoom, always there and read-only, then the pen's hint while the pen is out; on the right the selection's X, Y, W
 * and H, which come in at the right edge and vanish with nothing selected, so selecting never moves what was
 * already there. It reads the page's readout store alone, so it follows a drag without anything above it rendering.
 */

// -- Icon Imports --
import { PenTool } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstTabState } from '../../contexts/TypstEditingContext'

// -- Hook Imports --
import { useCanvasReadout } from '../../hooks/useCanvasReadout'
import { useLengthFormat } from '../../hooks/useLengthFormat'
import { useFooterCommit } from './useFooterCommit'

// -- Utils Imports --
import { formatSize } from '../../lib/lengthUnits'
import { zoomPercentText } from '../../lib/typst/canvasZoom'

// -- Component Imports --
import { FooterSelectionFields } from './FooterSelectionFields'

// -- Type Imports --
import type { TypstPenMode } from '../../contexts/TypstEditingContext'
import type { T } from '../../lib/i18n'

// -- Style Imports --
import './typstFooterBar.css'

// ###########
// # HELPERS #
// ###########

/** What the pen does with the pointer and the keys right now, its keys in brackets; null with the pen off. */
function penHint(pen: TypstPenMode, t: T): string | null {
   switch (pen) {
      case 'off':     return null
      case 'armed':   return t.typstPenHintArmed
      case 'drawing': return t.typstPenHintDrawing
      case 'editing': return t.typstPenHintEditing
   }
}

/** A hint with each bracketed key drawn as a key. */
function HintText({ text }: { text: string }) {
   // Split on a capture: the keys land at the odd indices.
   return text.split(/\[([^\]]+)\]/).map((part, index) => (index % 2 === 1
      ? <kbd key={index} className="mx-px rounded border border-border bg-control px-1 font-mono text-[10px] leading-[14px] text-text">{part}</kbd>
      : part))
}

// #############
// # COMPONENT #
// #############

export function TypstFooterBar() {
   const { t } = useLang()
   const editing = useTypstTabState()
   const readout = useCanvasReadout(editing.readout)
   const format = useLengthFormat()
   const commit = useFooterCommit(readout)
   const { paper, page, zoomPercent, selection } = readout
   const [beforeSize, afterSize = ''] = t.typstFooterPaper.split('{size}')
   const zoomText = zoomPercent === null ? null : zoomPercentText(zoomPercent, t.typstZoomPercent)
   const hint = penHint(editing.pen, t)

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
         {hint !== null && (
            <>
               <span className="h-3 w-px shrink-0 bg-border" />
               <span data-footer-pen-hint="" className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
                  <PenTool size={12} className="shrink-0 text-accent-text" />
                  <span className="truncate"><HintText text={hint} /></span>
               </span>
            </>
         )}
         <span className="flex-1" />
         {selection !== null && <FooterSelectionFields key={selection.nodeId} selection={selection} onCommit={commit} />}
      </div>
   )
}
