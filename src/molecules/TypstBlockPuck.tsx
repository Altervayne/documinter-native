// -- Component Imports --
import { DragPuck } from './DragPuck'
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'

// -- Type Imports --
import type { DragPuckLabel } from '../lib/typst/dragPuckLabel'

interface TypstBlockPuckProps {
   label:   DragPuckLabel
   isShown: boolean
   startX:  number
   startY:  number
}

/** The puck a block or a catalog card travels as over the Typst page: the accent dot, and a pill beside it with the
 *  kind's icon, the kind and its detail, over a stretch of the drop line rather than the blocks around it. */
export function TypstBlockPuck({ label, isShown, startX, startY }: TypstBlockPuckProps) {
   return (
      <DragPuck
         tone="accent"
         placement="beside"
         isShown={isShown}
         startX={startX}
         startY={startY}
         pill={{ look: 'label', icon: <TypstBlockIcon kind={label.kind} size={12} />, kind: label.kindText, detail: label.detail }}
      />
   )
}
