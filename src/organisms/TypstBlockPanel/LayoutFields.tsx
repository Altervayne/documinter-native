/*
 * The Layout section of a leaf, the title or a table of contents: its width, its alignment, the space above and
 * below it, an image's height, and keeping it with the next block or on one page. A width, alignment or space it does not set is drawn
 * dashed and names where it comes from; a text block under a justified Body shows Justify as inherited. An image keeps
 * a plain alignment. A text block in a grid cell or a placed frame with no alignment of its own follows the cell's or
 * the frame's Align content (a cell with no side of its own passes the frame's on): the toggle shows the side its
 * lines take and says so, and once it is set a Follow the cell or Follow the frame action unsets it again, the
 * alignment's way back to its default there. Each change is one undo step.
 */

// -- Icon Imports --
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Frame, Grid2x2 } from 'lucide-react'

// -- Type Imports --
import type { BlockNode, ContentsNode, LeafAlign, NodeId, PlacedNode, TitleNode, TypstDocument } from '../../lib/typst/model/types'
import type { ResolvedBlock, ResolvedField } from '../../lib/typst/styles/resolve'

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
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { updateLeaf, updateNode, type NodePatch } from '../../lib/typst/model/operations'
import { resolvedBlock } from '../../lib/typst/styles/resolve'
import { storedWidthPercent } from '../../lib/typst/widthResize'
import { styleName } from '../../lib/typst/styles/styleName'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { PointsControl } from '../TypstStylesPanel/StyleControls'
import { InsideSource, SourceTag, StyleCheckField, StyleField } from '../TypstStylesPanel/StyleField'

// -- Style Imports --
import '../TypstStylesPanel/stylesPanel.css'

// #########
// # TYPES #
// #########

type LayoutKey = 'blockWidth' | 'align' | 'spaceAbovePt' | 'spaceBelowPt' | 'keepWithNext' | 'keepTogether'

/** The layout fields a leaf and the title share. */
type LayoutPatch = Partial<Pick<TitleNode, LayoutKey>>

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

export function LayoutFields({ node }: { node: BlockNode | TitleNode | ContentsNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(node.id)
   if (operations === null) return null
   const leaf = node.kind === 'block' ? node : null
   const type = node.kind === 'block' ? node.type : node.kind
   const patch = (change: LayoutPatch, property: LayoutKey): void => {
      if (node.kind === 'title') operations.patchNode('title', change, property)
      // A table of contents offers no keep and no justify.
      else if (node.kind === 'contents') operations.patchNode('contents', change as NodePatch<'contents'>, property)
      else operations.patchLeaf(change, property)
   }
   const resolved = resolvedBlock(editing.document, type, node)
   const unset = resolvedBlock(editing.document, type, { styleId: leaf?.styleId, caption: leaf?.caption })
   const cellHome = leaf !== null && isSlotEligible(leaf) ? cellOfNode(editing.document, leaf.id) : null
   const frameAround = leaf !== null && isSlotEligible(leaf) ? aligningFrameOf(editing.document, leaf.id) : null
   const alignCell = cellHome !== null && (cellHome.cell.align !== undefined || frameAround === null) ? cellHome : null
   const alignFrame = alignCell === null ? frameAround : null
   const followsFrame = alignFrame !== null && node.align === undefined
   const followsCell = alignCell !== null && node.align === undefined
   const followed = alignCell !== null ? cellAlignOf(alignCell.cell, alignCell.grid).horizontal : alignFrame !== null ? contentAlignOf(alignFrame).horizontal : 'left'
   const isText = leaf === null ? type === 'title' : JUSTIFIABLE_LEAF_TYPES.has(leaf.type)
   const isJustified = followed === 'left' && unset.align.value === 'justify'
   const defaultAlign: LeafAlign = type === 'image' || leaf?.divider !== undefined ? 'center' : isJustified ? 'justify' : followed
   const align = (isText ? node.align : sideOfAlign(node.align)) ?? defaultAlign
   const alignLabels: Record<LeafAlign, string> = { left: t.typstCanvasAlignLeft, center: t.typstCanvasAlignCenter, right: t.typstCanvasAlignRight, justify: t.typstCanvasAlignJustify }
   const isFollowing = alignCell !== null || alignFrame !== null
   const auto = t.typstCanvasImageHeightAuto
   const followedName = isText ? styleName(t, resolved.styleId, editing.document.styles) : t.typstStyleDefault
   const spaceField = (label: string, key: 'spaceAbovePt' | 'spaceBelowPt') => (
      <PointsControl
         label={label}
         field={{
            name:    key,
            shown:   resolved[key],
            follows: unset[key],
            followedName,
            set:     points => patch({ [key]: points }, key),
            reset:   () => patch({ [key]: undefined }, key),
         }}
      />
   )
   // A keep is one step each time it is ticked or reset. A heading always stays with the text it introduces.
   const keepField = (label: string, key: 'keepWithNext' | 'keepTogether') => {
      const write = (isKept: boolean): void => {
         const change = { [key]: isKept ? true as const : undefined }
         editing.commit(typstPropertyUndoKind(node.id, key), document => (node.kind === 'title'
            ? updateNode(document, node.id, 'title', change)
            : updateLeaf(document, node.id, change)), { coalesce: false })
      }
      const follows: ResolvedBlock[typeof key] = unset[key]
      const isAlways = key === 'keepWithNext' && follows.value
      return (
         <StyleCheckField
            label={label}
            field={{ name: key, shown: isAlways ? follows : resolved[key], follows, set: write, reset: () => write(false) }}
            disabled={isAlways}
            isPlain
         />
      )
   }
   const widthShown: ResolvedField<number> = { value: node.blockWidth ?? 100, source: node.blockWidth === undefined ? 'default' : 'set' }
   const alignShown: ResolvedField<LeafAlign> = { value: align, source: node.align !== undefined ? 'set' : isJustified ? 'body' : 'default' }
   const alignToggle = (
      <SegmentedIconToggle<LeafAlign>
         options={[
            { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
            { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
            { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
            ...isText ? [{ value: 'justify' as const, label: t.typstCanvasAlignJustify, icon: <AlignJustify size={13} /> }] : [],
         ]}
         iconOnly
         value={align}
         onChange={value => patch({ align: value }, 'align')}
         ariaLabel={t.typstCanvasImageAlign}
      />
   )
   // An image's alignment, and one a cell or a frame gives, say in words what they follow.
   const alignField = type !== 'image' && !isFollowing ? (
      <StyleField
         label={t.typstCanvasImageAlign}
         field={{
            name:    'align',
            shown:   alignShown,
            follows: { value: defaultAlign, source: isJustified ? 'body' : 'default' },
            set:     value => patch({ align: value }, 'align'),
            reset:   () => patch({ align: undefined }, 'align'),
         }}
         valueText={value => alignLabels[value]}
      >
         {alignToggle}
      </StyleField>
   ) : (
      <TypstInspectorField
         label={t.typstCanvasImageAlign}
         help={followsFrame ? t.typstAlignFollowsFrame : followsCell ? t.typstAlignFollowsCell : undefined}
         reset={node.align === undefined || isFollowing ? null : { to: alignLabels[defaultAlign], onReset: () => patch({ align: undefined }, 'align') }}
         trailing={node.align === undefined && isJustified ? <SourceTag source="body" /> : undefined}
      >
         {alignToggle}
         {alignFrame !== null && !followsFrame && (
            <div>
               <Button variant="ghost" size="sm" onClick={() => patch({ align: undefined }, 'align')}>
                  <Frame size={13} />{t.typstAlignFollowFrame}
               </Button>
            </div>
         )}
         {alignCell !== null && !followsCell && (
            <div>
               <Button variant="ghost" size="sm" onClick={() => patch({ align: undefined }, 'align')}>
                  <Grid2x2 size={13} />{t.typstAlignFollowCell}
               </Button>
            </div>
         )}
      </TypstInspectorField>
   )

   return (
      <>
         <StyleField
            label={t.typstCanvasWidth}
            field={{
               name:    'blockWidth',
               shown:   widthShown,
               follows: { value: 100, source: 'default' },
               set:     percent => patch({ blockWidth: storedWidthPercent(percent) }, 'blockWidth'),
               reset:   () => patch({ blockWidth: undefined }, 'blockWidth'),
            }}
            valueText={percent => `${percent}%`}
            namesSource
         >
            <span className="flex min-w-0 items-center gap-[5px]">
               <span className="style-number">
                  <InsideSource field={widthShown} />
                  <NumberField
                     unstyled
                     value={widthShown.value}
                     min={10}
                     max={100}
                     ariaLabel={t.typstCanvasWidth}
                     invalidHint={t.fieldNotANumber}
                     onCommit={next => { if (next !== null) patch({ blockWidth: storedWidthPercent(next) }, 'blockWidth') }}
                  />
               </span>
               <span className="shrink-0 text-[11.5px] leading-4 text-muted">%</span>
            </span>
            <span className="text-[11px] leading-snug text-muted">{leaf?.type === 'image' && leaf.from?.image !== undefined ? t.typstFlowImageHint : t.typstCanvasWidthHint}</span>
         </StyleField>
         {node.align === undefined && isJustified && (type === 'image' || isFollowing) ? <div className="style-field" data-follows="">{alignField}</div> : alignField}
         {spaceField(t.typstCanvasSpaceAbove, 'spaceAbovePt')}
         {spaceField(t.typstCanvasSpaceBelow, 'spaceBelowPt')}
         {leaf?.type === 'image' && (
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
         {type !== 'hr' && type !== 'contents' && (
            <div className="flex flex-col gap-1.5 pl-[9px]">
               {keepField(t.typstKeepWithNext, 'keepWithNext')}
               {keepField(t.typstKeepTogether, 'keepTogether')}
            </div>
         )}
      </>
   )
}
