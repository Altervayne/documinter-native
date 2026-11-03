// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Trash2 } from 'lucide-react'

// -- Type Imports --
import type { PlacedGradient, PlacedNode, PlacedPaint, PlacedTiling } from '../../lib/typst/model/types'
import type { ShapeEdits } from './useShapeEdits'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { enteredLength } from '../../lib/lengthUnits'
import { MIN_STOPS, insertStop, moveStop, paintColor, recolorStop, removeStop, startingGradient, startingTiling } from './fillEdits'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { Button } from '../../atoms/Button'
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { ColorSwatchField } from '../../molecules/ColorSwatchField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { BindableField } from '../TypstBlockPanel/BindableField'
import { ColorField } from '../TypstBlockPanel/ColorField'
import { GradientStopsBar } from './GradientStopsBar'
import { TilingPresetTiles } from './TilingPresetTiles'
import { storedColor } from './storedColor'

// #########
// # TYPES #
// #########

type FillMode = 'none' | 'solid' | 'gradient' | 'pattern'

interface PartProps<Paint extends PlacedPaint> {
   paint: Paint
   /** Writes the paint; `isNewKind` makes the change an undo step of its own. */
   write: (paint: PlacedPaint | null, isNewKind?: boolean) => void
}

// #############
// # CONSTANTS #
// #############

// A pattern's spacing is a tile's side: at least a millimetre, at most a hand's width.
const SPACING_RANGE = { minMm: 1, maxMm: 100 }

function modeOf(fill: PlacedPaint | undefined): FillMode {
   if (fill === undefined) return 'none'
   if (typeof fill === 'string') return 'solid'
   return fill.kind === 'gradient' ? 'gradient' : 'pattern'
}

// #########
// # PARTS #
// #########

function GradientFields({ paint: gradient, write }: PartProps<PlacedGradient>) {
   const { t } = useLang()
   const [selected, setSelected] = useState(0)
   const { stops } = gradient
   const selectedIndex = Math.min(selected, stops.length - 1)
   const stop = stops[selectedIndex]
   const canRemove = stops.length > MIN_STOPS
   const hasAngle = gradient.type !== 'radial'

   function remove(stopIndex: number): void {
      if (!canRemove) return
      setSelected(Math.min(stopIndex, stops.length - 2))
      write({ ...gradient, stops: removeStop(stops, stopIndex) })
   }

   function move(stopIndex: number, at: number): void {
      const moved = moveStop(stops, stopIndex, at)
      if (moved[stopIndex].at !== stops[stopIndex].at) write({ ...gradient, stops: moved })
   }

   return (
      <>
         <TypstInspectorField label={t.typstShapeGradientType}>
            <SegmentedIconToggle<PlacedGradient['type']>
               options={[
                  { value: 'linear', label: t.typstShapeGradientLinear },
                  { value: 'radial', label: t.typstShapeGradientRadial },
                  { value: 'conic', label: t.typstShapeGradientConic },
               ]}
               value={gradient.type}
               onChange={type => {
                  const { angle, ...rest } = gradient
                  write({ ...rest, type, ...(type !== 'radial' && angle !== undefined ? { angle } : {}) })
               }}
               ariaLabel={t.typstShapeGradientType}
            />
         </TypstInspectorField>
         <TypstInspectorField label={t.typstShapeGradientStops}>
            <GradientStopsBar
               stops={stops}
               selectedIndex={selectedIndex}
               onSelect={setSelected}
               onAdd={at => {
                  const added = insertStop(stops, at)
                  setSelected(added.index)
                  write({ ...gradient, stops: added.stops })
               }}
               onMove={move}
               onRemove={remove}
            />
         </TypstInspectorField>
         <div className="flex items-end gap-2">
            <TypstInspectorField label={t.typstShapeStopColor}>
               <div className="flex items-center gap-2">
                  <ColorSwatchField
                     value={stop.color}
                     title={t.typstShapeStopColor}
                     ariaLabel={t.typstShapeStopColor}
                     alpha
                     onChange={color => write({ ...gradient, stops: recolorStop(stops, selectedIndex, storedColor(color)) }, false)}
                  />
                  <span className="min-w-0 truncate font-mono text-xs text-muted">{stop.color}</span>
               </div>
            </TypstInspectorField>
            <TypstInspectorField label={t.typstShapeStopPosition}>
               <NumberField
                  value={Math.round(stop.at * 100)}
                  unit="%"
                  min={0}
                  max={100}
                  integer
                  ariaLabel={t.typstShapeStopPosition}
                  invalidHint={t.fieldNotANumber}
                  onCommit={percent => { if (percent !== null) move(selectedIndex, percent / 100) }}
                  className="w-full"
               />
            </TypstInspectorField>
            <Button
               variant="default"
               size="icon"
               className="h-7 w-7 shrink-0 p-0"
               title={t.typstShapeStopRemove}
               aria-label={t.typstShapeStopRemove}
               disabled={!canRemove}
               onClick={() => remove(selectedIndex)}
            >
               <Trash2 size={14} />
            </Button>
         </div>
         {hasAngle ? (
            <TypstInspectorField label={t.typstShapeAngle}>
               <NumberField
                  value={gradient.angle ?? 0}
                  unit="deg"
                  ariaLabel={t.typstShapeAngle}
                  invalidHint={t.fieldNotANumber}
                  onCommit={angle => { if (angle !== null) write({ ...gradient, angle }, false) }}
                  className="w-full"
               />
            </TypstInspectorField>
         ) : (
            <span className="text-[11px] leading-snug text-muted" data-gradient-help="">{t.typstShapeRadialHelp}</span>
         )}
      </>
   )
}

function PatternFields({ paint: tiling, write }: PartProps<PlacedTiling>) {
   const { t } = useLang()
   return (
      <>
         <TilingPresetTiles
            value={tiling.preset}
            color={tiling.color}
            labels={{
               stripes: t.typstShapePatternStripes,
               dots:    t.typstShapePatternDots,
               grid:    t.typstShapePatternGrid,
               hatch:   t.typstShapePatternHatch,
               checks:  t.typstShapePatternChecks,
            }}
            ariaLabel={t.typstShapePatternPreset}
            onChange={preset => { if (preset !== tiling.preset) write({ ...tiling, preset }) }}
         />
         <div className="flex gap-2">
            <TypstInspectorField label={t.typstShapeColor}>
               <ColorField
                  color={tiling.color}
                  title={t.typstShapePatternColor}
                  noneLabel={t.typstPlacedNoColor}
                  alpha
                  onPick={color => write({ ...tiling, color: storedColor(color) }, false)}
                  onClear={() => write(null)}
               />
            </TypstInspectorField>
            <TypstInspectorField label={t.typstShapePatternSpacing}>
               <LengthField
                  value={tiling.spacing.unit === 'em' ? null : tiling.spacing}
                  range={SPACING_RANGE}
                  ariaLabel={t.typstShapePatternSpacing}
                  onCommit={length => { if (length !== null) write({ ...tiling, spacing: enteredLength(length) }, false) }}
                  className="w-full"
               />
            </TypstInspectorField>
         </div>
      </>
   )
}

// #############
// # COMPONENT #
// #############

/** A shape's Fill: None, Solid, Gradient or Pattern, and the controls of the one chosen. A solid fill's color carries
 *  its own alpha and can be read from the data. A change of mode starts from the color the fill has now. Edits that
 *  restructure the paint (a mode, a gradient's type or stops, a preset) are undo steps of their own; the ones a drag
 *  or a typed value can repeat (a color, an angle, a spacing) coalesce. */
export function FillFields({ node, edits }: { node: PlacedNode; edits: ShapeEdits }) {
   const { t } = useLang()
   const fill = node.frame?.fill
   const mode = modeOf(fill)
   const write = (paint: PlacedPaint | null, isNewKind = true): void => edits.setFrame({ fill: paint }, 'fill', isNewKind)

   function switchMode(next: FillMode): void {
      if (next === mode) return
      const color = paintColor(fill)
      if (next === 'none') write(null)
      if (next === 'solid') write(color)
      if (next === 'gradient') write(startingGradient(color))
      if (next === 'pattern') write(startingTiling(color))
   }

   return (
      <>
         <TypstInspectorField label={t.typstPlacedFill}>
            <SegmentedIconToggle<FillMode>
               options={[
                  { value: 'none', label: t.typstShapeFillNone },
                  { value: 'solid', label: t.typstShapeFillSolid },
                  { value: 'gradient', label: t.typstShapeFillGradient },
                  { value: 'pattern', label: t.typstShapeFillPattern },
               ]}
               value={mode}
               onChange={switchMode}
               ariaLabel={t.typstPlacedFill}
            />
         </TypstInspectorField>
         {typeof fill === 'string' && (
            <BindableField target={{ nodeId: node.id, property: 'fill' }} label={t.typstShapeColor}>
               <ColorField
                  color={fill}
                  title={t.typstPlacedFillColor}
                  noneLabel={t.typstPlacedNoColor}
                  alpha
                  onPick={color => write(storedColor(color), false)}
                  onClear={() => write(null)}
               />
            </BindableField>
         )}
         {typeof fill === 'object' && fill.kind === 'gradient' && <GradientFields paint={fill} write={write} />}
         {typeof fill === 'object' && fill.kind === 'tiling' && <PatternFields paint={fill} write={write} />}
      </>
   )
}
