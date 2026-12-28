// -- Type Imports --
import type { RawStubView } from '../lib/typst/rawQuarantine'
import type { QuarantineState } from '../lib/typst/quarantineCompile'

// -- Icon Imports --
import { ArrowRight, CircleDot } from 'lucide-react'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { TypstRawStubChrome } from './TypstRawStubChrome'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

const PENDING_FRAME_CLASSES = 'bg-yellow/7 outline-2 outline-dashed outline-[#d97706] -outline-offset-2'

// Closer than this to the page top, the pending tag would sit past a clipped page edge, so it tucks inside.
const TAG_ROOM_ABOVE_PX = 20

// #############
// # COMPONENT #
// #############

interface TypstQuarantineFrameProps {
   /** The block's padded region box, in rendered page pixels. */
   box:         { left: number; top: number; width: number; height: number }
   state:       QuarantineState
   onGoToError: () => void
   /** A raw node in error: its stub's label, drawn in place of the error panel's button. */
   raw?:        RawStubView
   /** The page the region is on, which tells a stub's first piece from its continuation. */
   pageIndex?:  number
   onReplacePageBreak?: () => void
}

/** The chrome over a quarantined block's region. An error is drawn by Typst itself as a panel in the flow, so
 *  it only gets a "Go to error" button in its top-right corner, on the panel's title line, except a raw
 *  node's, an empty stub whose error is drawn here (TypstRawStubChrome); a pending block keeps its last good
 *  render under a dashed yellow outline and a "Pending" tag. Only the button takes clicks; everything else
 *  falls through to the region below. */
export function TypstQuarantineFrame({ box, state, onGoToError, raw, pageIndex = 0, onReplacePageBreak }: TypstQuarantineFrameProps) {
   const { t } = useLang()

   if (state === 'error' && raw !== undefined) {
      return <TypstRawStubChrome box={box} raw={raw} pageIndex={pageIndex} onGoToError={onGoToError} onReplacePageBreak={onReplacePageBreak} />
   }

   if (state === 'error') {
      return (
         <div className="pointer-events-none absolute z-10" style={box}>
            <Button
               variant="default"
               size="sm"
               onClick={event => {
                  event.stopPropagation()
                  onGoToError()
               }}
               className="pointer-events-auto absolute right-1.5 top-1.5 px-2 py-0.5"
            >
               <ArrowRight size={12} />
               {t.typstGoToError}
            </Button>
         </div>
      )
   }

   return (
      <div className={`pointer-events-none absolute z-10 rounded-[2px] ${PENDING_FRAME_CLASSES}`} style={box}>
         <span className={`absolute ${box.top < TAG_ROOM_ABOVE_PX ? 'right-1 top-1' : '-top-[3px] right-0 -translate-y-full'} inline-flex items-center gap-1 whitespace-nowrap rounded bg-yellow px-1.5 py-px text-[10px] font-semibold leading-[15px] text-on-accent`}>
            <CircleDot size={10} />
            {t.typstBlockPending}
         </span>
      </div>
   )
}
