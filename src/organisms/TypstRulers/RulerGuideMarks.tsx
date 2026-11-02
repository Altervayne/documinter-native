// -- React Imports --
import type { CSSProperties } from 'react'

// -- Type Imports --
import type { GuideLineView, PageGuideLayer } from '../../lib/typst/guideView'

// -- Utils Imports --
import { NEW_GUIDE_ID } from '../../lib/typst/guideView'
import { RULER_SIZE_PX } from '../../lib/typst/rulerScale'

// #############
// # CONSTANTS #
// #############

// The mark's triangle: its half width, and where its base sits from the ruler's outer edge.
const MARK_HALF_PX = 4
const MARK_BASE_PX = 12
// The faint stem from the ruler's outer edge down to the triangle.
const STEM_PX = 13
// The hit area around a mark, the guide's strip on the page.
const HIT_PX = 9

// #########
// # TYPES #
// #########

interface RulerGuideMarksProps {
   side:     'top' | 'left'
   layer:    PageGuideLayer
   /** The paper's edge on the ruler, in content pixels, and the page's scale. */
   originPx: number
   pxPerPt:  number
}

// #############
// # COMPONENT #
// #############

/** The guides of a page on a ruler: a triangle in the guide's color pointing at the page, with a faint stem, for each
 *  guide the ruler measures (the vertical ones on the top ruler); hollow when its category is locked. A press on a
 *  mark moves its guide. */
export function RulerGuideMarks({ side, layer, originPx, pxPerPt }: RulerGuideMarksProps) {
   const axis = side === 'top' ? 'vertical' : 'horizontal'
   const lines = layer.lines.filter(line => line.axis === axis && !line.isGhost)
   return (
      <g data-ruler-guides="">
         {lines.map(line => <Mark key={line.id} side={side} line={line} masterId={layer.masterId} at={Math.round(originPx + line.atPt * pxPerPt) + 0.5} />)}
      </g>
   )
}

interface MarkProps {
   side:     'top' | 'left'
   line:     GuideLineView
   masterId: string
   at:       number
}

function Mark({ side, line, masterId, at }: MarkProps) {
   const isTop = side === 'top'
   const points = isTop
      ? `${at - MARK_HALF_PX},${MARK_BASE_PX} ${at + MARK_HALF_PX},${MARK_BASE_PX} ${at},${RULER_SIZE_PX - 1}`
      : `${MARK_BASE_PX},${at - MARK_HALF_PX} ${MARK_BASE_PX},${at + MARK_HALF_PX} ${RULER_SIZE_PX - 1},${at}`
   // A new guide has no mark to press yet.
   const isPressable = line.id !== NEW_GUIDE_ID && !line.isDragged
   return (
      <g
         data-guide-mark={isPressable ? line.id : undefined}
         data-guide-master={isPressable ? masterId : undefined}
         data-selected={line.isSelected || line.isFlashing ? '' : undefined}
         data-lit={line.isLit ? '' : undefined}
         data-locked={line.isLocked ? '' : undefined}
         className="typst-ruler-guide"
         style={{ '--typst-guide-color': line.color } as CSSProperties}
      >
         {isTop
            ? <line className="typst-ruler-guide-stem" x1={at} y1={0} x2={at} y2={STEM_PX} />
            : <line className="typst-ruler-guide-stem" x1={0} y1={at} x2={STEM_PX} y2={at} />}
         <polygon className="typst-ruler-guide-mark" points={points} />
         {isPressable && (isTop
            ? <rect className="typst-ruler-guide-hit" x={at - HIT_PX / 2} y={0} width={HIT_PX} height={RULER_SIZE_PX} />
            : <rect className="typst-ruler-guide-hit" x={0} y={at - HIT_PX / 2} width={RULER_SIZE_PX} height={HIT_PX} />)}
      </g>
   )
}
