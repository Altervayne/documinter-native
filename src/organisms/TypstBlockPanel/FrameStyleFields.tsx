/*
 * The Frame style section of a placed item: the look of its frame whatever it holds, its border color and width,
 * corner radius, padding and fill. Each part is absent until set and resets to none; each change is one undo step.
 * The border's color and the fill can each be read from the data, the color set here then being the fallback.
 */

// -- Type Imports --
import type { Length, PlacedNode } from '../../lib/typst/model/types'
import type { PlacedFramePatch } from '../../lib/typst/model/placedOperations'
import type { EnteredLength } from '../../lib/lengthUnits'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { setPlacedFrame } from '../../lib/typst/model/placedOperations'
import { solidFill } from '../../lib/typst/model/placedPaint'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { enteredLength, enteredPoints } from '../../lib/lengthUnits'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { BindableField } from './BindableField'
import { ColorField } from './ColorField'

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
         <BindableField
            target={{ nodeId: node.id, property: 'strokeColor' }}
            label={t.typstPlacedBorder}
            reset={stroke === undefined ? null : toNone({ stroke: null }, 'stroke')}
         >
            <ColorField
               color={stroke?.color ?? null}
               title={t.typstPlacedBorderColor}
               noneLabel={t.typstPlacedNoColor}
               onPick={color => setFrame({ stroke: { widthPt: stroke?.widthPt ?? DEFAULT_BORDER_WIDTH_PT, color } }, 'stroke')}
               onClear={() => setFrame({ stroke: null }, 'stroke')}
            />
         </BindableField>
         <div className="flex gap-2">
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
            {lengthField(t.typstPlacedRadius, node.frame?.radius,
               value => setFrame({ radius: value === null || value.mm <= 0 ? null : enteredLength(value) }, 'radius'),
               () => setFrame({ radius: null }, 'radius'))}
         </div>
         <div className="flex gap-2">
            {lengthField(t.typstPlacedPadding, node.frame?.inset,
               value => setFrame({ inset: value === null || value.mm <= 0 ? null : enteredLength(value) }, 'inset'),
               () => setFrame({ inset: null }, 'inset'))}
            <div className="min-w-0 flex-1" />
         </div>
         <BindableField
            target={{ nodeId: node.id, property: 'fill' }}
            label={t.typstPlacedFill}
            reset={node.frame?.fill === undefined ? null : toNone({ fill: null }, 'fill')}
         >
            <ColorField
               color={solidFill(node.frame) ?? null}
               title={t.typstPlacedFillColor}
               noneLabel={t.typstPlacedNoColor}
               onPick={color => setFrame({ fill: color }, 'fill')}
               onClear={() => setFrame({ fill: null }, 'fill')}
            />
         </BindableField>
      </>
   )
}
