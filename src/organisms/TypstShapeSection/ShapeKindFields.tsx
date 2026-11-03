// -- Type Imports --
import type { ReactNode } from 'react'
import type { PlacedNode, PlacedShape } from '../../lib/typst/model/types'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Icon Imports --
import { Spline } from 'lucide-react'

// -- Utils Imports --
import { enteredLength } from '../../lib/lengthUnits'
import { convertShapeToPath } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'
import { POLYGON_SIDES_MAX, POLYGON_SIDES_MIN, STAR_POINTS_MAX, STAR_POINTS_MIN } from '../../lib/typst/shapeGeometry'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { LengthField } from '../../atoms/LengthField'
import { NumberField } from '../../atoms/NumberField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { PercentSlider } from './PercentSlider'

// A star's inner ratio runs strictly between 0 and 1, so its slider stays inside whole percents.
const RATIO_MIN_PERCENT = 1
const RATIO_MAX_PERCENT = 99

const RADIUS_RANGE = { minMm: 0, maxMm: CUSTOM_PAPER_MAX_MM }

/** One field on a row of two, the other half left empty as the Frame style's fields are. */
function HalfRow({ children }: { children: ReactNode }) {
   return (
      <div className="flex gap-2">
         {children}
         <div className="min-w-0 flex-1" />
      </div>
   )
}

/** The fields of the shape's own kind: a rectangle's Corner radius, a polygon's Sides, a star's Points and Inner
 *  ratio. An ellipse has none. */
export function ShapeKindFields({ node, shape, edits }: { node: PlacedNode; shape: PlacedShape; edits: ShapeEdits }) {
   const { t } = useLang()
   if (shape.kind === 'rectangle') {
      return (
         <HalfRow>
            <TypstInspectorField
               label={t.typstPlacedRadius}
               reset={node.frame?.radius === undefined ? null : { to: t.typstPlacedNoColor, onReset: () => edits.setFrame({ radius: null }, 'radius') }}
            >
               <LengthField
                  value={storedLengthOf(node.frame?.radius)}
                  range={RADIUS_RANGE}
                  allowEmpty
                  ariaLabel={t.typstPlacedRadius}
                  onCommit={value => edits.setFrame({ radius: value === null || value.mm <= 0 ? null : enteredLength(value) }, 'radius')}
                  className="w-full"
               />
            </TypstInspectorField>
         </HalfRow>
      )
   }
   if (shape.kind === 'polygon') {
      return (
         <HalfRow>
            <TypstInspectorField label={t.typstShapeSides}>
               <NumberField
                  value={shape.sides}
                  min={POLYGON_SIDES_MIN}
                  max={POLYGON_SIDES_MAX}
                  integer
                  ariaLabel={t.typstShapeSides}
                  invalidHint={t.fieldNotANumber}
                  onCommit={sides => { if (sides !== null) edits.setShape({ kind: 'polygon', sides }) }}
                  className="w-full"
               />
            </TypstInspectorField>
         </HalfRow>
      )
   }
   if (shape.kind === 'star') {
      const { points, innerRatio } = shape
      return (
         <>
            <HalfRow>
               <TypstInspectorField label={t.typstShapePoints}>
                  <NumberField
                     value={points}
                     min={STAR_POINTS_MIN}
                     max={STAR_POINTS_MAX}
                     integer
                     ariaLabel={t.typstShapePoints}
                     invalidHint={t.fieldNotANumber}
                     onCommit={next => { if (next !== null) edits.setShape({ kind: 'star', points: next, innerRatio }) }}
                     className="w-full"
                  />
               </TypstInspectorField>
            </HalfRow>
            <TypstInspectorField label={t.typstShapeInnerRatio}>
               <PercentSlider
                  value={Math.round(innerRatio * 100)}
                  min={RATIO_MIN_PERCENT}
                  max={RATIO_MAX_PERCENT}
                  ariaLabel={t.typstShapeInnerRatio}
                  invalidHint={t.fieldNotANumber}
                  onCommit={percent => edits.setShape({ kind: 'star', points, innerRatio: percent / 100 })}
               />
            </TypstInspectorField>
         </>
      )
   }
   return null
}

/** Convert to path, one way, on a polygon or a star: the shape keeps its look and becomes points to edit. Nothing for
 *  the other kinds. */
export function ConvertToPathField({ node }: { node: PlacedNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const kind = node.shape?.kind
   if (kind !== 'polygon' && kind !== 'star') return null
   const convert = (): void => {
      editing.commit(typstPropertyUndoKind(node.id, 'shape'), document => convertShapeToPath(document, node.id), { coalesce: false })
   }
   return (
      <div data-convert-to-path="" className="flex min-w-0 flex-col gap-1">
         <Button variant="default" size="sm" onClick={convert}>
            <Spline size={13} />{t.typstShapeConvertToPath}
         </Button>
         <span className="text-[11px] leading-snug text-muted">{t.typstShapeConvertToPathHelp}</span>
      </div>
   )
}
