// -- Type Imports --
import type { PlacedNode, PlacedStroke } from '../../lib/typst/model/types'
import type { StrokeGlyphKind } from '../../atoms/StrokeGlyph'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { enteredPoints } from '../../lib/lengthUnits'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { StrokeGlyph } from '../../atoms/StrokeGlyph'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { BindableField } from '../TypstBlockPanel/BindableField'
import { ColorField } from '../TypstBlockPanel/ColorField'
import { storedColor } from './storedColor'

// #############
// # CONSTANTS #
// #############

// A stroke made by picking a color alone starts this wide, in points.
const STARTING_WIDTH_PT = 1

// A stroke weight stays in points whatever the app's unit, and steps by half a point.
const WIDTH_STEPS = { pt: 0.5 }
const WIDTH_RANGE = { minMm: 0, maxMm: CUSTOM_PAPER_MAX_MM }

const GLYPH_SIZE = 18

type Dash = 'solid' | 'dashed' | 'dotted'
type Cap = 'flat' | 'round' | 'square'
type Join = 'miter' | 'round' | 'bevel'

// ###########
// # HELPERS #
// ###########

function glyph(kind: StrokeGlyphKind) {
   return <StrokeGlyph kind={kind} size={GLYPH_SIZE} />
}

// #############
// # COMPONENT #
// #############

/** A shape's stroke: its color (None takes the stroke away) and Width, then, while there is a stroke, its Dash, Cap
 *  and Join. Solid, flat and miter are the defaults and are stored as nothing. */
export function StrokeFields({ node, edits }: { node: PlacedNode; edits: ShapeEdits }) {
   const { t } = useLang()
   const stroke = node.frame?.stroke
   const setStroke = (next: PlacedStroke | null): void => edits.setFrame({ stroke: next }, 'stroke')
   const withPart = (current: PlacedStroke, part: Partial<PlacedStroke>): PlacedStroke => ({ ...current, ...part })

   return (
      <>
         <div className="flex gap-2">
            <BindableField
               target={{ nodeId: node.id, property: 'strokeColor' }}
               label={t.typstShapeStroke}
               reset={stroke === undefined ? null : { to: t.typstPlacedNoColor, onReset: () => setStroke(null) }}
            >
               <ColorField
                  color={stroke?.color ?? null}
                  title={t.typstShapeStrokeColor}
                  noneLabel={t.typstPlacedNoColor}
                  alpha
                  onPick={color => setStroke({ ...stroke, widthPt: stroke?.widthPt ?? STARTING_WIDTH_PT, color: storedColor(color) })}
                  onClear={() => setStroke(null)}
               />
            </BindableField>
            <TypstInspectorField label={t.typstPlacedBorderWidth}>
               <LengthField
                  value={stroke === undefined ? null : { unit: 'pt', value: stroke.widthPt }}
                  fixedUnit="pt"
                  steps={WIDTH_STEPS}
                  range={WIDTH_RANGE}
                  allowEmpty
                  placeholder="0"
                  disabled={stroke === undefined}
                  ariaLabel={t.typstShapeStrokeWidth}
                  onCommit={value => {
                     if (stroke === undefined) return
                     setStroke(value === null || value.mm <= 0 ? null : withPart(stroke, { widthPt: enteredPoints(value) }))
                  }}
                  className="w-full"
               />
            </TypstInspectorField>
         </div>
         {stroke !== undefined && (
            <>
               <TypstInspectorField label={t.typstShapeDash}>
                  <SegmentedIconToggle<Dash>
                     options={[
                        { value: 'solid', label: t.typstShapeDashSolid, icon: glyph('dash-solid') },
                        { value: 'dashed', label: t.typstShapeDashDashed, icon: glyph('dash-dashed') },
                        { value: 'dotted', label: t.typstShapeDashDotted, icon: glyph('dash-dotted') },
                     ]}
                     value={stroke.dash ?? 'solid'}
                     onChange={dash => setStroke(withPart(stroke, { dash: dash === 'solid' ? undefined : dash }))}
                     ariaLabel={t.typstShapeDash}
                  />
               </TypstInspectorField>
               <div className="flex gap-2">
                  <TypstInspectorField label={t.typstShapeCap}>
                     <SegmentedIconToggle<Cap>
                        options={[
                           { value: 'flat', label: t.typstShapeCapFlat, title: t.typstShapeCapFlatTitle, icon: glyph('cap-flat') },
                           { value: 'round', label: t.typstShapeCapRound, title: t.typstShapeCapRoundTitle, icon: glyph('cap-round') },
                           { value: 'square', label: t.typstShapeCapSquare, title: t.typstShapeCapSquareTitle, icon: glyph('cap-square') },
                        ]}
                        value={stroke.cap ?? 'flat'}
                        onChange={cap => setStroke(withPart(stroke, { cap: cap === 'flat' ? undefined : cap }))}
                        ariaLabel={t.typstShapeCap}
                        iconOnly
                     />
                  </TypstInspectorField>
                  <TypstInspectorField label={t.typstShapeJoin}>
                     <SegmentedIconToggle<Join>
                        options={[
                           { value: 'miter', label: t.typstShapeJoinMiter, title: t.typstShapeJoinMiterTitle, icon: glyph('join-miter') },
                           { value: 'round', label: t.typstShapeJoinRound, title: t.typstShapeJoinRoundTitle, icon: glyph('join-round') },
                           { value: 'bevel', label: t.typstShapeJoinBevel, title: t.typstShapeJoinBevelTitle, icon: glyph('join-bevel') },
                        ]}
                        value={stroke.join ?? 'miter'}
                        onChange={join => setStroke(withPart(stroke, { join: join === 'miter' ? undefined : join }))}
                        ariaLabel={t.typstShapeJoin}
                        iconOnly
                     />
                  </TypstInspectorField>
               </div>
            </>
         )}
      </>
   )
}
