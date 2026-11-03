// -- Type Imports --
import type { PlacedNode } from '../../lib/typst/model/types'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { PercentSlider } from './PercentSlider'

const OPAQUE_PERCENT = 100

/** A shape's one Opacity slider: it scales the alpha of the fill and the stroke together. */
export function OpacityField({ node, edits }: { node: PlacedNode; edits: ShapeEdits }) {
   const { t } = useLang()
   const percent = Math.round((node.opacity ?? 1) * OPAQUE_PERCENT)
   return (
      <TypstInspectorField
         label={t.typstShapeOpacity}
         help={t.typstShapeOpacityHelp}
         reset={node.opacity === undefined ? null : { to: `${OPAQUE_PERCENT}%`, onReset: () => edits.setOpacity(null) }}
      >
         <PercentSlider
            value={percent}
            min={1}
            max={OPAQUE_PERCENT}
            ariaLabel={t.typstShapeOpacity}
            invalidHint={t.fieldNotANumber}
            onCommit={next => edits.setOpacity(next >= OPAQUE_PERCENT ? null : next / OPAQUE_PERCENT)}
         />
      </TypstInspectorField>
   )
}
