// -- Type Imports --
import type { NodeShape } from '../lib/diagram'
import type { SegmentedIconToggleOption } from '../atoms/SegmentedIconToggle'
import type { T } from '../lib/i18n'

// -- Component Imports --
import { NodeShapeGlyph } from './DiagramShapeGlyph'

// #############
// # CONSTANTS #
// #############

/** The node shapes in display order; the heading shapes (banner/chevron) trail the geometric ones. */
export const NODE_SHAPE_ORDER: NodeShape[] =
   ['rectangle', 'rounded', 'pill', 'ellipse', 'diamond', 'banner', 'chevron']

/** The i18n key for each shape's human label. */
export const NODE_SHAPE_LABEL_KEYS: Record<NodeShape,
   'diagramShapeRectangle' | 'diagramShapeRounded' | 'diagramShapePill' | 'diagramShapeEllipse'
   | 'diagramShapeDiamond' | 'diagramShapeBanner' | 'diagramShapeChevron'> = {
   rectangle: 'diagramShapeRectangle',
   rounded:   'diagramShapeRounded',
   pill:      'diagramShapePill',
   ellipse:   'diagramShapeEllipse',
   diamond:   'diagramShapeDiamond',
   banner:    'diagramShapeBanner',
   chevron:   'diagramShapeChevron',
}

// #####################
// # SEGMENTED OPTIONS  #
// #####################

export function buildShapeOptions(t: T): SegmentedIconToggleOption<NodeShape>[] {
   return NODE_SHAPE_ORDER.map(shape => ({
      value: shape,
      label: t[NODE_SHAPE_LABEL_KEYS[shape]],
      icon:  <NodeShapeGlyph shape={shape} />,
   }))
}
