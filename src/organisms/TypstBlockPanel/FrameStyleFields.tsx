/*
 * The Frame style section of a placed item: the look of its frame whatever it holds, its border color and width,
 * corner radius, padding and fill. Each part is absent until set and resets to none; each change is one undo step.
 */

// -- Type Imports --
import type { Length, PlacedNode } from '../../lib/typst/model/types'
import type { PlacedFramePatch } from '../../lib/typst/model/placedOperations'
import type { EnteredLength } from '../../lib/lengthUnits'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { setPlacedFrame } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { enteredLength, enteredPoints } from '../../lib/lengthUnits'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { ColorSwatchField } from '../../molecules/ColorSwatchField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// #############
// # CONSTANTS #
// #############

// A border drawn from a color alone starts this wide, and one given a width alone starts in this color.
const DEFAULT_BORDER_WIDTH_PT = 1
const DEFAULT_BORDER_COLOR = '#000000'

const FRAME_LENGTH_RANGE = { minMm: 0, maxMm: CUSTOM_PAPER_MAX_MM }

// A border weight stays in points whatever the app's unit, and steps by half a point.
const BORDER_STEPS = { pt: 0.5 }

// #############
// # COMPONENT #
// #############

export function FrameStyleFields({ node }: { node: PlacedNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const stroke = node.frame?.stroke
   const toNone = (patch: PlacedFramePatch, property: string) => ({ to: t.typstPlacedNoColor, onReset: () => setFrame(patch, property) })

   function setFrame(patch: PlacedFramePatch, property: string): void {
      editing.commit(typstPropertyUndoKind(node.id, `frame-${property}`), document => setPlacedFrame(document, node.id, patch))
   }
   const lengthField = (label: string, value: Length | undefined, onCommit: (value: EnteredLength | null) => void, onReset: () => void) => (
      <TypstInspectorField label={label} reset={value === undefined ? null : { to: t.typstPlacedNoColor, onReset }}>
         <LengthField
            value={storedLengthOf(value)}
            range={FRAME_LENGTH_RANGE}
            allowEmpty
            ariaLabel={label}
            onCommit={onCommit}
            className="w-full"
         />
      </TypstInspectorField>
   )

   return (
      <>
         <div className="flex gap-2">
            <TypstInspectorField label={t.typstPlacedBorder} reset={stroke === undefined ? null : toNone({ stroke: null }, 'stroke')}>
               <ColorField
                  color={stroke?.color ?? null}
                  title={t.typstPlacedBorderColor}
                  noneLabel={t.typstPlacedNoColor}
                  onPick={color => setFrame({ stroke: { widthPt: stroke?.widthPt ?? DEFAULT_BORDER_WIDTH_PT, color } }, 'stroke')}
                  onClear={() => setFrame({ stroke: null }, 'stroke')}
               />
            </TypstInspectorField>
            <TypstInspectorField label={t.typstPlacedBorderWidth} reset={stroke === undefined ? null : toNone({ stroke: null }, 'stroke')}>
               <LengthField
                  value={stroke === undefined ? null : { unit: 'pt', value: stroke.widthPt }}
                  fixedUnit="pt"
                  steps={BORDER_STEPS}
                  range={FRAME_LENGTH_RANGE}
                  allowEmpty
                  ariaLabel={t.typstPlacedBorderWidth}
                  onCommit={value => setFrame({
                     stroke: value === null || value.mm <= 0 ? null : { widthPt: enteredPoints(value), color: stroke?.color ?? DEFAULT_BORDER_COLOR },
                  }, 'stroke')}
                  className="w-full"
               />
            </TypstInspectorField>
         </div>
         <div className="flex gap-2">
            {lengthField(t.typstPlacedRadius, node.frame?.radius,
               value => setFrame({ radius: value === null || value.mm <= 0 ? null : enteredLength(value) }, 'radius'),
               () => setFrame({ radius: null }, 'radius'))}
            {lengthField(t.typstPlacedPadding, node.frame?.inset,
               value => setFrame({ inset: value === null || value.mm <= 0 ? null : enteredLength(value) }, 'inset'),
               () => setFrame({ inset: null }, 'inset'))}
         </div>
         <TypstInspectorField label={t.typstPlacedFill} reset={node.frame?.fill === undefined ? null : toNone({ fill: null }, 'fill')}>
            <ColorField
               color={node.frame?.fill ?? null}
               title={t.typstPlacedFillColor}
               noneLabel={t.typstPlacedNoColor}
               onPick={color => setFrame({ fill: color }, 'fill')}
               onClear={() => setFrame({ fill: null }, 'fill')}
            />
         </TypstInspectorField>
      </>
   )
}

// ##########
// # FIELDS #
// ##########

interface ColorFieldProps {
   color:     string | null
   title:     string
   noneLabel: string
   onPick:    (color: string) => void
   onClear:   () => void
}

/** A swatch opening the app's color picker, with the color's hex beside it, or "None". */
function ColorField({ color, title, noneLabel, onPick, onClear }: ColorFieldProps) {
   return (
      <div className="flex items-center gap-2">
         <ColorSwatchField
            value={color ?? 'transparent'}
            title={title}
            ariaLabel={title}
            onChange={onPick}
            onReset={onClear}
            resetLabel={noneLabel}
         />
         <span className="min-w-0 truncate font-mono text-xs text-muted">{color ?? noneLabel}</span>
      </div>
   )
}
