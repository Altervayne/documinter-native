/*
 * The glyphs of an image's Fit field, drawn at Lucide's weight and grid: the same wide frame around a round
 * picture, cut by the frame's edges (Cover), whole inside it (Contain), or squashed to it (Stretch).
 */

// -- Type Imports --
import type { ReactNode } from 'react'
import type { ImageFit } from '../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const FRAME = <rect width={20} height={12} x={2} y={6} rx={2} />

const PICTURES: Record<ImageFit, ReactNode> = {
   cover:   <path d="M6 6A8.5 8.5 0 0 0 6 18M18 6A8.5 8.5 0 0 1 18 18" />,
   contain: <circle cx={12} cy={12} r={4} />,
   stretch: <ellipse cx={12} cy={12} rx={7} ry={3} />,
}

// #############
// # COMPONENT #
// #############

export function ImageFitGlyph({ fit, size = 16 }: { fit: ImageFit; size?: number }) {
   return (
      <svg
         width={size}
         height={size}
         viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         strokeWidth={2}
         strokeLinecap="round"
         strokeLinejoin="round"
         aria-hidden="true"
      >
         {FRAME}
         {PICTURES[fit]}
      </svg>
   )
}
