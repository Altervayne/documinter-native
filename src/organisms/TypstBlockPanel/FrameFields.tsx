/*
 * The Frame section: the box around what the node holds. For a placed item, its size with the edge that stays put
 * while a side fits its content, its rotation, where its content sits in it, and how an image alone in it fills
 * it. For an image alone in a placed frame, that fill. For a node sitting straight in a grid cell, the cell's Align
 * content and Fill. Each change is one undo step.
 */

// -- Type Imports --
import type { BlockNode, FlowNode, Length, PlacedNode } from '../../lib/typst/model/types'
import type { PlacedGeometry } from '../../lib/typst/model/placedOperations'
import type { EnteredLength } from '../../lib/lengthUnits'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { imageFrameHolding, isImageFrame, setPlacedGeometry } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { enteredLength } from '../../lib/lengthUnits'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'
import { placedFractions } from '../../lib/typst/placedGeometry'
import { growthHint } from '../../lib/typst/placedFrameWords'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { NumberField } from '../../atoms/NumberField'
import { Slider } from '../../atoms/Slider'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstContentAlignField } from '../TypstContentAlignField'
import { TypstImageFitField } from '../TypstImageFitField'
import { CellAlignField } from './CellAlignField'
import { CellFillField } from './CellFillField'

// #############
// # CONSTANTS #
// #############

// The slider covers every angle an item can take, as the rotation handle does (the model keeps (-180, 180]).
const ROTATION_SLIDER_MIN = -180
const ROTATION_SLIDER_MAX = 180

// A frame side the size fields take; the resize handles keep the same floor.
const FRAME_SIZE_RANGE = { minMm: 5, maxMm: CUSTOM_PAPER_MAX_MM }

// #############
// # COMPONENT #
// #############

interface FrameFieldsProps {
   node: FlowNode
   /** The node when it is a placed item that frames itself (in the flow or a page item). */
   item: PlacedNode | null
   leaf: BlockNode | null
}

export function FrameFields({ node, item, leaf }: FrameFieldsProps) {
   const editing = useTypstEditing()
   const imageFrame = leaf?.type === 'image' ? imageFrameHolding(editing.document, leaf.id) : null
   return (
      <>
         {item !== null && <PlacedFrameFields node={item} />}
         {imageFrame !== null && <TypstImageFitField frame={imageFrame} />}
         <CellAlignField nodeId={node.id} />
         <CellFillField nodeId={node.id} />
      </>
   )
}

function PlacedFrameFields({ node }: { node: PlacedNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const isImage = isImageFrame(node)
   const rotation = node.rotation ?? 0
   const growth = growthHint(node, placedFractions(editing.document, node.id) ?? [0, 0], t)

   const setGeometry = (geometry: PlacedGeometry, property: string): void => {
      editing.commit(typstPropertyUndoKind(node.id, property), document => setPlacedGeometry(document, node.id, geometry))
   }
   const sizeField = (label: string, value: Length | undefined, placeholder: string, onCommit: (value: EnteredLength | null) => void) => (
      <TypstInspectorField label={label}>
         <LengthField
            value={storedLengthOf(value)}
            range={FRAME_SIZE_RANGE}
            allowEmpty
            placeholder={placeholder}
            ariaLabel={label}
            onCommit={onCommit}
            className="w-full"
         />
      </TypstInspectorField>
   )

   return (
      <>
         <div className="flex flex-col gap-1">
            <div className="flex gap-2">
               {sizeField(t.typstPlacedWidth, node.width, t.typstPlacedFitsContent,
                  value => setGeometry({ width: value === null ? null : enteredLength(value) }, 'width'))}
               {sizeField(t.typstPlacedHeight, node.height, isImage ? t.typstPlacedFollowsImage : t.typstPlacedFitsContent,
                  value => setGeometry({ height: value === null ? null : enteredLength(value) }, 'height'))}
            </div>
            {growth !== null && <span className="text-[11px] leading-snug text-muted">{growth}</span>}
         </div>

         <TypstInspectorField
            label={t.typstPlacedRotation}
            reset={node.rotation === undefined ? null : { to: '0 deg', onReset: () => setGeometry({ rotation: 0 }, 'rotation') }}
         >
            <div className="flex items-center gap-2">
               <Slider
                  value={Math.max(ROTATION_SLIDER_MIN, Math.min(ROTATION_SLIDER_MAX, rotation))}
                  min={ROTATION_SLIDER_MIN}
                  max={ROTATION_SLIDER_MAX}
                  ariaLabel={t.typstPlacedRotation}
                  onChange={value => setGeometry({ rotation: value }, 'rotation')}
                  className="min-w-0 flex-1"
               />
               <NumberField
                  value={rotation}
                  unit="deg"
                  ariaLabel={t.typstPlacedRotation}
                  invalidHint={t.fieldNotANumber}
                  onCommit={value => { if (value !== null) setGeometry({ rotation: value }, 'rotation') }}
                  className="w-[84px] shrink-0"
               />
            </div>
         </TypstInspectorField>

         <TypstContentAlignField node={node} />
         {isImage && <TypstImageFitField frame={node} />}
      </>
   )
}
