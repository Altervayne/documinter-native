// -- Icon Imports --
import { Scissors, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { OverflowCue } from '../lib/typst/slotOverflowCue'
import type { PageRect } from '../lib/typst/pageContentArea'

// -- Lib Imports --
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #############
// # CONSTANTS #
// #############

// The clip marker sits on the frame's bottom edge, a quarter of the way in, clear of the text's first words.
const CLIP_MARKER_ACROSS = 0.26

// The line's distance from the frame.
const LINE_GAP_PX = 6

const LABEL_CLASS = 'pointer-events-none absolute z-[25] flex items-center gap-1.5 whitespace-nowrap rounded border border-yellow/45 bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-yellow shadow-lg'

interface TypstOverflowCueProps {
   cue:   OverflowCue
   /** The frame on the page, in page points. */
   box:   PageRect
   scale: number
   /** The words the cue says: Warn's, Shrink's at its floor, and Clip's count. */
   text:  string
   /** Clip speaks only while its frame is being worked on. */
   isActive: boolean
   /** Where the line sits: under the box, or over it for a box at the paper's bottom edge. */
   lineSide?: 'below' | 'above'
}

/** What the editor shows on a frame whose text runs past it: Warn and Shrink at its floor get a yellow ring and a
 *  line under the frame (over it on request), Clip a marker on its bottom edge counting the lines cut off. Chrome,
 *  never printed. */
export function TypstOverflowCue({ cue, box, scale, text, isActive, lineSide = 'below' }: TypstOverflowCueProps) {
   const left = box.x * scale - REGION_PADDING_PX
   const top = box.y * scale - REGION_PADDING_PX
   const width = box.width * scale + REGION_PADDING_PX * 2
   const height = box.height * scale + REGION_PADDING_PX * 2
   if (cue.kind === 'clip') {
      if (!isActive) return null
      return (
         <TypstCanvasLabel className={`${LABEL_CLASS} -translate-x-1/2 -translate-y-1/2`} style={{ left: left + width * CLIP_MARKER_ACROSS, top: top + height }}>
            <Scissors size={12} />
            {text}
         </TypstCanvasLabel>
      )
   }
   return (
      <>
         <div className="pointer-events-none absolute rounded-[2px] shadow-[inset_0_0_0_1.5px_var(--color-yellow)]" style={{ left, top, width, height }} />
         <TypstCanvasLabel
            className={`${LABEL_CLASS}${lineSide === 'above' ? ' -translate-y-full' : ''}`}
            style={{ left, top: lineSide === 'above' ? top - LINE_GAP_PX : top + height + LINE_GAP_PX }}
            flip={{ side: lineSide, gap: LINE_GAP_PX, across: height }}
         >
            <TriangleAlert size={12} />
            {text}
         </TypstCanvasLabel>
      </>
   )
}
