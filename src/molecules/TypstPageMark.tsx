/*
 * The chrome that marks where an edit on the page lands: the insertion line a block drops on (a round end at each
 * side), a grid cell outlined around its line, a body the drop fills, and the dashed outline of a new width or of a
 * placed frame (turned with the frame). Drawn fixed over the viewport while a card is dragged, and absolute on a
 * page while the page holds it after the release. Never printed, and transparent to the pointer.
 */

// -- Type Imports --
import type { CSSProperties } from 'react'

// -- Lib Imports --
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// #########
// # TYPES #
// #########

/** A box in pixels, relative to what the mark is positioned in. */
export interface MarkBox {
   left:   number
   top:    number
   width:  number
   height: number
}

export type PageMarkLook =
   | { kind: 'line'; left: number; top: number; width: number }
   | { kind: 'cell'; box: MarkBox; line: { left: number; top: number; width: number } }
   | { kind: 'fill'; box: MarkBox }
   | { kind: 'outline'; box: MarkBox; rotation?: number }

interface TypstPageMarkProps {
   look:     PageMarkLook
   position: 'fixed' | 'absolute'
}

// #############
// # CONSTANTS #
// #############

// How far a cell's outline stands off its tracks.
const CELL_OUTLINE_OFFSET_PX = 3

// ###########
// # HELPERS #
// ###########

function paddedStyle(box: MarkBox, padding: number): CSSProperties {
   return { left: box.left - padding, top: box.top - padding, width: box.width + padding * 2, height: box.height + padding * 2 }
}

// #############
// # COMPONENT #
// #############

export function TypstPageMark({ look, position }: TypstPageMarkProps) {
   const layer = position === 'fixed' ? 'fixed z-[9999]' : 'absolute z-20'
   switch (look.kind) {
      case 'line':
         return (
            <div
               aria-hidden="true"
               className={`pointer-events-none ${layer} h-0.5 rounded-[1px] bg-(--paper-accent)`}
               style={{ left: look.left, top: look.top - 1, width: Math.max(0, look.width) }}
            >
               <span className="absolute -left-1.5 -top-1 h-2.5 w-2.5 rounded-full border-2 border-(--paper-accent) bg-white" />
               <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full border-2 border-(--paper-accent) bg-white" />
            </div>
         )
      case 'cell':
         return (
            <>
               <div
                  aria-hidden="true"
                  className={`pointer-events-none ${layer} rounded-[2px] border border-dashed border-(--paper-accent)/55`}
                  style={paddedStyle(look.box, CELL_OUTLINE_OFFSET_PX)}
               />
               <TypstPageMark look={{ kind: 'line', ...look.line }} position={position} />
            </>
         )
      case 'fill':
         return (
            <div
               aria-hidden="true"
               className={`pointer-events-none ${layer} rounded-[2px] bg-(--paper-accent)/12 shadow-[inset_0_0_0_2px_var(--paper-accent)]`}
               style={paddedStyle(look.box, REGION_PADDING_PX)}
            />
         )
      case 'outline':
         return (
            <div
               aria-hidden="true"
               className={`pointer-events-none ${layer} rounded-[2px] border-[1.5px] border-dashed border-(--paper-accent) bg-(--paper-accent)/12`}
               style={{ ...paddedStyle(look.box, REGION_PADDING_PX), transform: look.rotation ? `rotate(${look.rotation}deg)` : undefined }}
            />
         )
   }
}
