// -- Type Imports --
import type { PlacedShape } from '../../lib/typst/model/types'
import type { ShapeCardKind } from '../../lib/typst/blockKinds'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { blockKindLabel } from '../../lib/typst/blockKinds'
import { newShape } from '../../lib/typst/shapeDefaults'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// The kinds one shape item switches between: its paint, opacity and frame stay. A line is a kind of its own.
const SWITCHABLE: readonly Exclude<ShapeCardKind, 'line'>[] = ['rectangle', 'ellipse', 'polygon', 'star']

const ICON_SIZE = 13

/** The Kind strip of a rectangle, an ellipse, a polygon or a star: icons alone, the name in the tooltip. A kind
 *  that is already the shape's keeps its own parameters. */
export function ShapeKindStrip({ shape, edits }: { shape: PlacedShape; edits: ShapeEdits }) {
   const { t } = useLang()
   return (
      <TypstInspectorField label={t.typstShapeKind}>
         <SegmentedIconToggle<Exclude<ShapeCardKind, 'line'>>
            options={SWITCHABLE.map(kind => ({
               value: kind,
               label: blockKindLabel(kind, t),
               icon:  <TypstBlockIcon kind={kind} size={ICON_SIZE} />,
            }))}
            value={shape.kind === 'line' || shape.kind === 'path' ? 'rectangle' : shape.kind}
            onChange={kind => { if (kind !== shape.kind) edits.setShape(newShape(kind), true) }}
            ariaLabel={t.typstShapeKind}
            iconOnly
         />
      </TypstInspectorField>
   )
}
