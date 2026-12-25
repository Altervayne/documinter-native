/*
 * A schema's map, small and still: its cards where they stand, a bar for each field, the lines between them. No text
 * could be read at this size, so none is drawn, and what it shows is said by the words beside it.
 */

// -- Utils Imports --
import { ROOT_CARD_ID } from '../lib/schemaRecord'
import { CARD_HEAD_HEIGHT, boxAround, cardBoxes, cardLine, cardRowMiddle, cardRowTop, mapCards } from '../lib/typst/schemas/mapLayout'
import { holdsFields } from '../lib/typst/model/pressFields'

// -- Type Imports --
import type { SchemaRecord } from '../lib/schemaRecord'
import type { MapBox, MapCard } from '../lib/typst/schemas/mapLayout'

import './schemaStill.css'

interface SchemaStillProps {
   schema: Pick<SchemaRecord, 'draft' | 'published' | 'cards' | 'folded'>
   /** The fields to point out, by their schema id. */
   hits?:  ReadonlySet<string>
   /** The fields a document has already, by their schema id: filled in, the others hollow. */
   here?:  ReadonlySet<string>
   /** In a small frame: the drawing fills more of it. */
   isClose?: boolean
}

const RADIUS = 12
const MARGIN = 34
/** The second sheet of a list, which the drawing leaves room for on its right and under it. */
const SHEET_OFFSET = 14
/** A small schema is not blown up to fill the frame. */
const SMALLEST = { width: 1020, height: 440 }
const SMALLEST_CLOSE = { width: 720, height: 320 }

export function SchemaStill({ schema, hits, here, isClose = false }: SchemaStillProps) {
   const cards = mapCards(schema.draft, schema.folded, schema.published)
   const boxes = cardBoxes(cards, schema.cards)
   const whole = boxAround([...boxes.values()])
   const smallest = isClose ? SMALLEST_CLOSE : SMALLEST
   const width = Math.max(whole.width + MARGIN, smallest.width)
   const height = Math.max(whole.height + MARGIN, smallest.height)
   const left = whole.x + (whole.width + SHEET_OFFSET - width) / 2
   const top = whole.y + (whole.height + SHEET_OFFSET - height) / 2
   return (
      <svg viewBox={`${left} ${top} ${width} ${height}`} aria-hidden="true" className="schema-still">
         {cards.map(card => {
            const parent = card.parentId === null ? undefined : boxes.get(card.parentId)
            const box = boxes.get(card.id)
            return parent === undefined || box === undefined ? null : <path key={card.id} className="schema-still-line" d={cardLine(parent, cardRowMiddle(card.row), box).path} />
         })}
         {cards.map(card => <StillCard key={card.id} card={card} box={boxes.get(card.id)!} hits={hits} here={here} />)}
      </svg>
   )
}

interface StillCardProps extends Pick<SchemaStillProps, 'hits' | 'here'> {
   card: MapCard
   box:  MapBox
}

function StillCard({ card, box: { x, y, width, height }, hits, here }: StillCardProps) {
   const kind = card.id === ROOT_CARD_ID ? 'root' : card.field?.type === 'array' ? 'list' : 'object'
   return (
      <>
         {kind === 'list' && <rect className="schema-still-card" x={x + SHEET_OFFSET} y={y + SHEET_OFFSET} width={width} height={height} rx={RADIUS} />}
         <rect className="schema-still-card" x={x} y={y} width={width} height={height} rx={RADIUS} />
         <path
            className="schema-still-head"
            data-kind={kind}
            d={`M${x} ${y + CARD_HEAD_HEIGHT}V${y + RADIUS}a${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} -${RADIUS}H${x + width - RADIUS}a${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} ${RADIUS}V${y + CARD_HEAD_HEIGHT}z`}
         />
         {!card.isFolded && card.fields.map((field, row) => {
            const rowTop = y + cardRowTop(row)
            return field.schemaFieldId !== undefined && hits?.has(field.schemaFieldId) === true
               ? <rect key={field.key} className="schema-still-hit" x={x + 8} y={rowTop + 2} width={width - 16} height={23} rx={4} />
               : <rect key={field.key} className="schema-still-row" data-holder={holdsFields(field) ? '' : undefined} data-here={here === undefined ? undefined : here.has(field.schemaFieldId ?? '')} x={x + 22} y={rowTop + 8} width={Math.min(200, 26 + field.key.length * 9)} height={11} rx={3} />
         })}
      </>
   )
}
