/*
 * The Custom lines mode on one page, drawn at the page's pt->px scale: the page veiled but for the table's part,
 * a ring around the part, the lines waiting for their compile in their own style, the pen's or the eraser's ghost on
 * every printed copy of the edge under the pointer, the selected range and the hovered cell, the chip naming what a
 * click sets, and the surface over the part that takes the pointer. The veil takes no pointer: a click on another
 * block selects it and leaves the mode. The veil sits under the data marks, so the repeated row's bracket and tag stay
 * readable beside the table.
 */

// -- React Imports --
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'

// -- Icon Imports --
import { Eraser, Grid2x2, Pencil } from 'lucide-react'

// -- Type Imports --
import type { LinesChip, LinesMark, LinesPageView, LinesTool } from '../hooks/useTypstTableLinesMode'
import type { TableLineStyle, TableLineWeight } from '../lib/typst/model/types'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #########
// # TYPES #
// #########

interface TypstTableLinesChromeProps {
   view:           LinesPageView
   /** The page's pt->px scale. */
   scale:          number
   pageWidthPt:    number
   pageHeightPt:   number
   tool:           LinesTool
   /** The color a line style prints in, as a CSS color. */
   paintOf:        (style: TableLineStyle) => string
   onPointerDown:  (event: PointerEvent<HTMLElement>) => void
   onPointerMove:  (event: PointerEvent<HTMLElement>) => void
   onPointerLeave: () => void
   onContextMenu:  (event: MouseEvent<HTMLElement>) => void
}

// #############
// # CONSTANTS #
// #############

// The unveiled hole and the surface reach this far past the table.
const HOLE_PADDING_PX = 6

const WEIGHT_PT: Record<TableLineWeight, number> = { thin: 0.5, medium: 1, thick: 2 }

const CHIP_GAP_PX = 10

const CHIP_CLASS = 'pointer-events-none absolute z-[36] flex items-center gap-1 whitespace-nowrap rounded border border-accent-fill/50 bg-raised px-1.5 text-[11px] font-medium leading-4 text-accent-text shadow-lg'

// ###########
// # HELPERS #
// ###########

/** A line segment as a box `thickness` px thick, centered on the line. */
function segmentBox(mark: LinesMark, scale: number, thickness: number): CSSProperties {
   const { segment } = mark
   const at = segment.at * scale - thickness / 2
   const from = segment.from * scale
   const length = (segment.to - segment.from) * scale
   return segment.horizontal
      ? { left: from, top: at, width: length, height: thickness }
      : { left: at, top: from, width: thickness, height: length }
}

function chipStyle(chip: LinesChip, scale: number): CSSProperties {
   const x = chip.x * scale
   const y = chip.y * scale
   switch (chip.side) {
      case 'above': return { left: x, top: y - CHIP_GAP_PX, transform: chip.icon === 'range' ? 'translate(0, -100%)' : 'translate(-50%, -100%)' }
      case 'left':  return { left: x - CHIP_GAP_PX, top: y, transform: 'translate(-100%, -50%)' }
      case 'right': return { left: x + CHIP_GAP_PX, top: y, transform: 'translate(0, -50%)' }
   }
}

// #############
// # COMPONENT #
// #############

export function TypstTableLinesChrome({
   view, scale, pageWidthPt, pageHeightPt, tool, paintOf, onPointerDown, onPointerMove, onPointerLeave, onContextMenu,
}: TypstTableLinesChromeProps) {
   const pageWidth = pageWidthPt * scale
   const pageHeight = pageHeightPt * scale
   const left = view.bounds.x * scale - HOLE_PADDING_PX
   const top = view.bounds.y * scale - HOLE_PADDING_PX
   const right = (view.bounds.x + view.bounds.width) * scale + HOLE_PADDING_PX
   const bottom = (view.bounds.y + view.bounds.height) * scale + HOLE_PADDING_PX
   const veils: CSSProperties[] = [
      { left: 0, top: 0, width: pageWidth, height: Math.max(0, top) },
      { left: 0, top: bottom, width: pageWidth, height: Math.max(0, pageHeight - bottom) },
      { left: 0, top, width: Math.max(0, left), height: bottom - top },
      { left: right, top, width: Math.max(0, pageWidth - right), height: bottom - top },
   ]
   const cursor = tool === 'select' ? 'cursor-cell' : tool === 'pen' ? 'lines-cursor-pen' : 'lines-cursor-eraser'
   const chip = view.chip

   return (
      <>
         {veils.map((style, index) => (
            <div key={`veil-${index}`} aria-hidden="true" className="pointer-events-none absolute z-[4] bg-(--lines-veil)" style={style} />
         ))}
         <div
            aria-hidden="true"
            className="pointer-events-none absolute z-[26] rounded-[3px] border-[1.5px] border-(--paper-accent)/70"
            style={{ left, top, width: right - left, height: bottom - top }}
         />
         {view.held.map((mark, index) => (
            <div
               key={`held-${index}`}
               aria-hidden="true"
               className="pointer-events-none absolute z-[27]"
               style={{ ...segmentBox(mark, scale, Math.max(1, WEIGHT_PT[mark.style.weight] * scale)), background: paintOf(mark.style) }}
            />
         ))}
         {view.ranges.map((range, index) => (
            <div
               key={`range-${index}`}
               data-lines-range={index}
               aria-hidden="true"
               className="pointer-events-none absolute z-[28] border-[1.5px] border-(--paper-accent) bg-(--paper-accent)/11"
               style={{
                  left:             range.x * scale,
                  top:              range.y * scale,
                  width:            range.width * scale,
                  height:           range.height * scale,
                  borderTopStyle:    range.opensTop ? 'dashed' : 'solid',
                  borderBottomStyle: range.opensBottom ? 'dashed' : 'solid',
               }}
            />
         ))}
         {view.hoverCell !== null && (
            <div
               aria-hidden="true"
               className="pointer-events-none absolute z-[28] border border-dashed border-(--paper-accent)/70"
               style={{ left: view.hoverCell.x * scale, top: view.hoverCell.y * scale, width: view.hoverCell.width * scale, height: view.hoverCell.height * scale }}
            />
         )}
         {view.ghosts.map((mark, index) => {
            const weight = WEIGHT_PT[mark.style.weight] * scale
            const thickness = mark.erase ? Math.max(3, weight + 1) : Math.max(1.5, weight)
            return (
               <div
                  key={`ghost-${index}`}
                  data-lines-ghost={mark.erase ? 'erase' : 'pen'}
                  aria-hidden="true"
                  className={`pointer-events-none absolute z-[29] rounded-[1px] ${
                     mark.erase
                        ? 'bg-[repeating-linear-gradient(45deg,var(--color-red)_0_3px,transparent_3px_5px)] shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--color-red)_55%,transparent)]'
                        : 'shadow-[0_0_0_2px_color-mix(in_srgb,var(--paper-accent)_45%,transparent)]'
                  }`}
                  style={{ ...segmentBox(mark, scale, thickness), ...(mark.erase ? {} : { background: paintOf(mark.style) }) }}
               />
            )
         })}
         <div
            data-lines-surface=""
            className={`absolute z-[30] ${cursor}`}
            style={{ left, top, width: right - left, height: bottom - top }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onContextMenu={onContextMenu}
            onClick={event => event.stopPropagation()}
            onDoubleClick={event => event.stopPropagation()}
         />
         {chip !== null && (
            <TypstCanvasLabel
               data-lines-chip=""
               className={CHIP_CLASS}
               style={chipStyle(chip, scale)}
               flip={chip.side === 'above' ? { side: 'above', gap: CHIP_GAP_PX, across: 0 } : undefined}
            >
               {chip.icon === 'range' ? <Grid2x2 size={11} /> : chip.icon === 'eraser' ? <Eraser size={11} /> : <Pencil size={11} />}
               {chip.text}
            </TypstCanvasLabel>
         )}
      </>
   )
}
