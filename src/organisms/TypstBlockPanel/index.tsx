/*
 * The Block dock panel of a Typst document: the selected node's editable properties, in sections named by concern
 * and always in one order (blockPanelSections.ts says which a node shows). The header names the node's kind and the
 * node, renamed there for a placed item and a slot, with Edit in window, Show in Structure and More. A section
 * collapses and stays collapsed for every node until expanded; an optional one is a line with a plus until used. The
 * notes close the panel. Outside template mode, page template content shows only what filling it allows; with
 * nothing selected in template mode the panel shows the template's own settings, and a guide selected outside it
 * shows its template's Guides section alone.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { MousePointerClick } from 'lucide-react'

// -- Type Imports --
import type { BlockPanelSection, BlockPanelSectionId } from '../../lib/typst/blockPanelSections'
import type { BlockNode, FlowNode, NodeId, PlacedNode } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'

// -- Lib / Context / Hook Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useBlockPanelFolds } from '../../hooks/useBlockPanelFolds'
import { useTypstNodeCommands } from '../../hooks/useTypstNodeCommands'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'
import { BLOCK_PANEL_SECTIONS, blockPanelSections, OPTIONAL_SECTIONS, panelLeafOf, textSubjectOf, windowTargetOf } from '../../lib/typst/blockPanelSections'
import { blockKindLabel } from '../../lib/typst/blockKinds'
import { updateLeaf } from '../../lib/typst/model/operations'
import { setPlacedFrame } from '../../lib/typst/model/placedOperations'
import { anchoredRunOf } from '../../lib/typst/model/placedAnchors'
import { typstColumnWidthsUndoKind, typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { boundValueOf } from '../../lib/typst/press/boundValue'
import { canvasModeOf } from '../../lib/typst/templateMode'

// -- Component Imports --
import { TypstPanelSection, type PanelSectionOptional } from '../../molecules/TypstPanelSection'
import { HiddenInSampleLine } from '../TypstRules/HiddenInSampleLine'
import { TypstColumnAlignField } from '../TypstColumnAlignField'
import { TypstColumnWidthsField } from '../TypstColumnWidthsField'
import { TypstGridInspector } from '../TypstGridInspector'
import { TypstShapeSection } from '../TypstShapeSection'
import { TypstSlotFields } from '../TypstSlotFields'
import { TypstTableHeaderField } from '../TypstTableHeaderField'
import { TypstTableLinesField } from '../TypstTableLinesField'
import { TypstTemplateSettings } from '../TypstTemplateSettings'
import { ContentFields } from './ContentFields'
import { DataFields } from './DataFields'
import { FilledContentFields } from './FilledContentFields'
import { FrameFields } from './FrameFields'
import { FrameStyleFields } from './FrameStyleFields'
import { LayoutFields } from './LayoutFields'
import { LinkField } from './LinkField'
import { PageTemplateFields } from './PageTemplateFields'
import { PanelHeader } from './PanelHeader'
import { CopyStatusLine, PanelNotes } from './PanelNotes'
import { PlacedItemsFields } from './PlacedItemsFields'
import { PlacementFields } from './PlacementFields'
import { RepeatColumnsFields } from './RepeatColumnsFields'
import { RepeatLayoutFields } from './RepeatLayoutFields'
import { TextFields } from './TextFields'
import { DividerFields } from './DividerFields'

// ###########
// # HELPERS #
// ###########

function sectionTitle(id: BlockPanelSectionId, node: FlowNode, t: T): string {
   switch (id) {
      case 'content':     return node.kind === 'contents' ? t.typstCatalogContents : t.typstSectionContent
      case 'slot':        return t.typstSlotSection
      case 'columns':     return t.typstSectionColumns
      case 'rowsLines':   return t.typstSectionRowsLines
      case 'text':        return t.typstSectionText
      case 'divider':     return t.typstCatalogDivider
      case 'layout':      return t.typstSectionLayout
      case 'shape':       return node.kind === 'placed' && (node.shape?.kind === 'line' || node.shape?.kind === 'path') ? blockKindLabel(node.shape.kind, t) : t.typstSectionShape
      case 'placement':   return t.typstSectionPlacement
      case 'frame':       return t.typstPlacedFrame
      case 'frameStyle':  return t.typstSectionFrameStyle
      case 'template':    return t.typstModeTemplate
      case 'data':        return t.typstSectionData
      case 'placedItems': return t.typstPlacedItems
      case 'link':        return t.typstSectionLink
   }
}

/** The placed item that places and frames itself: one in the flow or a page item. */
function framedItemOf(node: FlowNode, region: string, parentKind: string): PlacedNode | null {
   return node.kind === 'placed' && (region === 'flow' || parentKind === 'masterRegion') ? node : null
}

// #############
// # COMPONENT #
// #############

export function TypstBlockPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(editing.selectedId)
   const commands = useTypstNodeCommands()
   const chips = useFieldChips()
   const folds = useBlockPanelFolds()
   // Optional sections opened with their plus while they hold nothing yet, per node, for the session.
   const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set())

   // A Content field asked to take the focus opens its section first.
   const focusedLeafId = operations === null ? null : panelLeafOf(operations.location.node)?.id ?? null
   const { contentFocus } = editing
   const openContent = useEffectEvent(() => { if (folds.isCollapsed('content')) folds.expand('content') })
   useEffect(() => {
      if (contentFocus !== null && contentFocus === focusedLeafId) openContent()
   }, [contentFocus, focusedLeafId])

   // A menu asked for the picker of a property in Content (an image, a callout's color): that section opens first.
   const { bindRequest } = editing
   useEffect(() => {
      if (bindRequest !== null && bindRequest !== undefined) openContent()
   }, [bindRequest])

   const guide = editing.selectedGuide
   if (operations === null && guide !== null && guide.masterId !== editing.templateMode) {
      return <TypstTemplateSettings masterId={guide.masterId} folds={folds} guidesOnly />
   }
   if (operations === null && editing.templateMode !== null) return <TypstTemplateSettings masterId={editing.templateMode} folds={folds} />
   if (operations === null) {
      return (
         <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
            <MousePointerClick size={20} className="text-faint" />
            <span className="text-xs text-muted">{t.typstCanvasInspectorEmpty}</span>
         </div>
      )
   }

   const { location } = operations
   const { node } = location
   const mode = canvasModeOf(editing.templateMode)
   const isFilled = location.region !== 'flow' && mode === 'content'
   const hasFields = chips?.hasFields === true
   const leaf = panelLeafOf(node)
   const item = framedItemOf(node, location.region, location.parent.kind)
   const sections = blockPanelSections(editing.document, node.id, { isFilled, hasFields, mode })
   const openEditorBeside = (nodeId: NodeId, anchor: HTMLElement): void => editing.openEditor({ nodeId, anchorRect: anchor.getBoundingClientRect() })
   const addedKey = (id: BlockPanelSectionId): string => `${node.id}:${id}`

   const markAdded = (id: BlockPanelSectionId, isAdded: boolean): void => {
      setAdded(current => {
         const next = new Set(current)
         if (isAdded) next.add(addedKey(id))
         else next.delete(addedKey(id))
         return next
      })
      if (isAdded) folds.expand(id)
   }
   const optionalOf = (section: BlockPanelSection): PanelSectionOptional | undefined => {
      if (!OPTIONAL_SECTIONS.has(section.id)) return undefined
      // A node's anchored items are its section: it goes when they go, never by a minus.
      if (section.id === 'placedItems' && section.used) return undefined
      const used = section.used || added.has(addedKey(section.id))
      switch (section.id) {
         case 'slot':
            return leaf === null ? undefined : { used, onAdd: () => addSlot(leaf), onRemove: () => removeSlot(leaf) }
         case 'frameStyle':
            return { used, onAdd: () => markAdded('frameStyle', true), onRemove: () => clearFrameStyle() }
         case 'link':
            return { used, onAdd: () => markAdded('link', true), onRemove: () => clearLink() }
         default:
            return { used, onAdd: () => markAdded(section.id, true) }
      }
   }

   function addSlot(block: BlockNode): void {
      commands.setSlot(block.id, true)
      folds.expand('slot')
   }
   function removeSlot(block: BlockNode): void {
      commands.setSlot(block.id, false)
   }
   function clearFrameStyle(): void {
      markAdded('frameStyle', false)
      if (item === null) return
      const itemId = item.id
      editing.commit(typstPropertyUndoKind(itemId, 'frame-style'), document => setPlacedFrame(document, itemId, { stroke: null, radius: null, fill: null, inset: null }), { coalesce: false })
   }
   function clearLink(): void {
      markAdded('link', false)
      if (leaf === null) return
      const leafId = leaf.id
      editing.commit(typstPropertyUndoKind(leafId, 'handle'), document => updateLeaf(document, leafId, { handle: undefined }), { coalesce: false })
   }

   const body = (id: BlockPanelSectionId): ReactNode => {
      switch (id) {
         case 'content':
            return isFilled
               ? <FilledContentFields nodeId={node.id} onOpenEditor={openEditorBeside} />
               : <ContentFields node={node} leaf={leaf} onOpenEditor={openEditorBeside} />
         case 'slot':
            return leaf === null ? null : <TypstSlotFields leaf={leaf} />
         case 'columns':
            if (node.kind === 'grid') return <TypstGridInspector grid={node} operations={operations} />
            if (node.kind === 'repeat') return <RepeatColumnsFields repeat={node} />
            return leaf === null ? null : <TableColumnsFields table={leaf} />
         case 'rowsLines':
            return leaf === null ? null : <><TypstTableHeaderField table={leaf} /><TypstTableLinesField table={leaf} /></>
         case 'text': {
            const subject = textSubjectOf(node)
            return subject === null ? null : <TextFields node={subject} />
         }
         case 'divider':
            return leaf === null ? null : <DividerFields node={leaf} />
         case 'layout': {
            if (node.kind === 'repeat') return <RepeatLayoutFields repeat={node} />
            const subject = node.kind === 'title' || node.kind === 'contents' ? node : leaf
            return subject === null ? null : <LayoutFields node={subject} />
         }
         case 'shape':
            return item === null ? null : <TypstShapeSection node={item} />
         case 'placement':
            return item === null ? null : <PlacementFields node={item} />
         case 'frame':
            return <FrameFields node={node} item={item} leaf={leaf} />
         case 'frameStyle':
            return item === null ? null : <FrameStyleFields node={item} />
         case 'template':
            return <PageTemplateFields nodeId={node.id} />
         case 'data':
            return <DataFields node={node} leaf={leaf} />
         case 'placedItems':
            return <PlacedItemsFields node={node} />
         case 'link':
            return leaf === null ? null : <LinkField leaf={leaf} autoFocus={added.has(addedKey('link')) && leaf.handle === undefined} />
      }
   }

   const anchoredCount = anchoredRunOf(editing.document, node.id).length
   // A text color the data gives as something else warns in the Text section.
   const textSubject = textSubjectOf(node)
   const isTextColorUnusable = textSubject?.from?.color !== undefined
      && boundValueOf(editing.document, { nodeId: textSubject.id, property: 'color' }, textSubject.from.color, editing.selectedCopy ?? null, t).isUnusable
   // A Repeat or a repeated row with a copy taller than a page warns in its Data section, marked on the header while
   // it is collapsed.
   const isTooTall = (node.kind === 'repeat' || node.kind === 'grid') && (editing.canvasFacts?.tooTallCopies ?? []).some(fact => fact.holderId === node.id)
   return (
      <div className="flex min-h-0 flex-1 flex-col">
         <PanelHeader
            node={node}
            isFilled={isFilled}
            hasRules={hasFields}
            windowTarget={windowTargetOf(node)}
            onCollapseAll={() => folds.setAll(BLOCK_PANEL_SECTIONS, true)}
            onExpandAll={() => folds.setAll(BLOCK_PANEL_SECTIONS, false)}
         />
         {hasFields && <CopyStatusLine nodeId={node.id} />}
         {hasFields && <HiddenInSampleLine nodeId={node.id} />}
         <div className="min-h-0 flex-1 overflow-y-auto">
            {sections.map(section => (
               <TypstPanelSection
                  key={`${node.id}:${section.id}`}
                  id={section.id}
                  title={sectionTitle(section.id, node, t)}
                  collapsed={folds.isCollapsed(section.id)}
                  onToggle={() => folds.toggle(section.id)}
                  changed={section.changed}
                  warning={(section.id === 'placement' && editing.overlappingItem === node.id) || (section.id === 'data' && isTooTall) || (section.id === 'text' && isTextColorUnusable)}
                  warnsOpen={section.id === 'text'}
                  count={section.id === 'placedItems' && anchoredCount > 0 ? anchoredCount : undefined}
                  optional={optionalOf(section)}
               >
                  {body(section.id)}
               </TypstPanelSection>
            ))}
            <PanelNotes node={node} isFilled={isFilled} />
         </div>
      </div>
   )
}

// ##########
// # FIELDS #
// ##########

/** A table's Columns section: the alignment of the column holding the caret, and every column's width (equal
 *  shares by default). */
function TableColumnsFields({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const tableId = table.id
   const resetWidths = (): void => {
      editing.commit(typstColumnWidthsUndoKind(tableId), document => updateLeaf(document, tableId, { columnWidths: undefined }), { coalesce: false })
   }
   return (
      <>
         <TypstColumnAlignField table={table} />
         <TypstColumnWidthsField
            nodeId={tableId}
            hint={t.typstColumnWidthsHint}
            reset={table.columnWidths === undefined ? null : { to: t.typstColumnShare, onReset: resetWidths }}
         />
      </>
   )
}
