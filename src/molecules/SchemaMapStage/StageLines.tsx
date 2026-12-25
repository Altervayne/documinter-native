// -- Library Imports --
import { Repeat } from 'lucide-react'

// -- Utils Imports --
import { mapLoops } from './cardReading'

// -- Type Imports --
import type { MapCard } from '../../lib/typst/schemas/mapLayout'

interface StageLinesProps {
   cards: readonly MapCard[]
   /** How many places print what hangs from each card, by its id. Without it every line is of one width. */
   uses:  ReadonlyMap<string, number> | null
   /** How the line to a card is drawn, by its id. */
   classOf?: (id: string) => string | undefined
}

const THINNEST = 1.5
const THICKEST = 5
/** A line gains a pixel for this many places. */
const USES_PER_PIXEL = 9

/** The lines from the rows to the cards they hold. The stage writes where they go. */
export function StageLines({ cards, uses, classOf }: StageLinesProps) {
   return (
      <svg className="map-lines" aria-hidden="true">
         {cards.filter(card => card.parentId !== null).map(card => {
            const count = uses?.get(card.id) ?? 0
            const width = Math.min(THICKEST, THINNEST + count / USES_PER_PIXEL)
            return (
               <g key={card.id} data-map-line={card.id} className={classOf?.(card.id)}>
                  <path strokeWidth={width} strokeDasharray={uses !== null && count === 0 ? '4 4' : undefined} />
                  <circle r={2 + width / 2} />
               </g>
            )
         })}
         {mapLoops(cards).map(({ id }) => (
            <g key={id} data-map-loop={id}>
               <path data-part="line" />
               <path data-part="arrow" />
               <g data-part="sign">
                  <circle r={12} />
                  <Repeat x={-7} y={-7} size={14} strokeWidth={2.4} />
               </g>
            </g>
         ))}
      </svg>
   )
}
