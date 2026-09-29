// -- Lib Imports --
import { clsx } from '../../lib/clsx'

// -- Type Imports --
import type { PaperDimensions } from '../../lib/typst/paperCatalog'

// #############
// # CONSTANTS #
// #############

// Every card's silhouette is drawn at one scale so sizes compare at a glance: Tabloid, the tallest sheet
// (431.8 mm), fills the art box.
const ART_HEIGHT_PX = 46
const ART_WIDTH_PX = 92
const ART_SCALE = ART_HEIGHT_PX / 432

// #########
// # TYPES #
// #########

interface PaperSheetProps {
   size:           PaperDimensions
   /** 'common' draws at the cards' one scale, a size too large for the art box fitted to it; a number fits the
    *  sheet to a square box that many pixels wide. */
   scale:          'common' | number
   /** The tooltip of a sheet drawn smaller than the common scale. */
   notToScaleHint?: string
}

// #############
// # COMPONENT #
// #############

/** A paper's silhouette. */
export function PaperSheet({ size, scale, notToScaleHint }: PaperSheetProps) {
   let factor: number
   let fits = true
   if (scale === 'common') {
      fits = size.height * ART_SCALE <= ART_HEIGHT_PX && size.width * ART_SCALE <= ART_WIDTH_PX
      factor = fits ? ART_SCALE : Math.min(ART_HEIGHT_PX / size.height, ART_WIDTH_PX / size.width)
   } else {
      factor = Math.min(scale / size.width, scale / size.height)
   }
   return (
      <span
         aria-hidden="true"
         className={clsx('paper-sheet', scale !== 'common' && 'is-mini')}
         style={{ width: `${(size.width * factor).toFixed(1)}px`, height: `${(size.height * factor).toFixed(1)}px` }}
         title={fits ? undefined : notToScaleHint}
      />
   )
}
