/*
 * The column dividers of the selected grid or table on one page, drawn at the page's pt->px scale: a dashed line
 * over the part's full height with a grip pill in its middle where the page resolves the boundary, a dimmed line
 * with no grip where it cannot (hovering it says why), a table divider's two chips while it is hovered or dragged,
 * and a grid's width chips under its row. The dividers and chips follow the model; a grid's cell outlines and the
 * cell text on the page trail with the compile.
 */

// -- React Imports --
import { useState } from 'react'
import type { PointerEvent } from 'react'

// -- Icon Imports --
import { GripVertical, Info } from 'lucide-react'

// -- Type Imports --
import type { ColumnDividerMark, ColumnDividersView } from '../lib/typst/columnDividerView'

// -- Lib Imports --
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #########
// # TYPES #
// #########

interface TypstColumnDividersProps {
   view:            ColumnDividersView
   /** The page's pt->px scale. */
   scale:           number
   dividerTitle:    string
   unresolvedHint:  string
   onDragStart:     (index: number, event: PointerEvent<HTMLElement>) => void
   onReset:         (index: number) => void
}

// #############
// # CONSTANTS #
// #############

const CHIP_CLASS = 'pointer-events-none absolute z-[35] whitespace-nowrap rounded border border-accent-fill/50 bg-raised px-1.5 font-mono text-[10px] font-semibold leading-4 text-accent-text'

// The hint sits this far right of its line and this far below the part's top.
const HINT_OFFSET_PX = 10
const HINT_DROP_PX = 24

// A table divider's chips sit this far to either side of it.
const CHIP_GAP_PX = 12

// #############
// # COMPONENT #
// #############

export function TypstColumnDividers({ view, scale, dividerTitle, unresolvedHint, onDragStart, onReset }: TypstColumnDividersProps) {
   const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
   const top = view.box.y * scale - REGION_PADDING_PX
   const height = view.box.height * scale + REGION_PADDING_PX * 2
   const middle = top + height / 2
   const bottom = top + height

   const chipsFor = (divider: ColumnDividerMark): number | null => {
      if (view.kind !== 'table' || !divider.resolved) return null
      if (divider.isDragging) return view.chipY === null ? null : view.chipY * scale
      return hoveredIndex === divider.index && view.chipY === null ? middle : null
   }

   return (
      <>
         {view.cellOutlines.map((cell, index) => (
            <div
               key={`cell-${index}`}
               data-column-cell={index}
               aria-hidden="true"
               className="pointer-events-none absolute z-[25] rounded-[2px] border border-dashed border-(--paper-accent)/55"
               style={{ left: cell.x * scale, top: view.box.y * scale, width: cell.width * scale, height: view.box.height * scale }}
            />
         ))}
         {view.dividers.map(divider => {
            const left = divider.x * scale
            const chipTop = chipsFor(divider)
            if (!divider.resolved) {
               return (
                  <div key={`unresolved-${divider.index}`}>
                     <div
                        data-column-divider-unresolved={divider.index}
                        aria-hidden="true"
                        onPointerDown={event => event.stopPropagation()}
                        onClick={event => event.stopPropagation()}
                        onMouseEnter={() => setHoveredIndex(divider.index)}
                        onMouseLeave={() => setHoveredIndex(current => (current === divider.index ? null : current))}
                        className="absolute z-30 w-3.5 -translate-x-1/2 cursor-default before:absolute before:inset-y-0 before:left-1/2 before:border-l-[1.5px] before:border-dashed before:border-[#565f6b]/55 before:content-['']"
                        style={{ left, top, height }}
                     />
                     {hoveredIndex === divider.index && (
                        <TypstCanvasLabel
                           className="pointer-events-none absolute z-[35] flex items-center gap-1 whitespace-nowrap rounded border border-border bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-muted shadow-lg"
                           style={{ left: left + HINT_OFFSET_PX, top: top + HINT_DROP_PX }}
                        >
                           <Info size={11} />
                           {unresolvedHint}
                        </TypstCanvasLabel>
                     )}
                  </div>
               )
            }
            return (
               <div key={`divider-${divider.index}`}>
                  <div
                     data-column-divider={divider.index}
                     title={dividerTitle}
                     onPointerDown={event => onDragStart(divider.index, event)}
                     onClick={event => event.stopPropagation()}
                     onDoubleClick={event => { event.stopPropagation(); onReset(divider.index) }}
                     onMouseEnter={() => setHoveredIndex(divider.index)}
                     onMouseLeave={() => setHoveredIndex(current => (current === divider.index ? null : current))}
                     className="group absolute z-30 w-3.5 -translate-x-1/2 cursor-col-resize before:absolute before:inset-y-0 before:left-1/2 before:border-l-[1.5px] before:border-dashed before:border-(--paper-accent) before:content-['']"
                     style={{ left, top, height }}
                  >
                     <span
                        aria-hidden="true"
                        className={`absolute left-1/2 top-1/2 flex h-[30px] w-3.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[7px] border-[1.5px] border-accent-fill shadow-lg transition-colors ${
                           divider.isDragging ? 'bg-accent-fill text-on-accent' : 'bg-raised text-accent-text group-hover:bg-hover'
                        }`}
                     >
                        <GripVertical size={12} />
                     </span>
                  </div>
                  {chipTop !== null && (
                     <>
                        <TypstCanvasLabel className={CHIP_CLASS} style={{ left: left - CHIP_GAP_PX, top: chipTop, transform: 'translate(-100%, -50%)' }}>{divider.leftChip}</TypstCanvasLabel>
                        <TypstCanvasLabel className={CHIP_CLASS} style={{ left: left + CHIP_GAP_PX, top: chipTop, transform: 'translate(0, -50%)' }}>{divider.rightChip}</TypstCanvasLabel>
                     </>
                  )}
               </div>
            )
         })}
         {view.columnChips.map((chip, index) => (
            <TypstCanvasLabel
               key={`chip-${index}`}
               data-column-chip={index}
               className={CHIP_CLASS}
               style={{ left: chip.centerX * scale, top: bottom, transform: 'translate(-50%, -50%)' }}
            >
               {chip.text}
            </TypstCanvasLabel>
         ))}
      </>
   )
}
