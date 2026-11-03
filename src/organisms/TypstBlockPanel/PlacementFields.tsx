/*
 * The Placement section of a placed item: where it is. Its Position (Stay on page, Move with text), then for one
 * that moves with the text the block it is anchored to and from which corner, and once a Stay on page put it back
 * in the flow, the page it now lives on; its offsets from that corner (a page item's, from its corner of the page);
 * its layer, and while it is in front and covers text, the warning that Typst never wraps text around it; a page
 * item's stacking order within its layer. Each change is one undo step.
 */

// -- Icon Imports --
import { Anchor, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { HorizontalSide } from '../../lib/typst/model/placedAnchors'
import type { PlacedNode } from '../../lib/typst/model/types'
import type { PlacedGeometry } from '../../lib/typst/model/placedOperations'
import type { T } from '../../lib/i18n'
import type { EnteredLength } from '../../lib/lengthUnits'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { placedTakesLayer } from '../../lib/typst/model/placedLayer'
import { setPlacedGeometry } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { enteredLength } from '../../lib/lengthUnits'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'
import { isPageItemNode } from '../../lib/typst/arrangeMenuEntries'
import { anchorInfo, fromPageText } from '../../lib/typst/placedFrameWords'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'
import { TypstArrangeField } from '../TypstArrangeField'
import { TypstLayerField } from '../TypstLayerField'
import { TypstPositionField } from '../TypstPositionField'

// #############
// # CONSTANTS #
// #############

// An offset reaches across the largest paper either way.
const OFFSET_RANGE = { minMm: -CUSTOM_PAPER_MAX_MM, maxMm: CUSTOM_PAPER_MAX_MM }

// ###########
// # HELPERS #
// ###########

function cornerText(side: HorizontalSide, t: T): string {
   return side === 'right' ? t.typstPlacedCornerRight : side === 'center' ? t.typstPlacedCornerCenter : t.typstPlacedCornerLeft
}

function fromCornerText(side: HorizontalSide, name: string, t: T): string {
   const template = side === 'right' ? t.typstPlacedFromRight : side === 'center' ? t.typstPlacedFromCenter : t.typstPlacedFromLeft
   return template.replace('{name}', () => name)
}

// #############
// # COMPONENT #
// #############

export function PlacementFields({ node }: { node: PlacedNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const isPageItem = findNode(editing.document, node.id)?.parent.kind === 'masterRegion'
   const anchor = anchorInfo(editing.document, node.id, t)
   const hasLayer = placedTakesLayer(editing.document, node.id)
   const [beforeCorner, afterCorner = ''] = t.typstPlacedAnchorValue.split('{corner}')
   const backToFlow = !isPageItem && editing.positionNote?.kind === 'flow' && editing.positionNote.itemId === node.id ? editing.positionNote : null

   const setGeometry = (geometry: PlacedGeometry, property: string): void => {
      editing.commit(typstPropertyUndoKind(node.id, property), document => setPlacedGeometry(document, node.id, geometry))
   }
   const offsetField = (label: string, value: PlacedNode['dx'], onCommit: (value: EnteredLength) => void) => (
      <TypstInspectorField label={label}>
         <LengthField
            value={storedLengthOf(value)}
            range={OFFSET_RANGE}
            ariaLabel={label}
            onCommit={next => { if (next !== null) onCommit(next) }}
            className="w-full"
         />
      </TypstInspectorField>
   )

   return (
      <>
         <TypstPositionField itemId={node.id} isOnPage={isPageItem} />
         {backToFlow !== null && anchor !== null && (
            <TypstPanelNote icon={<Anchor size={13} />}>
               {t.typstPlacedBackToFlow.replace('{page}', String(backToFlow.page + 1)).replace('{name}', () => anchor.name)}
            </TypstPanelNote>
         )}
         {anchor !== null && (
            <TypstInspectorField label={t.typstPlacedAnchor}>
               <div className="flex min-w-0 items-center gap-1.5 text-xs text-text">
                  <Anchor size={13} className="shrink-0 text-muted" />
                  <span className="min-w-0 truncate">
                     {beforeCorner.replace('{name}', () => anchor.name)}
                     <span className="text-muted">{cornerText(anchor.side, t)}</span>
                     {afterCorner.replace('{name}', () => anchor.name)}
                  </span>
               </div>
            </TypstInspectorField>
         )}
         <div className="flex flex-col gap-1">
            <div className="flex gap-2">
               {offsetField(t.typstPlacedOffsetX, node.dx, value => setGeometry({ dx: enteredLength(value) }, 'dx'))}
               {offsetField(t.typstPlacedOffsetY, node.dy, value => setGeometry({ dy: enteredLength(value) }, 'dy'))}
            </div>
            {anchor !== null && <span className="text-[11px] leading-snug text-muted">{fromCornerText(anchor.side, anchor.name, t)}</span>}
            {anchor === null && isPageItem && <span className="text-[11px] leading-snug text-muted">{fromPageText(node.align ?? 'top-left', t)}</span>}
         </div>
         {hasLayer && <TypstLayerField itemId={node.id} layer={node.layer} />}
         {isPageItemNode(editing.document, node.id) && <TypstArrangeField itemId={node.id} />}
         {editing.overlappingItem === node.id && (
            <TypstPanelNote icon={<TriangleAlert size={13} />} tone="warning">{t.typstPlacedOverlap}</TypstPanelNote>
         )}
      </>
   )
}
