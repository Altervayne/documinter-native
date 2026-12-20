// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Library Imports --
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, TriangleAlert } from 'lucide-react'

// -- Context / Hook Imports --
import { useDocumentMutations } from '../../contexts/DocumentMutationsContext'
import { useDocumentHandles } from '../../contexts/DocumentHandlesContext'
import { usePopAWindow } from 'react-pop-a-window'
import { usePageBreaks } from '../../contexts/PageBreaksContext'
import { useLang } from '../../contexts/LangContext'
import { useSelectedBlock } from '../../contexts/BlockSelectionContext'
import { useCatalogDropLine } from '../../contexts/DocumintCanvasBridge'
import { useAnchorEditor } from './useAnchorEditor'
import { useBlockContextMenu } from './useBlockContextMenu'

// -- Component Imports --
import { ParagraphBlock }   from './blocks/ParagraphBlock'
import { CalloutBlock }     from './blocks/CalloutBlock'
import { QuoteBlock }       from './blocks/QuoteBlock'
import { CodeBlock }        from './blocks/CodeBlock'
import { MathBlock }        from './blocks/MathBlock'
import { GraphBlock }       from './blocks/GraphBlock'
import { DiagramBlock }     from './blocks/DiagramBlock'
import { ListBlock, type ListItemOperations } from './blocks/ListBlock'
import { ChecklistBlock }   from './blocks/ChecklistBlock'
import { TableBlock }       from './blocks/TableBlock'
import { ImageBlock }       from './blocks/ImageBlock'
import { ContainerBlock }   from './blocks/ContainerBlock'
import { HrBlock }          from './blocks/HrBlock'
import { AnchorEditor }     from './blocks/AnchorEditor'
import { BlockContextMenu } from '../../molecules/BlockContextMenu'
import { BlockTypePicker }  from '../../molecules/BlockTypePicker'
import { BlockInsertLine }  from '../../atoms/BlockInsertLine'

// -- Type Imports --
import type { Block, BlockType, ContainerMutations, InlineContent, ListItem } from '../../types'
import type { BlockLoc } from '../../lib/document'



interface WysiwygBlockProps {
   secId:  string
   block:  Block
   containerMutations?: ContainerMutations
   /** This block's location (section body or container column), attached to the sortable as drag
    *  data so the shared DnD handler knows the source array on drop. Absent for readOnly. */
   blockLoc?: BlockLoc
   /** Inner block inside a container: routes mutations through the passed props. */
   inner?:    boolean
   /** When inner=true, also enables drag-to-reorder. */
   draggable?: boolean
   gripSide?: 'left' | 'right'
   readOnly?: boolean
   /** Id of the block currently being dragged, for the insertion indicator. */
   activeBlockId?: string | null
   /** For a page-split list/checklist fragment: where its root items start in the model block's full
    *  list (see pageLayout.ts sliceListBlock). 0 for an unsplit list. Converts fragment-relative
    *  dnd-kit root reorder indices to absolute model indices. */
   itemOffset?: number
   /** For a page-split list/checklist fragment: whether it holds the model's last root item (true for
    *  an unsplit list). Gates the add-item button so a split list shows it once, where it ends. */
   isListTail?: boolean
   /** For a block split across a page break: this fragment continues one on the previous page, so the line a
    *  catalog card lights before the block sits on the first fragment, not here. */
   isContinuedFragment?: boolean
   // Handlers passed from the parent (used by both inner and outer blocks).
   onInsertBefore?: (type: BlockType) => void
   onInsertAfter?:  (type: BlockType) => void
   onMoveUp?:       () => void
   onMoveDown?:     () => void
   // Inner block handlers (only when inner=true)
   onUpdate?:        (secId: string, blkId: string, patch: Partial<Block>) => void
   onRemove?:        () => void
   onDuplicate?:     () => void
   /** Inner-block-only: insert an already-built sibling right after this one (the graph<->table
    *  extract actions). Outer blocks route straight through ctx.insertBlockAfter. */
   onInsertBlockAfter?: (newBlock: Block) => void
   onAddListItem?: () => void
   onAddTableRow?:      () => void
   onRemoveLastRow?:    () => void
   onAddTableCol?:      () => void
   onInsertTableRowAt?: (rowIndex: number) => void
   onDeleteTableRowAt?: (rowIndex: number) => void
   onInsertTableColAt?: (colIndex: number) => void
   onDeleteTableColAt?: (colIndex: number) => void
   // Inner list-item operations (only when inner=true), routed through containerMutations
   onMoveListItemUp?:        (itemId: string) => void
   onMoveListItemDown?:      (itemId: string) => void
   onIndentListItem?:        (itemId: string) => void
   onUnindentListItem?:      (itemId: string) => void
   onRemoveListItem?:        (itemId: string) => void
   onInsertListItemAfter?:   (afterItemId: string, newItem: ListItem) => void
   onUpdateListItemRichText?:(itemId: string, richText: InlineContent) => void
   onReorderListItems?:      (parentItemId: string | null, oldIndex: number, newIndex: number) => void
   onToggleChecklistItem?:   (itemId: string) => void
}



export function WysiwygBlock({
   secId, block, containerMutations, activeBlockId, blockLoc,
   inner, draggable, gripSide = 'left', readOnly,
   itemOffset = 0, isListTail = true, isContinuedFragment = false,
   onInsertBefore, onInsertAfter,
   onMoveUp, onMoveDown,
   onUpdate, onRemove, onDuplicate, onInsertBlockAfter,
   onAddListItem,
   onAddTableRow, onRemoveLastRow, onAddTableCol,
   onInsertTableRowAt, onDeleteTableRowAt, onInsertTableColAt, onDeleteTableColAt,
   onMoveListItemUp, onMoveListItemDown, onIndentListItem, onUnindentListItem, onRemoveListItem,
   onInsertListItemAfter, onUpdateListItemRichText, onReorderListItems, onToggleChecklistItem,
}: WysiwygBlockProps) {
   const ctx          = useDocumentMutations()
   const { t }        = useLang()
   const allHandles   = useDocumentHandles()
   const editorWindow = usePopAWindow()
   const pageBreaks   = usePageBreaks()
   const isAnchorDupe = !readOnly && !!block.handle && allHandles.filter(handle => handle === block.handle).length > 1
   const isWindowOpen = !readOnly && editorWindow.isOpen(block.id)
   const selection    = useSelectedBlock()
   const isSelected   = selection.selectedBlockId === block.id

   // Unmount safety: a deleted / undone-away block clears its own open id so the coordinator never
   // holds a dangling reference. Unmount-only on purpose; depending on `editorWindow` would re-run
   // on every open-id change and wrongly clear the just-opened block, so it is excluded.
   // eslint-disable-next-line react-hooks/exhaustive-deps
   useEffect(() => () => editorWindow.closeIfOpen(block.id), [block.id])

   const [hovered,       setHovered]       = useState(false)
   const [pendingInsert, setPendingInsert] = useState<'before' | 'after' | null>(null)
   const blockDivRef = useRef<HTMLDivElement>(null)

   // ====
   //  DnD
   // ====
   // isDraggable: outer blocks always participate; inner blocks only when draggable=true
   const isDraggable = !!draggable || !inner
   const sortable    = useSortable({ id: block.id, disabled: !isDraggable || !!readOnly, data: { type: 'block', loc: blockLoc, blockId: block.id, blockType: block.type } })
   const dndStyle    = !isDraggable || readOnly
      ? {}
      : {
         transform:  CSS.Transform.toString(sortable.transform),
         transition: sortable.isDragging ? undefined : sortable.transition,
         opacity:    sortable.isDragging ? 0 : 1,
      }
   // The line also shows where a catalog card held over the canvas lands: before this block.
   const isCatalogDropLine = useCatalogDropLine(block.id) && !isContinuedFragment
   const showInsertLine = !readOnly && ((isDraggable && sortable.isOver && activeBlockId !== block.id) || isCatalogDropLine)

   // ==================
   //  Mutation handlers
   // ==================
   function patch(partialBlock: Partial<Block>) {
      if (inner && onUpdate) onUpdate(secId, block.id, partialBlock)
      else ctx.updateBlock(secId, block.id, partialBlock)
   }

   const handleRemove    = inner ? onRemove!    : () => ctx.removeBlock(secId, block.id)
   const handleDuplicate = inner ? onDuplicate! : () => ctx.duplicateBlock(secId, block.id)
   const handleInsertBlockAfter = inner ? onInsertBlockAfter! : (newBlock: Block) => ctx.insertBlockAfter(secId, block.id, newBlock)
   const handleListAdd          = inner ? onAddListItem!       : () => ctx.addListItem(secId, block.id)
   const handleRowAdd           = inner ? onAddTableRow!       : () => ctx.addTableRow(secId, block.id)
   const handleRowDel           = inner ? onRemoveLastRow!     : () => ctx.removeLastRow(secId, block.id)
   const handleColAdd           = inner ? onAddTableCol!       : () => ctx.addTableCol(secId, block.id)
   const handleInsertTableRowAt = inner ? onInsertTableRowAt!  : (rowIndex: number) => ctx.insertTableRowAt(secId, block.id, rowIndex)
   const handleDeleteTableRowAt = inner ? onDeleteTableRowAt!  : (rowIndex: number) => ctx.deleteTableRowAt(secId, block.id, rowIndex)
   const handleInsertTableColAt = inner ? onInsertTableColAt!  : (colIndex: number) => ctx.insertTableColAt(secId, block.id, colIndex)
   const handleDeleteTableColAt = inner ? onDeleteTableColAt!  : (colIndex: number) => ctx.deleteTableColAt(secId, block.id, colIndex)

   // List-item operations, routed exactly like the table handlers above.
   const handleMoveListItemUp         = inner ? onMoveListItemUp!         : (itemId: string) => ctx.moveListItemUp(secId, block.id, itemId)
   const handleMoveListItemDown       = inner ? onMoveListItemDown!       : (itemId: string) => ctx.moveListItemDown(secId, block.id, itemId)
   const handleIndentListItem         = inner ? onIndentListItem!         : (itemId: string) => ctx.indentListItem(secId, block.id, itemId)
   const handleUnindentListItem       = inner ? onUnindentListItem!       : (itemId: string) => ctx.unindentListItem(secId, block.id, itemId)
   const handleRemoveListItem         = inner ? onRemoveListItem!         : (itemId: string) => ctx.removeListItem(secId, block.id, itemId)
   const handleInsertListItemAfter    = inner ? onInsertListItemAfter!    : (afterItemId: string, newItem: ListItem) => ctx.insertListItemAfter(secId, block.id, afterItemId, newItem)
   const handleUpdateListItemRichText = inner ? onUpdateListItemRichText! : (itemId: string, richText: InlineContent) => ctx.updateListItemRichText(secId, block.id, itemId, richText)
   const handleReorderListItems       = inner ? onReorderListItems!       : (parentItemId: string | null, oldIndex: number, newIndex: number) => {
      // A split list/checklist fragment (see pageLayout.ts) renders only a slice of the model's root
      // items, so dnd-kit's root-level indices are relative to that slice. Offset them to absolute
      // model indices. Nested children are never sliced, so a non-root reorder needs no offset.
      const rootOffset = parentItemId === null ? itemOffset : 0
      ctx.reorderListItemsUnderParent(secId, block.id, parentItemId, oldIndex + rootOffset, newIndex + rootOffset)
   }
   const handleToggleChecklistItem    = inner ? onToggleChecklistItem!    : (itemId: string) => ctx.toggleChecklistItem(secId, block.id, itemId)

   const listItemOps: ListItemOperations = {
      indent:         handleIndentListItem,
      unindent:       handleUnindentListItem,
      insertAfter:    handleInsertListItemAfter,
      remove:         handleRemoveListItem,
      updateRichText: handleUpdateListItemRichText,
      reorder:        handleReorderListItems,
      toggle:         handleToggleChecklistItem,
   }

   // =======================
   //  Anchor + context menu
   // =======================
   const anchor = useAnchorEditor({ block, blockDivRef, patch })
   // Page-break action, framed break-before ("make THIS block start the page"): only for an OUTER,
   // editable block in paged mode. A break already pushing it to a fresh page gives "remove"; a block
   // that can start one (has a predecessor to anchor after) gives "insert"; the first block gets none.
   const pageBreakOption: { mode: 'insert' | 'remove'; onSelect: () => void } | undefined =
      (!inner && !readOnly && pageBreaks.paged)
         ? (pageBreaks.startsFreshPage(block.id)
            ? { mode: 'remove', onSelect: () => pageBreaks.mergeWithPrevious(block.id) }
            : (pageBreaks.canStartOnNewPage(block.id)
               ? { mode: 'insert', onSelect: () => pageBreaks.startOnNewPage(block.id) }
               : undefined))
         : undefined
   // Keep-together toggle: only for an OUTER, editable block of a splittable type (the only types the
   // paginator splits). `keepTogether` is only ever true or absent, so the toggle clears it to
   // undefined rather than writing false.
   const isSplittableType = block.type === 'p' || block.type === 'list' || block.type === 'checklist'
   const keepTogetherOption: { active: boolean; onSelect: () => void } | undefined =
      (!inner && !readOnly && pageBreaks.paged && isSplittableType)
         ? {
            active:   block.keepTogether === true,
            onSelect: () => patch({ keepTogether: block.keepTogether ? undefined : true }),
         }
         : undefined
   // Keep-with-next toggle: for an OUTER, editable block of ANY type with a following top-level block
   // (atomic blocks can pin to their follower too, so not gated to splittable types); `canBreakAfter`
   // gates out a block with no successor. `keepWithNext` is only ever true or absent, cleared not false.
   const keepWithNextOption: { active: boolean; onSelect: () => void } | undefined =
      (!inner && !readOnly && pageBreaks.paged && pageBreaks.canBreakAfter(block.id))
         ? {
            active:   block.keepWithNext === true,
            onSelect: () => patch({ keepWithNext: block.keepWithNext ? undefined : true }),
         }
         : undefined
   const { contextMenuProps, openContextMenu } = useBlockContextMenu({
      block,
      blockDivRef,
      isAnchorDupe,
      onMoveUp,
      onMoveDown,
      onDuplicate: handleDuplicate,
      onDelete:    handleRemove,
      onAnchorEdit: anchor.openAnchorEditor,
      onCut:       () => ctx.cutBlock(block.id),
      onCopy:      () => ctx.copyBlock(block.id),
      onPasteAfter: () => ctx.pasteBlockAfter(block.id),
      onRequestInsertBefore: () => setPendingInsert('before'),
      onRequestInsertAfter:  () => setPendingInsert('after'),
      onMoveListItemUp:   handleMoveListItemUp,
      onMoveListItemDown: handleMoveListItemDown,
      onIndentListItem:   handleIndentListItem,
      onUnindentListItem: handleUnindentListItem,
      onRemoveListItem:   handleRemoveListItem,
      onInsertTableRowAt: handleInsertTableRowAt,
      onDeleteTableRowAt: handleDeleteTableRowAt,
      onInsertTableColAt: handleInsertTableColAt,
      onDeleteTableColAt: handleDeleteTableColAt,
      pageBreak: pageBreakOption,
      keepTogether: keepTogetherOption,
      keepWithNext: keepWithNextOption,
   })

   // ========================
   //  Block picker anchorRect
   // ========================
   function getBlockRect(): DOMRect {
      return blockDivRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 0, 0)
   }

   // ==============================
   //  Ref merge (DnD + blockDivRef)
   // ==============================
   function setWrapRef(node: HTMLDivElement | null) {
      blockDivRef.current = node
      if (isDraggable && !readOnly) sortable.setNodeRef(node)
   }

   const wrapAttr = !isDraggable || readOnly ? {} : sortable.attributes

   // =================
   //  Content renderer
   // =================
   function renderBlockContent() {
      if (block.type === 'p' || block.type === 'h3' || block.type === 'h4')
         return <ParagraphBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'callout')
         return <CalloutBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'quote')
         return <QuoteBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'code')
         return <CodeBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'math')
         return <MathBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'graph')
         return <GraphBlock block={block} patch={patch} onInsertBlockAfter={handleInsertBlockAfter} readOnly={readOnly} />
      if (block.type === 'diagram')
         return <DiagramBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'list')
         return <ListBlock block={block} itemOps={listItemOps} onAddItem={handleListAdd} patch={patch} readOnly={readOnly} gripSide={gripSide} isListTail={isListTail} itemOffset={itemOffset} />
      if (block.type === 'checklist')
         return <ChecklistBlock block={block} itemOps={listItemOps} onAddItem={handleListAdd} readOnly={readOnly} gripSide={gripSide} isListTail={isListTail} />
      if (block.type === 'table')
         return <TableBlock block={block} patch={patch} onAddRow={handleRowAdd} onAddCol={handleColAdd} onRemoveRow={handleRowDel} onInsertBlockAfter={handleInsertBlockAfter} readOnly={readOnly} />
      if (block.type === 'image')
         return <ImageBlock block={block} patch={patch} readOnly={readOnly} />
      if (block.type === 'container' && (containerMutations || readOnly))
         return <ContainerBlock block={block} patch={patch} containerMutations={containerMutations!} secId={secId} activeBlockId={activeBlockId} readOnly={readOnly} />
      if (block.type === 'hr')
         return <HrBlock block={block} patch={patch} readOnly={readOnly} />
      return null
   }

   return (
      <div
         ref={setWrapRef} style={dndStyle} {...wrapAttr}
         data-block-id={block.id}
         className={[
            'relative rounded-md transition-colors my-4',
            !readOnly && hovered ? 'doc-block-hover' : '',
            isAnchorDupe ? 'ring-2 ring-amber-400/60' : '',
            isWindowOpen ? 'doc-block-editing' : '',
            isSelected ? 'doc-block-selected' : '',
         ].join(' ')}
         onMouseEnter={readOnly ? undefined : () => setHovered(true)}
         onMouseLeave={readOnly ? undefined : () => setHovered(false)}
         onContextMenu={readOnly ? undefined : openContextMenu}
      >
         {showInsertLine && <BlockInsertLine />}

         {isDraggable && !readOnly && (
            <div
               {...sortable.listeners}
               data-block-grip
               // A press that moves less than the drag threshold is a click, and selects the block.
               onClick={() => selection.selectFromGrip(block.id)}
               className={[
                  'doc-block-grip',
                  gripSide === 'right'
                     ? 'absolute -right-12 inset-y-0 flex items-center justify-center w-6'
                     : 'absolute -left-12 inset-y-0 flex items-center justify-center w-6',
                  'cursor-grab active:cursor-grabbing transition-opacity',
                  'text-faint hover:text-muted',
                  hovered || isSelected ? 'opacity-100' : 'opacity-0',
               ].join(' ')}
               title={t.gripTitle}
               aria-label={t.gripTitle}
            >
               <GripVertical size={30} />
            </div>
         )}

         {!readOnly && anchor.anchorEditing && anchor.anchorPos && (
            <AnchorEditor
               draft={anchor.anchorDraft}
               currentHandle={block.handle}
               hasHandle={!!block.handle}
               onChange={anchor.setAnchorDraft}
               onConfirm={anchor.confirmAnchor}
               onClose={anchor.closeAnchorEditor}
               onRemove={anchor.removeAnchor}
               pos={anchor.anchorPos}
            />
         )}

         {contextMenuProps && <BlockContextMenu {...contextMenuProps} />}

         {pendingInsert && (
            <BlockTypePicker
               anchorRect={getBlockRect()}
               preferAbove={pendingInsert === 'before'}
               insideContainer={!!inner}
               onSelect={(type: BlockType) => {
                  if (pendingInsert === 'before') onInsertBefore?.(type)
                  else onInsertAfter?.(type)
                  setPendingInsert(null)
               }}
               onClose={() => setPendingInsert(null)}
            />
         )}

         <div className="min-w-0">
            {renderBlockContent()}
         </div>

         {isAnchorDupe && (
            <div className="flex items-center gap-1 mt-1 px-1 text-amber-500 text-xs font-medium">
               <TriangleAlert size={11} />
               <span>{t.duplicateAnchor}, #{block.handle}</span>
            </div>
         )}
      </div>
   )
}
