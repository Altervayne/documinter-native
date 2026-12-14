// -- Type Imports --
import type { EdgeArrow, EdgeRouting } from '../lib/diagram'
import type { SegmentedIconToggleOption } from '../atoms/SegmentedIconToggle'
import type { T } from '../lib/i18n'

// -- Component Imports --
import { EdgeArrowGlyph, EdgeRoutingGlyph, EdgeLineStyleGlyph } from './DiagramEdgeGlyph'
import type { EdgeLineStyle } from './DiagramEdgeGlyph'

// #####################
// # SEGMENTED OPTIONS  #
// #####################

/** The arrowhead-placement options for the inspector's `SegmentedIconToggle`, in a stable order. */
export function buildArrowOptions(t: T): SegmentedIconToggleOption<EdgeArrow>[] {
   const labels: Record<EdgeArrow, string> = {
      none:  t.diagramEdgeArrowNone,
      start: t.diagramEdgeArrowStart,
      end:   t.diagramEdgeArrowEnd,
      both:  t.diagramEdgeArrowBoth,
   }
   const order: EdgeArrow[] = ['none', 'start', 'end', 'both']
   return order.map(arrow => ({ value: arrow, label: labels[arrow], icon: <EdgeArrowGlyph arrow={arrow} /> }))
}

/** The routing options for the inspector's `SegmentedIconToggle`. */
export function buildRoutingOptions(t: T): SegmentedIconToggleOption<EdgeRouting>[] {
   const labels: Record<EdgeRouting, string> = {
      straight:   t.diagramEdgeRoutingStraight,
      orthogonal: t.diagramEdgeRoutingOrthogonal,
   }
   const order: EdgeRouting[] = ['straight', 'orthogonal']
   return order.map(routing => ({ value: routing, label: labels[routing], icon: <EdgeRoutingGlyph routing={routing} /> }))
}

/** The line-style options (solid / dashed) for the inspector's `SegmentedIconToggle`. */
export function buildLineStyleOptions(t: T): SegmentedIconToggleOption<EdgeLineStyle>[] {
   const labels: Record<EdgeLineStyle, string> = {
      solid:  t.diagramEdgeLineSolid,
      dashed: t.diagramEdgeLineDashed,
   }
   const order: EdgeLineStyle[] = ['solid', 'dashed']
   return order.map(style => ({ value: style, label: labels[style], icon: <EdgeLineStyleGlyph style={style} /> }))
}
