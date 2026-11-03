// -- Type Imports --
import type { PlacedNode } from '../../lib/typst/model/types'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { enteredLength } from '../../lib/lengthUnits'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { NumberField } from '../../atoms/NumberField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// A line is at least a millimetre long.
const LENGTH_RANGE = { minMm: 1, maxMm: CUSTOM_PAPER_MAX_MM }

/** A line's Length (its width, along its own direction) and Angle (its rotation, turned about its center). */
export function LineFields({ node, edits }: { node: PlacedNode; edits: ShapeEdits }) {
   const { t } = useLang()
   return (
      <div className="flex gap-2">
         <TypstInspectorField label={t.typstShapeLength}>
            <LengthField
               value={storedLengthOf(node.width)}
               range={LENGTH_RANGE}
               ariaLabel={t.typstShapeLength}
               onCommit={value => { if (value !== null) edits.setGeometry({ width: enteredLength(value) }, 'width') }}
               className="w-full"
            />
         </TypstInspectorField>
         <TypstInspectorField label={t.typstShapeAngle}>
            <NumberField
               value={node.rotation ?? 0}
               unit="deg"
               ariaLabel={t.typstShapeAngle}
               invalidHint={t.fieldNotANumber}
               onCommit={value => { if (value !== null) edits.setGeometry({ rotation: value }, 'rotation') }}
               className="w-full"
            />
         </TypstInspectorField>
      </div>
   )
}
