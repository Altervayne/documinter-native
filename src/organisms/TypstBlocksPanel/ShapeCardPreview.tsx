// -- Type Imports --
import type { ShapeCardKind } from '../../lib/typst/blockKinds'
import type { ShapePoint } from '../../lib/typst/shapeGeometry'

// -- Utils Imports --
import { regularPolygonPoints, starPoints } from '../../lib/typst/shapeGeometry'

// ###########
// # HELPERS #
// ###########

// The drawing area of every miniature, and the size and corner of the polygon and the star inside it.
const VIEW_WIDTH = 100
const VIEW_HEIGHT = 50
const POLYGON_BOX = { left: 31, top: 4, width: 38, height: 42 }
const STAR_BOX = { left: 27, top: 4, width: 46, height: 43 }

// A line's ends in the drawing.
const LINE_START = { x: 18, y: 38 }
const LINE_END = { x: 82, y: 12 }

function pointsAttribute(points: readonly ShapePoint[], box: { left: number; top: number; width: number; height: number }): string {
   return points.map(point => `${(box.left + point.x * box.width).toFixed(1)},${(box.top + point.y * box.height).toFixed(1)}`).join(' ')
}

// #############
// # COMPONENT #
// #############

/** The miniature on a Shapes card: the shape on paper, a line with its two end handles. */
export function ShapeCardPreview({ kind }: { kind: ShapeCardKind }) {
   return (
      <span className="preview-shapes">
         <svg className="thumb-svg" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="xMidYMid meet">
            {kind === 'rectangle' && <rect className="preview-shape" x="20" y="8" width="60" height="34" rx="1" />}
            {kind === 'ellipse' && <ellipse className="preview-shape" cx="50" cy="25" rx="24" ry="19" />}
            {kind === 'polygon' && <polygon className="preview-shape" points={pointsAttribute(regularPolygonPoints(6), POLYGON_BOX)} />}
            {kind === 'star' && <polygon className="preview-shape" points={pointsAttribute(starPoints(5, 0.45), STAR_BOX)} />}
            {kind === 'line' && (
               <>
                  <path className="preview-shape-line" d={`M${LINE_START.x} ${LINE_START.y} L${LINE_END.x} ${LINE_END.y}`} />
                  <circle className="preview-shape-handle" cx={LINE_START.x} cy={LINE_START.y} r="3.4" />
                  <circle className="preview-shape-handle" cx={LINE_END.x} cy={LINE_END.y} r="3.4" />
               </>
            )}
         </svg>
      </span>
   )
}
