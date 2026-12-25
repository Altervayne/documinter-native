// -- React Imports --
import type { PointerEvent, ReactNode } from 'react'

// -- Library Imports --
import { Braces, Layers, TableProperties } from 'lucide-react'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { cardKind } from './cardReading'

// -- Type Imports --
import type { MapCard } from '../../lib/typst/schemas/mapLayout'

interface StageCardProps {
   card:      MapCard
   /** What the head says, a field for the name included. */
   title:     ReactNode
   count:     string
   className?: string
   isPicked?: boolean
   /** Drawn over the others. */
   isTop?:    boolean
   /** During a drag: the card moves, or it takes or refuses what is dragged. */
   state?:    'lifted' | 'takes' | 'refuses'
   /** What covers the head to press it. */
   press?:    ReactNode
   /** At the right of the head. */
   tools?:    ReactNode
   /** The rows; none while the card is folded. */
   children:  ReactNode
   /** Beside the rows, such as a button under the card. */
   beside?:   ReactNode
   onHeadPointerDown?: (event: PointerEvent<HTMLElement>) => void
}

const ICONS = { root: TableProperties, object: Braces, list: Layers }

/** A card of the map: its head and its rows. The stage writes where it stands. */
export function StageCard({ card, title, count, className, isPicked = false, isTop = false, state, press, tools, children, beside, onHeadPointerDown }: StageCardProps) {
   const kind = cardKind(card)
   const Icon = ICONS[kind]
   return (
      <section className={clsx('map-card', className)} data-map-card={card.id} data-kind={kind} data-folded={card.isFolded || undefined} data-picked={isPicked || undefined} data-top={isTop || undefined} data-state={state}>
         <header className="map-head" data-map-head="" onPointerDown={onHeadPointerDown}>
            {press}
            <Icon size={15} className="shrink-0" />
            {typeof title === 'string' ? <b className="map-title">{title}</b> : title}
            {count !== '' && <span className="map-count">{count}</span>}
            <span className="flex-1" />
            {tools}
         </header>
         {!card.isFolded && <div className="map-body">{children}</div>}
         {beside}
      </section>
   )
}
