/*
 * The Shape section of the Block panel, for a placed item that draws a shape. A rectangle, an ellipse, a polygon or a
 * star shows its Kind strip and the fields of its kind, then Fill, Stroke and Opacity, and a polygon or a star Convert
 * to path; a line shows Stroke, Length, Angle and Opacity; a path shows Fill, Stroke and Opacity, then its points and
 * Edit points. Its paint is the item's frame, so each part is the frame's own edit.
 */

// -- Type Imports --
import type { PlacedNode } from '../../lib/typst/model/types'

// -- Component Imports --
import { FillFields } from './FillFields'
import { LineFields } from './LineFields'
import { OpacityField } from './OpacityField'
import { PathFields } from './PathFields'
import { ConvertToPathField, ShapeKindFields } from './ShapeKindFields'
import { ShapeKindStrip } from './ShapeKindStrip'
import { StrokeFields } from './StrokeFields'
import { useShapeEdits } from './useShapeEdits'

export function TypstShapeSection({ node }: { node: PlacedNode }) {
   const edits = useShapeEdits(node.id)
   const { shape } = node
   if (shape === undefined) return null
   if (shape.kind === 'line') {
      return (
         <>
            <StrokeFields node={node} edits={edits} />
            <LineFields node={node} edits={edits} />
            <OpacityField node={node} edits={edits} />
         </>
      )
   }
   if (shape.kind === 'path') {
      return (
         <>
            <FillFields node={node} edits={edits} />
            <StrokeFields node={node} edits={edits} />
            <OpacityField node={node} edits={edits} />
            <PathFields node={node} shape={shape} />
         </>
      )
   }
   return (
      <>
         <ShapeKindStrip shape={shape} edits={edits} />
         <ShapeKindFields node={node} shape={shape} edits={edits} />
         <FillFields node={node} edits={edits} />
         <StrokeFields node={node} edits={edits} />
         <OpacityField node={node} edits={edits} />
         <ConvertToPathField node={node} />
      </>
   )
}
