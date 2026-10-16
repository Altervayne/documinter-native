/*
 * Chrome over a page for the values that come from the data: a dotted data-hue underline under each printed
 * piece of a bound value (stronger while its block is selected), a tooltip naming the field on hover, and, for a
 * selected table whose row repeats, a bracket along the rows it generated on this page tagged with the array and
 * its item count. Never printed. A click on a value selects its block, like a click on the page (in the copy of a
 * repeat it printed in), and a right-click opens the block's menu.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Repeat } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'
import type { DataMark, RepeatBracket } from '../lib/typst/press/pageDataMarks'
import type { CopyTrail } from '../lib/typst/copyRegions'

// -- Lib Imports --
import { copyAttribute } from '../lib/typst/copyRegions'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

interface TypstDataMarksProps {
   marks:      readonly DataMark[]
   /** The tooltip of a mark: its field and value. */
   titleOf:    (mark: DataMark) => string
   bracket:    RepeatBracket | null
   /** The bracket's tag, "items (18)". */
   bracketLabel: string
   scale:      number
   selectedId: NodeId | null
   /** A click on a value: its node, the copy it printed in and the middle of the value, in page points. */
   onSelect:   (nodeId: NodeId, copy: CopyTrail | null, point: { x: number; y: number }) => void
}

// The page is paper in both app themes, so page chrome uses the violet that reads on it (index.css).
const PAPER_DATA = 'var(--paper-data)'

// The tooltip's distance above its value.
const TOOLTIP_GAP_PX = 8

export function TypstDataMarks({ marks, titleOf, bracket, bracketLabel, scale, selectedId, onSelect }: TypstDataMarksProps) {
   const [hovered, setHovered] = useState<number | null>(null)
   const hoveredMark = hovered === null ? null : marks[hovered] ?? null
   return (
      <>
         {marks.map((mark, index) => {
            const isStrong = mark.nodeId === selectedId
            return (
               <div
                  key={index}
                  data-mark-node-id={mark.nodeId}
                  data-region-copy={copyAttribute(mark.copy)}
                  onMouseEnter={() => setHovered(index)}
                  onMouseLeave={() => setHovered(current => current === index ? null : current)}
                  onClick={event => { event.stopPropagation(); onSelect(mark.nodeId, mark.copy ?? null, { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 }) }}
                  className="absolute z-[5] cursor-default"
                  style={{
                     left:         mark.x * scale,
                     top:          mark.y * scale + 1,
                     width:        mark.width * scale,
                     height:       Math.max(0, mark.height * scale - 1),
                     borderBottom: `${isStrong ? 1.5 : 1}px dotted ${PAPER_DATA}`,
                     background:   isStrong ? `color-mix(in srgb, ${PAPER_DATA} 7%, transparent)` : undefined,
                  }}
               />
            )
         })}
         {hoveredMark !== null && (
            <TypstCanvasLabel
               className="pointer-events-none absolute z-40 whitespace-nowrap rounded-md border border-border bg-raised px-2 py-[3px] text-xs leading-4 text-text shadow-lg"
               style={{ left: (hoveredMark.x + hoveredMark.width / 2) * scale, top: hoveredMark.y * scale, transform: `translate(-50%, calc(-100% - ${TOOLTIP_GAP_PX}px))` }}
               flip={{ side: 'above', gap: TOOLTIP_GAP_PX, across: hoveredMark.height * scale }}
            >
               {titleOf(hoveredMark)}
            </TypstCanvasLabel>
         )}
         {bracket !== null && (
            <>
               <div
                  className="pointer-events-none absolute z-[6]"
                  style={{
                     left:   bracket.x * scale - 12,
                     top:    bracket.top * scale,
                     height: (bracket.bottom - bracket.top) * scale,
                     width:  8,
                     border: `2px solid ${PAPER_DATA}`,
                     borderRight: 0,
                     borderTop:    bracket.opensTop ? 0 : undefined,
                     borderBottom: bracket.opensBottom ? 0 : undefined,
                     borderRadius: bracket.opensTop ? '0 0 0 3px' : bracket.opensBottom ? '3px 0 0 0' : '3px 0 0 3px',
                  }}
               />
               <TypstCanvasLabel
                  className="pointer-events-none absolute z-[6] inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 font-mono text-[10.5px] font-semibold leading-4 text-white"
                  style={{ left: bracket.x * scale - 16, top: bracket.top * scale + 12, transform: 'translate(-100%, -50%)', background: PAPER_DATA }}
               >
                  <Repeat size={11} />{bracketLabel}
               </TypstCanvasLabel>
            </>
         )}
      </>
   )
}
