/*
 * The page templates' guides on one Typst page, in two layers the page stacks apart: the hit strips, under the
 * regions and over the template veil, so a click on text always picks the text and a guide is picked where nothing
 * is drawn over it; and the lines, over the regions, which never take the pointer. Lines are drawn lighter on a page
 * and at full strength in template mode, when hovered (unless locked), selected or dragged. Each line takes its
 * guide's color; a line of a locked category is dashed. The New guide window's guide is dashed as a ghost, stronger.
 */

// -- React Imports --
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'

// -- Type Imports --
import type { GuideLineView, PageGuideLayer } from '../lib/typst/guideView'

// -- Utils Imports --
import { GUIDE_PREVIEW_ID, NEW_GUIDE_ID } from '../lib/typst/guideView'

import './typstPageGuides.css'

// #############
// # CONSTANTS #
// #############

// A strip's width across its guide: the line plus four pixels each side.
const STRIP_PX = 9

// #########
// # TYPES #
// #########

/** What a page's guide layers draw and how its strips answer the pointer. */
export interface PageGuidesProps {
   layer:   PageGuideLayer
   /** The page's template is open in template mode: its guides show at full strength. */
   isFull:  boolean
   onPress:       (line: GuideLineView, event: PointerEvent<HTMLElement>) => void
   onDoubleClick: (line: GuideLineView) => void
   onContextMenu: (line: GuideLineView, event: MouseEvent<HTMLElement>) => void
}

interface TypstGuideStripsProps extends PageGuidesProps {
   scale:        number
   pageWidthPt:  number
   pageHeightPt: number
   onHover:      (guideId: string | null) => void
}

interface TypstGuideLinesProps {
   layer:        PageGuideLayer
   isFull:       boolean
   scale:        number
   pageWidthPt:  number
   pageHeightPt: number
   hoveredId:    string | null
}

// ##############
// # COMPONENTS #
// ##############

/** The strips that pick a guide on the page. Hover, a press, a double-click and a right-click go to the guide. */
export function TypstGuideStrips({ layer, scale, pageWidthPt, pageHeightPt, onPress, onDoubleClick, onContextMenu, onHover }: TypstGuideStripsProps) {
   return (
      <>
         {layer.lines.filter(line => !line.isGhost && line.id !== NEW_GUIDE_ID).map(line => {
            const isVertical = line.axis === 'vertical'
            const at = line.atPt * scale - STRIP_PX / 2
            return (
               <div
                  key={line.id}
                  data-guide-strip={line.id}
                  className="typst-guide-strip absolute"
                  data-axis={line.axis}
                  data-locked={line.isLocked ? '' : undefined}
                  style={isVertical
                     ? { left: at, top: 0, width: STRIP_PX, height: pageHeightPt * scale }
                     : { top: at, left: 0, height: STRIP_PX, width: pageWidthPt * scale }}
                  onPointerDown={event => onPress(line, event)}
                  // The press selects the guide; the click must not reach the canvas, which would let it go.
                  onClick={event => event.stopPropagation()}
                  onDoubleClick={event => { event.stopPropagation(); onDoubleClick(line) }}
                  onContextMenu={event => onContextMenu(line, event)}
                  onPointerEnter={() => onHover(line.id)}
                  onPointerLeave={() => onHover(null)}
               />
            )
         })}
      </>
   )
}

/** The guide lines drawn on the page. */
export function TypstGuideLines({ layer, isFull, scale, pageWidthPt, pageHeightPt, hoveredId }: TypstGuideLinesProps) {
   return (
      <>
         {layer.lines.map(line => {
            const isVertical = line.axis === 'vertical'
            const at = line.atPt * scale
            const place: CSSProperties = isVertical
               ? { left: at, top: 0, height: pageHeightPt * scale }
               : { top: at, left: 0, width: pageWidthPt * scale }
            return (
               <div
                  key={line.id}
                  aria-hidden="true"
                  data-guide-line={line.id}
                  data-axis={line.axis}
                  data-strong={isFull || (hoveredId === line.id && !line.isLocked) || line.isSelected || line.isDragged ? '' : undefined}
                  data-locked={line.isLocked ? '' : undefined}
                  data-selected={line.isSelected ? '' : undefined}
                  data-lit={line.isLit ? '' : undefined}
                  data-flashing={line.isFlashing ? '' : undefined}
                  data-ghost={line.isGhost ? '' : undefined}
                  data-preview={line.id === GUIDE_PREVIEW_ID ? '' : undefined}
                  className="typst-guide-line"
                  style={{ ...place, '--typst-guide-color': line.color } as CSSProperties}
               />
            )
         })}
      </>
   )
}
