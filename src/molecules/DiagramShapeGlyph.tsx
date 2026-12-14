// -- Type Imports --
import type { NodeShape } from '../lib/diagram'

// #############
// # CONSTANTS #
// #############

/** Shared glyph viewBox so every shape button lines up visually. */
const SHAPE_GLYPH_VIEW_BOX = '0 0 28 18'

// #########
// # GLYPH #
// #########

/** An inline-SVG glyph that READS AS the node shape it names rather than a generic icon, so the shape
 *  toggle doubles as a live legend. `currentColor` follows the button's own text color. */
export function NodeShapeGlyph({ shape }: { shape: NodeShape }) {
   return (
      <svg viewBox={SHAPE_GLYPH_VIEW_BOX} width="24" height="16" aria-hidden="true">
         {shape === 'ellipse' ? (
            <ellipse cx={14} cy={9} rx={11} ry={6} fill="none" stroke="currentColor" strokeWidth={1.6} />
         ) : shape === 'diamond' ? (
            <polygon points="14,2 26,9 14,16 2,9" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
         ) : shape === 'chevron' ? (
            // The same six-vertex pentagon `chevronPoints` draws on the canvas, scaled to the viewBox.
            <polygon points="3,4 19,4 25,9 19,14 3,14 9,9" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
         ) : shape === 'banner' ? (
            // A flat heading bar with a bottom accent rule, echoing `renderBannerShape`.
            <g fill="none" stroke="currentColor" strokeWidth={1.6}>
               <rect x={3} y={4} width={22} height={10} rx={2} ry={2} />
               <line x1={4} y1={12} x2={24} y2={12} strokeWidth={2} />
            </g>
         ) : (
            <rect
               x={3} y={4} width={22} height={10}
               rx={shape === 'pill' ? 5 : shape === 'rounded' ? 3 : 0}
               fill="none" stroke="currentColor" strokeWidth={1.6}
            />
         )}
      </svg>
   )
}
