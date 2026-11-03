// -- Type Imports --
import type { PlacedNode } from '../../lib/typst/model/types'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { STARTING_FILL } from '../../lib/typst/shapeDefaults'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { BindableField } from '../TypstBlockPanel/BindableField'
import { ColorField } from '../TypstBlockPanel/ColorField'
import { storedColor } from './storedColor'

type FillMode = 'none' | 'solid'

/** A shape's Fill: None or Solid, and for a solid fill its color, which carries its own alpha and can be read from the
 *  data. Any other paint is not a solid color, so it reads as none here. */
export function FillFields({ node, edits }: { node: PlacedNode; edits: ShapeEdits }) {
   const { t } = useLang()
   const fill = node.frame?.fill
   const solid = typeof fill === 'string' ? fill : null
   return (
      <>
         <TypstInspectorField label={t.typstPlacedFill}>
            <SegmentedIconToggle<FillMode>
               options={[
                  { value: 'none', label: t.typstShapeFillNone },
                  { value: 'solid', label: t.typstShapeFillSolid },
               ]}
               value={solid === null ? 'none' : 'solid'}
               onChange={mode => {
                  if (mode === 'solid' && solid === null) edits.setFrame({ fill: STARTING_FILL }, 'fill')
                  if (mode === 'none' && fill !== undefined) edits.setFrame({ fill: null }, 'fill')
               }}
               ariaLabel={t.typstPlacedFill}
            />
         </TypstInspectorField>
         {solid !== null && (
            <BindableField target={{ nodeId: node.id, property: 'fill' }} label={t.typstShapeColor}>
               <ColorField
                  color={solid}
                  title={t.typstPlacedFillColor}
                  noneLabel={t.typstPlacedNoColor}
                  alpha
                  onPick={color => edits.setFrame({ fill: storedColor(color) }, 'fill')}
                  onClear={() => edits.setFrame({ fill: null }, 'fill')}
               />
            </BindableField>
         )}
      </>
   )
}
