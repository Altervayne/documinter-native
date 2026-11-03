// -- Type Imports --
import type { ShapeCardKind } from '../../lib/typst/blockKinds'
import type { ShapePoint } from '../../lib/typst/shapeGeometry'

// -- Utils Imports --
import { regularPolygonPoints, starPoints } from '../../lib/typst/shapeGeometry'
import { SHAPE_PRESETS } from '../../lib/typst/shapePresets'

// -- Component Imports --
import { ShapePresetGlyph } from '../../molecules/ShapePresetGlyph'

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

// The presets the Library card shows, side by side, and the size of each.
const LIBRARY_GLYPH_IDS = ['heart', 'star', 'arrow', 'cloud']
const LIBRARY_GLYPH_SIZE = 20
const LIBRARY_GLYPH_STEP = 24
const LIBRARY_GLYPH_TOP = 12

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

/** The miniature on the Path card: a curve with one smooth point and its two handles, a square at each end. */
export function PathCardPreview() {
   return (
      <span className="preview-shapes">
         <svg className="thumb-svg" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="xMidYMid meet">
            <path className="preview-shape-line" d="M14 38 C24 6 44 6 52 26 S76 44 88 12" />
            <path className="preview-path-arm" d="M52 26 L66 36 M52 26 L40 16" />
            <circle className="preview-path-dot" cx="66" cy="36" r="2" />
            <circle className="preview-path-dot" cx="40" cy="16" r="2" />
            <rect className="preview-shape-handle" x="10.5" y="34.5" width="7" height="7" />
            <circle className="preview-path-dot" cx="52" cy="26" r="3.6" />
            <rect className="preview-shape-handle" x="84.5" y="8.5" width="7" height="7" />
         </svg>
      </span>
   )
}

/** The miniature on the Library card: four of its presets in a row. */
export function LibraryCardPreview() {
   const glyphs = LIBRARY_GLYPH_IDS.flatMap(id => SHAPE_PRESETS.find(preset => preset.id === id) ?? [])
   return (
      <span className="preview-shapes">
         <svg className="thumb-svg" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="xMidYMid meet">
            {glyphs.map((preset, index) => (
               <svg key={preset.id} x={4 + index * LIBRARY_GLYPH_STEP} y={LIBRARY_GLYPH_TOP} width={LIBRARY_GLYPH_SIZE} height={LIBRARY_GLYPH_SIZE}>
                  <ShapePresetGlyph preset={preset} size={LIBRARY_GLYPH_SIZE} shapeClass="preview-shape" />
               </svg>
            ))}
         </svg>
      </span>
   )
}
