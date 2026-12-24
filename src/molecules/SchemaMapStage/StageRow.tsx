// -- React Imports --
import type { PointerEvent, ReactNode } from 'react'

// -- Atom Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'

// -- Type Imports --
import type { DataFieldType } from '../../lib/typst/model/types'

interface StageRowProps {
   id:          string
   type:        DataFieldType
   /** The name, or the field it is written in. */
   name:        ReactNode
   value:       ReactNode
   /** How many places print it; null says nothing of it. */
   uses:        number | null
   title?:      string
   /** No document prints it. */
   isUnused?:   boolean
   /** The value does not fit the field. */
   isWrong?:    boolean
   isOpen?:     boolean
   /** The field last looked at. */
   isMarked?:   boolean
   /** At the left edge, such as the mark of a change. */
   mark?:       ReactNode
   press?:      ReactNode
   onPointerDown?: (event: PointerEvent<HTMLElement>) => void
}

/** A field as a row of its card. */
export function StageRow({ id, type, name, value, uses, title, isUnused, isWrong, isOpen, isMarked, mark, press, onPointerDown }: StageRowProps) {
   return (
      <div
         className="map-row"
         data-map-row={id}
         data-unused={isUnused || undefined}
         data-wrong={isWrong || undefined}
         data-open={isOpen || undefined}
         data-marked={isMarked || undefined}
         title={title}
         onPointerDown={onPointerDown}
      >
         {press}
         {mark}
         <span className="map-type"><DataTypeIcon type={type} size={13} /></span>
         {name}
         <span className="map-value">{value}</span>
         <span className="map-uses">{uses}</span>
      </div>
   )
}
