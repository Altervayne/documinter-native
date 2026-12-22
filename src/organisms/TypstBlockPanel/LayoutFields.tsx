/*
 * The Layout section of a leaf: its width, its alignment, the space above and below it, and an image's height. A
 * text block in a grid cell or a placed frame with no alignment of its own follows the cell's or the frame's Align
 * content (a cell with no side of its own passes the frame's on): the toggle shows the side its lines take and says
 * so, and once it is set a Follow the cell or Follow the frame action unsets it again, the alignment's way back to
 * its default there. Each change is one undo step.
 */

// -- Icon Imports --
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Frame, Grid2x2 } from 'lucide-react'

// -- Type Imports --
import type { BlockNode, LeafAlign, NodeId, PlacedNode, TypstDocument } from '../../lib/typst/model/types'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'
import { movableTargetOf } from '../../lib/typst/editPermissions'
import { cellAlignOf, cellOfNode } from '../../lib/typst/model/cellAlign'
import { JUSTIFIABLE_LEAF_TYPES, sideOfAlign } from '../../lib/typst/model/leafBlock'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { contentAlignOf, contentAlignReach } from '../../lib/typst/model/placedContentAlign'
import { isSlotEligible } from '../../lib/typst/model/slotSetting'
import { storedWidthPercent } from '../../lib/typst/widthResize'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// ###########
// # HELPERS #
// ###########

/** The placed frame whose Align content places a node's lines, null outside one (or in an image frame). */
function aligningFrameOf(document: TypstDocument, nodeId: NodeId): PlacedNode | null {
   const frameId = movableTargetOf(document, nodeId)
   const frame = frameId === null ? undefined : findNode(document, frameId)?.node
   return frame?.kind === 'placed' && contentAlignReach(frame) !== 'none' ? frame : null
}

// #############
// # COMPONENT #
// #############

export function LayoutFields({ leaf }: { leaf: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(leaf.id)
   if (operations === null) return null
   const cellHome = isSlotEligible(leaf) ? cellOfNode(editing.document, leaf.id) : null
   const frameAround = isSlotEligible(leaf) ? aligningFrameOf(editing.document, leaf.id) : null
   const alignCell = cellHome !== null && (cellHome.cell.align !== undefined || frameAround === null) ? cellHome : null
   const alignFrame = alignCell === null ? frameAround : null
   const followsFrame = alignFrame !== null && leaf.align === undefined
   const followsCell = alignCell !== null && leaf.align === undefined
   const followed = alignCell !== null ? cellAlignOf(alignCell.cell, alignCell.grid).horizontal : alignFrame !== null ? contentAlignOf(alignFrame).horizontal : 'left'
   const defaultAlign: LeafAlign = leaf.type === 'image' ? 'center' : followed
   const canJustify = JUSTIFIABLE_LEAF_TYPES.has(leaf.type)
   const align = (canJustify ? leaf.align : sideOfAlign(leaf.align)) ?? defaultAlign
   const alignLabels: Record<LeafAlign, string> = { left: t.typstCanvasAlignLeft, center: t.typstCanvasAlignCenter, right: t.typstCanvasAlignRight, justify: t.typstCanvasAlignJustify }
   const isFollowing = alignCell !== null || alignFrame !== null
   const auto = t.typstCanvasImageHeightAuto
   const spaceField = (label: string, value: number | undefined, key: 'spaceAbovePt' | 'spaceBelowPt') => (
      <TypstInspectorField label={label} reset={value === undefined ? null : { to: auto, onReset: () => operations.patchLeaf({ [key]: undefined }, key) }}>
         <NumberField
            value={value ?? null}
            min={0}
            unit="pt"
            allowEmpty
            liveCommit
            placeholder={auto}
            ariaLabel={label}
            invalidHint={t.fieldNotANumber}
            onCommit={next => operations.patchLeaf({ [key]: next ?? undefined }, key)}
            className="w-full"
         />
      </TypstInspectorField>
   )

   return (
      <>
         <TypstInspectorField
            label={t.typstCanvasWidth}
            help={leaf.type === 'image' && leaf.from?.image !== undefined ? t.typstFlowImageHint : t.typstCanvasWidthHint}
            reset={leaf.blockWidth === undefined ? null : { to: '100%', onReset: () => operations.patchLeaf({ blockWidth: undefined }, 'blockWidth') }}
         >
            <NumberField
               value={leaf.blockWidth ?? 100}
               min={10}
               max={100}
               unit="%"
               ariaLabel={t.typstCanvasWidth}
               invalidHint={t.fieldNotANumber}
               onCommit={next => { if (next !== null) operations.patchLeaf({ blockWidth: storedWidthPercent(next) }, 'blockWidth') }}
               className="w-full"
            />
         </TypstInspectorField>
         <TypstInspectorField
            label={t.typstCanvasImageAlign}
            help={followsFrame ? t.typstAlignFollowsFrame : followsCell ? t.typstAlignFollowsCell : undefined}
            reset={leaf.align === undefined || isFollowing ? null : { to: alignLabels[defaultAlign], onReset: () => operations.patchLeaf({ align: undefined }, 'align') }}
         >
            <SegmentedIconToggle<LeafAlign>
               options={[
                  { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
                  { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
                  { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
                  ...canJustify ? [{ value: 'justify' as const, label: t.typstCanvasAlignJustify, icon: <AlignJustify size={13} /> }] : [],
               ]}
               iconOnly
               value={align}
               onChange={value => operations.patchLeaf({ align: value }, 'align')}
               ariaLabel={t.typstCanvasImageAlign}
            />
            {alignFrame !== null && !followsFrame && (
               <div>
                  <Button variant="ghost" size="sm" onClick={() => operations.patchLeaf({ align: undefined }, 'align')}>
                     <Frame size={13} />{t.typstAlignFollowFrame}
                  </Button>
               </div>
            )}
            {alignCell !== null && !followsCell && (
               <div>
                  <Button variant="ghost" size="sm" onClick={() => operations.patchLeaf({ align: undefined }, 'align')}>
                     <Grid2x2 size={13} />{t.typstAlignFollowCell}
                  </Button>
               </div>
            )}
         </TypstInspectorField>
         {spaceField(t.typstCanvasSpaceAbove, leaf.spaceAbovePt, 'spaceAbovePt')}
         {spaceField(t.typstCanvasSpaceBelow, leaf.spaceBelowPt, 'spaceBelowPt')}
         {leaf.type === 'image' && (
            <TypstInspectorField
               label={t.typstCanvasImageHeight}
               reset={leaf.imageHeight === undefined ? null : { to: auto, onReset: () => operations.patchLeaf({ imageHeight: undefined }, 'imageHeight') }}
            >
               <NumberField
                  value={leaf.imageHeight ?? null}
                  min={0}
                  integer
                  allowEmpty
                  liveCommit
                  placeholder={auto}
                  ariaLabel={t.typstCanvasImageHeight}
                  invalidHint={t.fieldNotANumber}
                  onCommit={next => operations.patchLeaf({ imageHeight: next !== null && next > 0 ? next : undefined }, 'imageHeight')}
                  className="w-full"
               />
            </TypstInspectorField>
         )}
      </>
   )
}
