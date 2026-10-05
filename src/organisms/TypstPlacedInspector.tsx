/*
 * The Block panel's sections for a placed item. Its own section (Page item for a page template item, Placed item for
 * one that moves with the text) opens with its Label, left out while its lone text block is a slot (the slot's Label
 * is the item's name then), and the fields its caller passes (Position, Lock, Shows on, Layer), then, for
 * one that moves with the text, which block it is anchored to and from which corner, and its layer; its offsets from
 * that corner (a page item's, from its corner of the page) in millimetres; its frame's size, with the edge that stays
 * put on a side fitting the content, its rotation, how an image alone in it fills it, and its rules. The Frame
 * section follows: where its content sits in it, and the look of the frame whatever it holds (border, corner radius,
 * padding, fill). While it is selected and in front it warns when it covers text, since Typst never wraps text around
 * it. Every field edits through the placed operations, each change one undo step.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Anchor, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { HorizontalSide } from '../lib/typst/model/placedAnchors'
import type { Length, PlacedNode, TypstDocument } from '../lib/typst/model/types'
import type { PlacedFramePatch, PlacedGeometry } from '../lib/typst/model/placedOperations'
import type { T } from '../lib/i18n'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { blockKindLabel, nodeDisplayName } from '../lib/typst/blockKinds'
import { findNode } from '../lib/typst/model/nodeIndex'
import { anchorOf, sideOfNode } from '../lib/typst/model/placedAnchors'
import { placedTakesLayer } from '../lib/typst/model/placedLayer'
import { loneSlotOf, loneTextBlockOf } from '../lib/typst/model/placedName'
import { isImageFrame, setPlacedFrame, setPlacedGeometry } from '../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { lengthToPt, ptToMm } from '../lib/typst/pageContentArea'
import { placedFractions } from '../lib/typst/placedGeometry'
import { fromPageText, growthHint } from '../lib/typst/placedFrameWords'

// -- Component Imports --
import { NumberField } from '../atoms/NumberField'
import { Slider } from '../atoms/Slider'
import { ColorSwatchField } from '../molecules/ColorSwatchField'
import { TypstPanelSection } from '../molecules/TypstPanelSection'
import { TypstContentAlignField } from './TypstContentAlignField'
import { TypstImageFitField } from './TypstImageFitField'
import { TypstLayerField } from './TypstLayerField'
import { TypstPlacedLabelField } from './TypstPlacedLabelField'
import { NodeRulesFields } from './TypstRules/NodeRulesFields'

// #############
// # CONSTANTS #
// #############

const ANCHOR_NAME_LENGTH = 40

const LABEL_PLACEHOLDER_LENGTH = 60

// The slider covers every angle an item can take, as the rotation handle does (the model keeps (-180, 180]).
const ROTATION_SLIDER_MIN = -180
const ROTATION_SLIDER_MAX = 180

// A border drawn from a color alone starts this wide, and one given a width alone starts in this color.
const DEFAULT_BORDER_WIDTH_PT = 1
const DEFAULT_BORDER_COLOR = '#000000'

// ###########
// # HELPERS #
// ###########

function millimetresOf(length: Length | undefined): number | null {
   return length === undefined ? null : ptToMm(lengthToPt(length))
}

function millimetres(value: number): Length {
   return { unit: 'mm', value: Math.round(value * 10) / 10 }
}

function cornerText(side: HorizontalSide, t: T): string {
   return side === 'right' ? t.typstPlacedCornerRight : side === 'center' ? t.typstPlacedCornerCenter : t.typstPlacedCornerLeft
}

function fromCornerText(side: HorizontalSide, name: string, t: T): string {
   const template = side === 'right' ? t.typstPlacedFromRight : side === 'center' ? t.typstPlacedFromCenter : t.typstPlacedFromLeft
   return template.replace('{name}', () => name)
}

/** The anchor's name and side, or null for an item anchored to nothing. */
function anchorInfo(document: TypstDocument, placedId: string, t: T): { name: string; side: HorizontalSide } | null {
   const anchorId = anchorOf(document, placedId)
   const anchor = anchorId === null ? undefined : findNode(document, anchorId)?.node
   if (anchor === undefined) return null
   return { name: nodeDisplayName(anchor, t, ANCHOR_NAME_LENGTH), side: sideOfNode(anchor) }
}

// #############
// # COMPONENT #
// #############

interface TypstPlacedInspectorProps {
   node:      PlacedNode
   /** The fields opening the item's section, above its anchor and geometry. */
   children?: ReactNode
}

export function TypstPlacedInspector({ node, children }: TypstPlacedInspectorProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const anchor = anchorInfo(editing.document, node.id, t)
   const isPageItem = findNode(editing.document, node.id)?.parent.kind === 'masterRegion'
   const hasLayer = !isPageItem && placedTakesLayer(editing.document, node.id)
   const isImage = isImageFrame(node)
   const rotation = node.rotation ?? 0
   const stroke = node.frame?.stroke
   const [beforeCorner, afterCorner = ''] = t.typstPlacedAnchorValue.split('{corner}')
   const growth = growthHint(node, placedFractions(editing.document, node.id) ?? [0, 0], t)
   const loneText = loneTextBlockOf(node)
   const labelPlaceholder = loneText === null ? blockKindLabel('placed', t) : nodeDisplayName(loneText, t, LABEL_PLACEHOLDER_LENGTH)

   const setGeometry = (geometry: PlacedGeometry, property: string): void => {
      editing.commit(typstPropertyUndoKind(node.id, property), document => setPlacedGeometry(document, node.id, geometry))
   }
   const setFrame = (patch: PlacedFramePatch, property: string): void => {
      editing.commit(typstPropertyUndoKind(node.id, `frame-${property}`), document => setPlacedFrame(document, node.id, patch))
   }
   const lengthField = (label: string, value: Length | undefined, unit: string, onCommit: (value: number | null) => void, options: { allowEmpty?: boolean; min?: number; placeholder?: string } = {}): ReactNode => (
      <InspectorField label={label}>
         <NumberField
            value={millimetresOf(value)}
            unit={unit}
            min={options.min}
            allowEmpty={options.allowEmpty}
            placeholder={options.placeholder}
            ariaLabel={label}
            invalidHint={t.fieldNotANumber}
            onCommit={onCommit}
            className="w-full"
         />
      </InspectorField>
   )

   return (
      <>
         <TypstPanelSection title={isPageItem ? t.typstPanelPageItem : t.typstCatalogPlaced}>
            {loneSlotOf(node) === null && <TypstPlacedLabelField node={node} placeholder={labelPlaceholder} />}
            {children}
            {anchor !== null && (
               <div className="flex flex-col gap-1">
                  <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{t.typstPlacedAnchor}</span>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-text">
                     <Anchor size={13} className="shrink-0 text-muted" />
                     <span className="min-w-0 truncate">
                        {beforeCorner.replace('{name}', () => anchor.name)}
                        <span className="text-muted">{cornerText(anchor.side, t)}</span>
                        {afterCorner.replace('{name}', () => anchor.name)}
                     </span>
                  </div>
               </div>
            )}
            {hasLayer && <TypstLayerField itemId={node.id} layer={node.layer} />}

            <div className="flex flex-col gap-1">
               <div className="flex gap-2">
                  {lengthField(t.typstPlacedOffsetX, node.dx, 'mm', value => { if (value !== null) setGeometry({ dx: millimetres(value) }, 'dx') })}
                  {lengthField(t.typstPlacedOffsetY, node.dy, 'mm', value => { if (value !== null) setGeometry({ dy: millimetres(value) }, 'dy') })}
               </div>
               {anchor !== null && <span className="text-[0.68rem] leading-snug text-muted/70">{fromCornerText(anchor.side, anchor.name, t)}</span>}
               {anchor === null && isPageItem && (
                  <span className="text-[0.68rem] leading-snug text-muted/70">{fromPageText(node.align ?? 'top-left', t)}</span>
               )}
            </div>

            <div className="flex flex-col gap-1">
               <div className="flex gap-2">
                  {lengthField(t.typstPlacedWidth, node.width, 'mm', value => setGeometry({ width: value === null ? null : millimetres(value) }, 'width'),
                     { allowEmpty: true, min: 5, placeholder: t.typstPlacedFitsContent })}
                  {lengthField(t.typstPlacedHeight, node.height, 'mm', value => setGeometry({ height: value === null ? null : millimetres(value) }, 'height'),
                     { allowEmpty: true, min: 5, placeholder: isImage ? t.typstPlacedFollowsImage : t.typstPlacedFitsContent })}
               </div>
               {growth !== null && <span className="text-[0.68rem] leading-snug text-muted/70">{growth}</span>}
            </div>

            {isImage && <TypstImageFitField frame={node} />}

            <InspectorField label={t.typstPlacedRotation}>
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
            </InspectorField>
            <NodeRulesFields node={node} />
         </TypstPanelSection>

         <TypstPanelSection title={t.typstPlacedFrame}>
            <TypstContentAlignField node={node} />
            <div className="flex gap-2">
               <InspectorField label={t.typstPlacedBorder}>
                  <ColorField
                     color={stroke?.color ?? null}
                     title={t.typstPlacedBorderColor}
                     noneLabel={t.typstPlacedNoColor}
                     onPick={color => setFrame({ stroke: { widthPt: stroke?.widthPt ?? DEFAULT_BORDER_WIDTH_PT, color } }, 'stroke')}
                     onClear={() => setFrame({ stroke: null }, 'stroke')}
                  />
               </InspectorField>
               <InspectorField label={t.typstPlacedBorderWidth}>
                  <NumberField
                     value={stroke?.widthPt ?? null}
                     unit="pt"
                     min={0}
                     step={0.5}
                     allowEmpty
                     ariaLabel={t.typstPlacedBorderWidth}
                     invalidHint={t.fieldNotANumber}
                     onCommit={value => setFrame({
                        stroke: value === null || value <= 0 ? null : { widthPt: value, color: stroke?.color ?? DEFAULT_BORDER_COLOR },
                     }, 'stroke')}
                     className="w-full"
                  />
               </InspectorField>
            </div>
            <div className="flex gap-2">
               {lengthField(t.typstPlacedRadius, node.frame?.radius, 'mm', value => setFrame({ radius: value === null || value <= 0 ? null : millimetres(value) }, 'radius'),
                  { allowEmpty: true, min: 0 })}
               {lengthField(t.typstPlacedPadding, node.frame?.inset, 'mm', value => setFrame({ inset: value === null || value <= 0 ? null : millimetres(value) }, 'inset'),
                  { allowEmpty: true, min: 0 })}
            </div>
            <InspectorField label={t.typstPlacedFill}>
               <ColorField
                  color={node.frame?.fill ?? null}
                  title={t.typstPlacedFillColor}
                  noneLabel={t.typstPlacedNoColor}
                  onPick={color => setFrame({ fill: color }, 'fill')}
                  onClear={() => setFrame({ fill: null }, 'fill')}
               />
            </InspectorField>
         </TypstPanelSection>

         {editing.overlappingItem === node.id && (
            <div className="flex gap-2 rounded-md border border-yellow/40 bg-yellow/10 px-2.5 py-2 text-[0.7rem] leading-relaxed text-yellow">
               <TriangleAlert size={13} className="mt-0.5 shrink-0" />
               <span>{t.typstPlacedOverlap}</span>
            </div>
         )}
         {anchor !== null && (
            <div className="flex gap-2 rounded-md border border-border bg-el/50 px-2.5 py-2 text-[0.7rem] leading-relaxed text-muted/70">
               <Anchor size={13} className="mt-0.5 shrink-0 text-muted" />
               <span>{t.typstPlacedMovesWith.replace('{name}', () => anchor.name)}</span>
            </div>
         )}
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

interface InspectorFieldProps {
   label:    string
   children: ReactNode
}

function InspectorField({ label, children }: InspectorFieldProps) {
   return (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{label}</span>
         {children}
      </div>
   )
}
