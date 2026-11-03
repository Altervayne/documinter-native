/*
 * The context menu of a Typst node, one list for every surface that opens it: the Block panel's More menu and
 * header, a Structure row, and the canvas; and the slice of it a table body row's gutter opens in the table window. The order is fixed: a title naming the node, the frequent verbs with no
 * header (Cut, Copy and Paste first, then Edit, Duplicate, Move and Insert), the kind's groups under headers (Rows and columns, Grid cell, Layout, Template, Lock, Page template),
 * Data, then Select and Show in Structure, and Delete last on its own. On the canvas, what the pointer is on inside
 * the node (a table's row and cell, a printed field) names the title, takes its row and column edits under Rows and
 * columns, and comes first in Data, inline; what holds it (the row, the cell, the node) follows as one submenu each.
 * What never applies to the node is left out; what applies but not here or not now stays, disabled, its reason as
 * the row's hint and its tooltip. The rules behind every entry are the model's own (editPermissions.ts,
 * repeatPlacement.ts, blockPanelSections.ts, a dry run of the operation itself), never restated here. The repeating
 * group's entries (Repeat for each item of, a Repeat's own Data, For each, Copies per line, the copy note under the
 * title) come from repeatMenuEntries.tsx.
 *
 * Pure: no hooks and no reads of the selection. Every entry acts through `commands` on the ids captured in the
 * input, so a menu acts on the node it was opened for whatever is selected by the time it is chosen. The list is
 * rebuilt on every render from the current document.
 */

// -- React Imports --
import type { ReactElement, ReactNode } from 'react'

// -- Icon Imports --
import {
   AlignCenter, AlignLeft, AlignRight, Anchor, ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpFromLine, BetweenHorizontalEnd,
   BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, Blocks, BringToFront, Check, ChevronsDownUp,
   ChevronsUpDown, Columns3, Copy, CopyPlus, Database, ImageUp, LayoutTemplate, ListTree, Lock, LockOpen, MousePointerClick, Pencil, PencilRuler, Pin,
   Ratio, Repeat, Scissors, SendToBack, Square, SquarePen, TextCursorInput, Trash2, X,
} from 'lucide-react'

// -- Lib Imports --
import { CATALOG_DENSITY, blockKindLabel, isOfferedAt, kindOfNode, nodeDisplayName, nodeKindLabel, type CatalogBlockKind } from './blockKinds'
import { arrangeMenuEntries } from './arrangeMenuEntries'
import { besidePlace } from './catalogInsertion'
import { pasteEntry } from './clipboardMenuEntries'
import { canDelete, canEditContent, canReplaceImage, canResize, effectiveLock, movableTargetOf, type CanvasMode } from './editPermissions'
import { canPlaceItemAt, showsDataSection, windowTargetOf } from './blockPanelSections'
import { frameFitRefusalText } from './imageFrameWords'
import { insertRefusal } from './insertRefusal'
import { canRowRepeatIn, tableAt } from './model/bindingOperations'
import { cellAlignOf, cellOfNode } from './model/cellAlign'
import { lastKey } from './model/dataPath'
import { findNode } from './model/nodeIndex'
import { moveNodeStep } from './model/operations'
import { nameTargetOf } from './model/placedName'
import { imageFrameHolding, isImageFrame } from './model/placedOperations'
import { nestableFieldsOf } from './model/pressFields'
import { rowBindingAt } from './model/pressScope'
import { chipAt, contentAt } from './model/ruleSites'
import { canBeSlot, isSlot, isSlotEligible } from './model/slotSetting'
import { hasTableHeader, repeatedRangeOf } from './model/tableLines'
import { removeTableColumn, removeTableRow, tableShapeKey } from './model/tableShape'
import { displayedRowNumber } from './press/dataLabels'
import { templateHolderOf } from './press/repeatChrome'
import { arrayChoiceEntries, copiesPerLineEntry, copyNoteEntries, forEachEntry, repeatDataEntries, repeatHolderOf, startRepeatEntries } from './repeatMenuEntries'
import { ruleMenuEntries } from './rules/ruleMenuEntries'
import { rowTarget } from './rules/ruleSubject'
import { shortcutText } from '../shortcuts/shortcutText'
import { masterOfNode } from './templateMode'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'

// -- Type Imports --
import type { InsertionPlace } from './catalogInsertion'
import type { PasteAvailability } from './clipboard/menuState'
import type { CopyTrail } from './copyRegions'
import type { CellAlignChange, CellHorizontal } from './model/cellAlign'
import type { NodeLocation } from './model/nodeIndex'
import type { PlacedLayer } from './model/placedLayer'
import type { StackStep } from './model/placedStacking'
import type { BindingTarget } from './model/propertyBindings'
import type { RuleTarget } from './model/ruleSites'
import type { BlockNode, ColumnAlign, DataPath, FlowNode, NodeId, TypstDocument } from './model/types'
import type { RepeatMenuCommands } from './repeatMenuEntries'
import type { LockChoice } from './templateWords'
import type { RuleActions } from '../../hooks/useRuleActions'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

export type NodeMenuSurface = 'canvas' | 'panel' | 'structure' | 'gutter'

/** What the pointer is on inside the target node. The canvas alone finds sub-targets. */
export interface NodeMenuSubTargets {
   /** A printed field: its chip as a rule target, and its path. */
   field?: { target: Extract<RuleTarget, { kind: 'chip' }>; path: DataPath }
   /** A table cell: the body row (or the header) and the column, read while the table had `shape`
    *  (`tableShapeKey`); once its rows or columns change, the indexes may name another cell and are dropped. */
   cell?:  { row: number | 'header'; column: number; shape: string }
}

/** The edits the menu runs, each on the ids it is given, each the existing edit with its existing undo step. */
export interface NodeMenuCommands extends RepeatMenuCommands {
   /** Opens the node's editor window (windowTargetOf: a placed item holding one block opens that block's). */
   openEditor:      (nodeId: NodeId, anchorRect: DOMRect) => void
   replaceImage:    (imageId: NodeId, anchorRect: DOMRect) => void
   /** Focuses the name field in the Block panel header: `nodeId` is the node the name is written on. */
   focusName:       (nodeId: NodeId) => void
   duplicate:       (nodeId: NodeId) => void
   /** Copies the node and the placed items anchored to it. */
   copy:            (nodeId: NodeId) => void
   /** Copies the node, then removes it as Delete does. */
   cut:             (nodeId: NodeId) => void
   /** Pastes the clipboard's blocks at a place, read fresh when it runs. */
   paste:           (place: InsertionPlace) => void
   move:           (nodeId: NodeId, direction: 'up' | 'down') => void
   /** Removes the node and selects the one that took its place. Refused (and noted for the panel) where the mode
    *  does not allow it. */
   remove:          (nodeId: NodeId, select?: (nodeId: NodeId | null) => void) => 'removed' | 'refused' | 'none'
   /** Inserts a catalog block; `beside` names the node it goes above or below, whose edge holds the insertion line
    *  on the page until the page shows the block. */
   insert:          (kind: CatalogBlockKind, place: InsertionPlace, anchorRect: DOMRect, beside?: { nodeId: NodeId; side: 'above' | 'below' }) => void
   /** Shows the Blocks panel with its search focused. */
   revealCatalog:   () => void
   showInStructure: (nodeId: NodeId) => void
   select:          (nodeId: NodeId) => void
   /** Rings a node on the page, dashed, while a menu row naming it holds the focus; null clears it. */
   previewRing:     (nodeId: NodeId | null) => void
   setImageAlign:   (imageId: NodeId, align: NonNullable<BlockNode['align']>) => void
   placeItemHere:   (nodeId: NodeId, anchorRect: DOMRect) => void
   setLayer:        (itemId: NodeId, layer: PlacedLayer) => void
   /** Steps a page item through its layer's stacking order, or to one end of it. */
   restack:         (itemId: NodeId, step: StackStep) => void
   switchPosition:  (itemId: NodeId, to: 'page' | 'flow') => void
   fitFrame:        (frameId: NodeId) => void
   setCellAlign:    (cellId: NodeId, change: CellAlignChange) => void
   setColumnAlign:  (tableId: NodeId, column: number, align: ColumnAlign) => void
   setSlot:         (nodeId: NodeId, on: boolean) => void
   setLock:         (itemId: NodeId, lock: LockChoice) => void
   enterTemplate:   (masterId: NodeId, nodeId: NodeId) => void
   leaveTemplate:   () => void
   /** Opens the Custom lines mode on a table, turning its lines Custom first. */
   enterLines:      (tableId: NodeId) => void
   /** Inserts an empty body row at `at` (the row count appends). */
   insertRow:       (tableId: NodeId, at: number) => void
   removeRow:       (tableId: NodeId, row: number) => void
   /** Inserts a column at `at` (the column count appends). */
   insertColumn:    (tableId: NodeId, at: number) => void
   removeColumn:    (tableId: NodeId, column: number) => void
   /** Repeats the row range holding the body row over an array (a table repeats one range); null makes a new Array
    *  field for it in the same step. */
   repeatTableRow:  (tableId: NodeId, row: number, array: DataPath | null) => void
   stopTableRepeat: (tableId: NodeId) => void
   /** Makes the range holding the body row a tree over the recursive field at `path` ('lines[].sub_lines'), the
    *  indented column being `column` (the cell the menu was opened on) when the menu knows one. */
   nestTableItems:  (tableId: NodeId, row: number, path: DataPath, column?: number) => void
   /** Makes the table's tree flat again, every chip kept. */
   stopTableNesting: (tableId: NodeId) => void
   /** Selects the node and opens the field picker of one of its properties in the Block panel. */
   bindFromData:    (nodeId: NodeId, target: BindingTarget) => void
}

/** The Block panel's own entries, after the node's. */
export interface NodeMenuPanelTail {
   collapseAll: () => void
   expandAll:   () => void
}

export interface NodeMenuInput {
   t:          T
   document:   TypstDocument
   nodeId:     NodeId
   mode:       CanvasMode
   surface:    NodeMenuSurface
   sub:        NodeMenuSubTargets
   /** The document has data fields (a data document). */
   hasFields:  boolean
   itemCount:  (array: DataPath) => number
   /** Where a window, a field picker or a rule window opens once the menu has closed. */
   anchorRect: DOMRect
   commands:   NodeMenuCommands
   rules:      RuleActions
   panel?:     NodeMenuPanelTail
   /** The copy of a repeat the node was picked in, named by the note under the title. */
   copy?:      CopyTrail | null
   /** Whether Paste can be used after this node and, if not, why; absent reads as usable (a key never asks). */
   paste?:     PasteAvailability
}

/** A table body row's gutter in the table window: the row's slice of the table's menu. */
export interface GutterMenuInput {
   t:          T
   document:   TypstDocument
   tableId:    NodeId
   /** The body row, an index into the table's rows. */
   row:        number
   /** The column under the pointer, when the menu knows one (the page's right-click): the column a new tree indents. */
   column?:    number
   itemCount:  (array: DataPath) => number
   /** Where a field picker or a rule window opens once the menu has closed. */
   anchorRect: DOMRect
   commands:   NodeMenuCommands
   rules:      RuleActions
}

/** What every group reads about the node. */
interface MenuTarget {
   input:      NodeMenuInput
   location:   NodeLocation
   node:       FlowNode
   /** Page template content outside template mode: filled, not built. */
   isFilled:   boolean
   isPageItem: boolean
   /** The sub-targets that still name what they named when the menu opened. */
   sub:        NodeMenuSubTargets
}

// #############
// # CONSTANTS #
// #############

const ICON = 13

/** The kinds Insert offers in the main flow and its containers, then in page template content, at most (Insert
 *  here on the page's menu offers the same). */
export const FLOW_INSERT_KINDS: readonly CatalogBlockKind[] = ['paragraph', 'heading', 'list', 'table', 'image', 'callout', 'grid-row', 'repeat', 'placed', 'page-break']
export const TEMPLATE_INSERT_KINDS: readonly CatalogBlockKind[] = ['page-number', 'paragraph', 'image', 'placed']

// A name in a Select row or a title stays this short.
const NAME_LENGTH = 40

// ###########
// # HELPERS #
// ###########

/** A group of a menu under its header, after a separator; nothing when it holds nothing. */
export function menuGroup(header: string, items: readonly ContextMenuEntry[]): ContextMenuEntry[] {
   return items.length === 0 ? [] : [{ type: 'separator' }, { type: 'header', label: header }, ...items]
}

/** Drops a separator right under the title (which draws its own rule) and a separator after another. */
export function tidyMenu(entries: readonly ContextMenuEntry[]): ContextMenuEntry[] {
   return entries.filter((entry, index) => {
      if (!('type' in entry) || entry.type !== 'separator') return true
      const previous = entries[index - 1]
      if (previous === undefined) return false
      return !('type' in previous) || (previous.type !== 'title' && previous.type !== 'separator')
   })
}

/** The image whose picture Replace changes: an image leaf, or an image frame's image. */
function imageOf(node: FlowNode): BlockNode | null {
   if (node.kind === 'block' && node.type === 'image') return node
   if (node.kind === 'placed' && isImageFrame(node) && node.body[0].kind === 'block') return node.body[0]
   return null
}

function inTemplateRefusal(t: T): Pick<ContextMenuItem, 'disabled' | 'hint' | 'title'> {
   return { disabled: true, hint: t.typstMenuInTemplate, title: t.typstTemplateDeleteRefused }
}

/** What Delete and Cut share: allowed where the mode lets the node be removed, else disabled, with the page
 *  template's reason when the node is template content shown outside template mode. */
function removalRefusal({ input, isFilled }: MenuTarget): Pick<ContextMenuItem, 'disabled' | 'hint' | 'title'> {
   if (canDelete(input.document, input.nodeId, input.mode)) return {}
   return isFilled ? inTemplateRefusal(input.t) : { disabled: true }
}

/** The sub-targets that still name a cell and a chip of the node as it is now: the menu stays open across an edit
 *  made with it (a column's alignment) or an undo, and its entries are rebuilt from the current document. */
function liveSubTargets(document: TypstDocument, node: FlowNode, sub: NodeMenuSubTargets): NodeMenuSubTargets {
   const live: NodeMenuSubTargets = {}
   const { cell, field } = sub
   if (cell !== undefined && node.kind === 'block' && node.type === 'table' && tableShapeKey(document, node.id) === cell.shape
      && (cell.row !== 'header' || hasTableHeader(node))) live.cell = cell
   const content = field === undefined || field.target.nodeId !== node.id ? null : contentAt(node, field.target.field)
   if (field !== undefined && content !== null && chipAt(content, field.target.offset)?.field === field.path) live.field = field
   return live
}

/** "Row 2", or "Header row". */
function rowName(row: number | 'header', t: T): string {
   return row === 'header' ? t.typstTableHeaderRow : t.typstRuleTargetRow.replace('{row}', () => String(displayedRowNumber(row)))
}

// ##########
// # GROUPS #
// ##########

/** The node's kind; a table adds the row under the pointer, "Table, row 2" or "Table, header row". */
function titleEntry({ input, node, isPageItem, sub }: MenuTarget): ContextMenuEntry {
   const { t } = input
   const kind = nodeKindLabel(node, isPageItem, t)
   const row = sub.cell?.row
   const label = row === undefined ? kind
      : row === 'header' ? t.typstMenuTitleHeaderRow.replace('{kind}', () => kind)
      : t.typstMenuTitleRow.replace('{kind}', () => kind).replace('{row}', () => String(displayedRowNumber(row)))
   return { type: 'title', label, icon: <TypstBlockIcon kind={kindOfNode(node)} size={14} /> }
}

/** The kinds Insert above or below offers beside the node, each refused where the model refuses it. */
function insertEntries(target: MenuTarget, side: 'above' | 'below'): ContextMenuEntry[] {
   const { input, location } = target
   const { t, document, commands, anchorRect } = input
   const place = besidePlace(document, input.nodeId, side)
   if (place === null) return []
   const kinds = location.region === 'flow' ? FLOW_INSERT_KINDS : TEMPLATE_INSERT_KINDS
   const items: ContextMenuEntry[] = []
   for (const kind of kinds) {
      if (!isOfferedAt(kind, CATALOG_DENSITY)) continue
      const refusal = insertRefusal(document, kind, place.parent, place.index, t)
      if (refusal === 'other') continue
      const reason = refusal === 'topLevelOnly' ? t.typstMenuTopLevelOnly : refusal === 'insideRepeat' ? t.typstMenuInsideRepeat : undefined
      items.push({
         id:       `insert:${kind}`,
         label:    blockKindLabel(kind, t),
         icon:     <TypstBlockIcon kind={kind} size={ICON} />,
         disabled: reason !== undefined,
         hint:     reason,
         title:    reason,
         onSelect: () => commands.insert(kind, place, anchorRect, { nodeId: input.nodeId, side }),
      })
   }
   items.push({ type: 'separator' }, { id: 'insert:all', label: t.typstMenuAllBlocks, icon: <Blocks size={ICON} />, onSelect: commands.revealCatalog })
   return items
}

/** Cut, Copy and Paste: Cut is disabled where Delete is, with Delete's reason; Paste after the node, refused by what
 *  the clipboard holds or the spot allows (`input.paste`), and always on page template content shown outside template
 *  mode. */
function clipboardEntries(target: MenuTarget): ContextMenuEntry[] {
   const { input, isFilled } = target
   const { t, nodeId, commands } = input
   const availability: PasteAvailability = input.paste ?? { allowed: true }
   const pasteHere: PasteAvailability = isFilled && (availability.allowed || availability.hint === undefined)
      ? { allowed: false, hint: t.typstMenuInTemplate, title: t.typstClipboardRefusedOther }
      : availability
   return [
      { id: 'cut', label: t.typstCanvasCut, icon: <Scissors size={ICON} />, shortcut: shortcutText('cut', t), ...removalRefusal(target), onSelect: () => commands.cut(nodeId) },
      { id: 'copy', label: t.typstCanvasCopy, icon: <Copy size={ICON} />, shortcut: shortcutText('copy', t), onSelect: () => commands.copy(nodeId) },
      pasteEntry(t, pasteHere, () => commands.paste({ kind: 'after', nodeId })),
      { type: 'separator' },
   ]
}

/** Cut, Copy, Paste, then Edit in window, Replace, Rename, Duplicate, Move up and down, Insert above and below. */
function verbEntries(target: MenuTarget): ContextMenuEntry[] {
   const { input, node, isFilled, isPageItem } = target
   const { t, document, nodeId, mode, commands, anchorRect } = input
   const entries: ContextMenuEntry[] = clipboardEntries(target)

   const windowTarget = windowTargetOf(node)
   if (windowTarget !== null && !isFilled && canEditContent(document, windowTarget, mode)) {
      const isRaw = findNode(document, windowTarget)?.node.kind === 'raw'
      entries.push({
         id:       'edit',
         label:    isRaw ? t.typstCanvasEditSource : t.typstPanelEditInWindow,
         icon:     <SquarePen size={ICON} />,
         shortcut: shortcutText('editInWindow', t),
         onSelect: () => commands.openEditor(nodeId, anchorRect),
      })
   }

   const image = imageOf(node)
   if (image !== null) {
      const imageId = image.id
      const refused = canReplaceImage(document, imageId, mode) ? {}
         : effectiveLock(document, imageId) === 'locked' ? { disabled: true, hint: t.typstTemplateLockLocked, title: t.typstTemplateLockLocked }
         : inTemplateRefusal(t)
      entries.push({ id: 'replace', label: t.typstTemplateReplace, icon: <ImageUp size={ICON} />, ...refused, onSelect: () => commands.replaceImage(imageId, anchorRect) })
   }

   const nameTarget = nameTargetOf(node)
   if (nameTarget !== null && !isFilled && !isPageItem) {
      entries.push({ id: 'rename', label: t.typstPanelRename, icon: <Pencil size={ICON} />, onSelect: () => commands.focusName(nameTarget.nodeId) })
   }

   if (node.kind !== 'pageNumber' || !isFilled) {
      entries.push({
         id:       'duplicate',
         label:    t.typstCanvasDuplicate,
         icon:     <CopyPlus size={ICON} />,
         shortcut: shortcutText('duplicate', t),
         ...isFilled ? inTemplateRefusal(t) : {},
         onSelect: () => commands.duplicate(nodeId),
      })
   }

   // A placed item moves on the page and a page number in its band, never one step in a list.
   if (node.kind !== 'placed' && node.kind !== 'pageNumber' && !isFilled) {
      const stays = (direction: 'up' | 'down'): boolean => moveNodeStep(document, nodeId, direction).touched.length === 0
      entries.push(
         { id: 'moveUp', label: t.typstCanvasMoveUp, icon: <ArrowUp size={ICON} />, shortcut: shortcutText('moveUp', t), disabled: stays('up'), onSelect: () => commands.move(nodeId, 'up') },
         { id: 'moveDown', label: t.typstCanvasMoveDown, icon: <ArrowDown size={ICON} />, shortcut: shortcutText('moveDown', t), disabled: stays('down'), onSelect: () => commands.move(nodeId, 'down') },
         { type: 'submenu', id: 'insertAbove', label: t.typstMenuInsertAbove, icon: <ArrowUpFromLine size={ICON} />, entries: insertEntries(target, 'above') },
         { type: 'submenu', id: 'insertBelow', label: t.typstMenuInsertBelow, icon: <ArrowDownToLine size={ICON} />, entries: insertEntries(target, 'below') },
      )
   }
   return entries
}

/** The row and the column under the pointer: insert and delete them, and the column's alignment. The header row
 *  takes neither an insert above it nor a delete. */
function rowColumnEntries(table: BlockNode, cell: NonNullable<NodeMenuSubTargets['cell']>, input: NodeMenuInput): ContextMenuEntry[] {
   const { t, document, nodeId, commands } = input
   const isHeader = cell.row === 'header'
   const row = cell.row === 'header' ? 0 : cell.row
   const column = cell.column
   const cannotRemoveRow = !isHeader && removeTableRow(document, nodeId, row).touched.length === 0
   const cannotRemoveColumn = removeTableColumn(document, nodeId, column).touched.length === 0
   return [
      {
         id:       'insertRowAbove',
         label:    t.insertRowAbove,
         icon:     <BetweenHorizontalStart size={ICON} />,
         disabled: isHeader,
         title:    isHeader ? t.typstMenuNotHeaderRow : undefined,
         onSelect: () => commands.insertRow(nodeId, row),
      },
      { id: 'insertRowBelow', label: t.insertRowBelow, icon: <BetweenHorizontalEnd size={ICON} />, onSelect: () => commands.insertRow(nodeId, isHeader ? 0 : row + 1) },
      {
         id:       'deleteRow',
         label:    t.deleteTableRow,
         icon:     <Trash2 size={ICON} />,
         danger:   true,
         disabled: isHeader || cannotRemoveRow,
         hint:     isHeader ? t.typstMenuNotHeaderRow : undefined,
         title:    isHeader ? t.typstMenuNotHeaderRow : undefined,
         onSelect: () => commands.removeRow(nodeId, row),
      },
      {
         type:    'submenu',
         id:      'column',
         label:   t.typstMenuColumn.replace('{column}', () => String(column + 1)),
         icon:    <Columns3 size={ICON} />,
         entries: [
            { id: 'insertColumnLeft', label: t.insertColLeft, icon: <BetweenVerticalStart size={ICON} />, onSelect: () => commands.insertColumn(nodeId, column) },
            { id: 'insertColumnRight', label: t.insertColRight, icon: <BetweenVerticalEnd size={ICON} />, onSelect: () => commands.insertColumn(nodeId, column + 1) },
            { type: 'separator' },
            {
               type:     'segmented',
               label:    t.typstCanvasImageAlign,
               value:    table.columnAlign?.[column] ?? 'left',
               options:  alignOptions(t),
               iconOnly: true,
               onChange: value => commands.setColumnAlign(nodeId, column, value as ColumnAlign),
            },
            { type: 'separator' },
            {
               id:       'deleteColumn',
               label:    t.deleteTableCol,
               icon:     <Trash2 size={ICON} />,
               danger:   true,
               disabled: cannotRemoveColumn,
               onSelect: () => commands.removeColumn(nodeId, column),
            },
         ],
      },
   ]
}

/** A table's Rows and columns: the row and the column under the pointer, then Edit lines. */
function tableGroup({ input, node, isFilled, sub }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, mode, commands } = input
   if (node.kind !== 'block' || node.type !== 'table' || isFilled || !canEditContent(document, nodeId, mode)) return []
   return menuGroup(t.typstMenuRowsColumns, [
      ...sub.cell === undefined ? [] : rowColumnEntries(node, sub.cell, input),
      { id: 'editLines', label: t.typstTableLinesEdit, icon: <PencilRuler size={ICON} />, onSelect: () => commands.enterLines(nodeId) },
   ])
}

/** The Align content of the grid cell the node sits straight in. */
function gridCellGroup({ input, isFilled }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, commands } = input
   const home = isFilled ? null : cellOfNode(document, nodeId)
   if (home === null) return []
   const cellId = home.cell.id
   return menuGroup(t.typstBlockLivesOnCell, [{
      type:     'segmented',
      label:    t.typstCanvasImageAlign,
      value:    cellAlignOf(home.cell, home.grid).horizontal,
      options:  alignOptions(t),
      iconOnly: true,
      onChange: value => commands.setCellAlign(cellId, { horizontal: value as CellHorizontal }),
   }])
}

function alignOptions(t: T): { value: string; label: string; icon: ReactNode }[] {
   return [
      { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={ICON} /> },
      { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={ICON} /> },
      { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={ICON} /> },
   ]
}

/** An image's alignment, a placed item's layer and position, an image frame's fit, and an item placed here. */
function layoutGroup({ input, location, node, isFilled, isPageItem }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, mode, commands, anchorRect } = input
   if (isFilled) return []
   const items: ContextMenuEntry[] = node.kind === 'repeat' ? [copiesPerLineEntry(input, node)] : []
   if (node.kind === 'block' && node.type === 'image' && movableTargetOf(document, nodeId) === null) {
      items.push({
         type:     'segmented',
         label:    t.typstCanvasImageAlign,
         value:    node.align ?? 'center',
         options:  alignOptions(t),
         iconOnly: true,
         onChange: value => commands.setImageAlign(nodeId, value as NonNullable<BlockNode['align']>),
      })
   }
   const isFlowItem = node.kind === 'placed' && location.region === 'flow'
   if (node.kind === 'placed' && (isFlowItem || isPageItem)) {
      items.push({
         type:     'segmented',
         label:    t.typstTemplateLayer,
         value:    node.layer ?? 'foreground',
         options:  [
            { value: 'background', label: t.typstTemplateLayerBehind, icon: <SendToBack size={ICON} /> },
            { value: 'foreground', label: t.typstTemplateLayerFront,  icon: <BringToFront size={ICON} /> },
         ],
         onChange: value => commands.setLayer(nodeId, value as PlacedLayer),
      })
   }
   if (isFlowItem) {
      items.push(
         { id: 'stayOnPage', label: t.typstPlacedStayOnPage, icon: <Pin size={ICON} />, checked: false, onSelect: () => commands.switchPosition(nodeId, 'page') },
         { id: 'moveWithText', label: t.typstPlacedMoveWithText, icon: <Anchor size={ICON} />, checked: true, onSelect: () => {} },
      )
   }
   const frame = imageFrameHolding(document, nodeId)
   if (frame !== null && canResize(document, frame.id, mode)) {
      const refusal = frameFitRefusalText(frame, t)
      const frameId = frame.id
      items.push({ id: 'fitFrame', label: t.typstImageFitFrame, icon: <Ratio size={ICON} />, disabled: refusal !== null, title: refusal ?? undefined, onSelect: () => commands.fitFrame(frameId) })
   }
   if (canPlaceItemAt(document, node)) {
      items.push({ id: 'placeItem', label: t.typstPlaceItemHere, icon: <TypstBlockIcon kind="placed" size={ICON} />, onSelect: () => commands.placeItemHere(nodeId, anchorRect) })
   }
   return menuGroup(t.typstSectionLayout, items)
}

/** Fill-in slot on a text block, refused inside a repeat's template. */
function templateGroup({ input, node, isFilled }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, commands } = input
   if (!isSlotEligible(node) || isFilled) return []
   const isOn = isSlot(node)
   const refused = !isOn && !canBeSlot(document, nodeId)
   return menuGroup(t.typstMenuTemplateGroup, [{
      id:       'slot',
      label:    t.typstSlotSection,
      icon:     <TextCursorInput size={ICON} />,
      checked:  isOn,
      disabled: refused,
      hint:     refused ? t.typstMenuInsideRepeat : undefined,
      title:    refused ? t.typstMenuInsideRepeat : undefined,
      onSelect: () => commands.setSlot(nodeId, !isOn),
   }])
}

/** A page item's lock in template mode (the three states, the menu staying open), then Done or Edit page template. */
function pageTemplateGroups({ input, location, node, isFilled, isPageItem }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, mode, commands } = input
   if (location.region === 'flow') return []
   const entries: ContextMenuEntry[] = []
   if (node.kind === 'placed' && isPageItem && mode === 'template') {
      const current: LockChoice = node.lock ?? 'free'
      const lockItem = (lock: LockChoice, label: string, icon: ReactElement): ContextMenuItem => ({
         id: `lock:${lock}`, label, icon, checked: current === lock, keepsOpen: true, onSelect: () => commands.setLock(nodeId, lock),
      })
      entries.push(...menuGroup(t.typstTemplateLock, [
         lockItem('free', t.typstTemplateLockFree, <LockOpen size={ICON} />),
         lockItem('position', t.typstTemplateLockPosition, <TextCursorInput size={ICON} />),
         lockItem('locked', t.typstTemplateLockLocked, <Lock size={ICON} />),
      ]))
   }
   const masterId = masterOfNode(document, nodeId)
   if (masterId === null) return entries
   entries.push(...menuGroup(t.typstModeTemplate, [isFilled
      ? { id: 'editTemplate', label: t.typstEditPageTemplate, icon: <LayoutTemplate size={ICON} />, onSelect: () => commands.enterTemplate(masterId, nodeId) }
      : { id: 'templateDone', label: t.typstTemplateDone, icon: <Check size={ICON} />, shortcut: t.typstTemplateBannerKey, onSelect: commands.leaveTemplate },
   ]))
   return entries
}

/** The three rule items, each refused on the header row. */
function headerRefused(entries: readonly ContextMenuEntry[], t: T): ContextMenuEntry[] {
   return entries.map(entry => ('type' in entry ? entry : { ...entry, checked: false, disabled: true, title: t.typstMenuNotHeaderRow }))
}

/** The Data of the row under the pointer: Repeat for each item of and its three rules, refused on the header. */
function rowDataEntries(cell: NonNullable<NodeMenuSubTargets['cell']>, input: NodeMenuInput): ContextMenuEntry[] {
   const { t, document, nodeId, itemCount, anchorRect, commands, rules } = input
   if (cell.row === 'header') {
      const repeat: ContextMenuEntry = {
         type: 'submenu', id: 'repeat', label: t.typstRepeatForEach, icon: <Repeat size={ICON} />, entries: [],
         disabled: true, hint: t.typstMenuNotHeaderRow, title: t.typstMenuNotHeaderRow,
      }
      return [repeat, ...headerRefused(ruleMenuEntries(t, { kind: 'target', target: { kind: 'node', nodeId } }, anchorRect, rules), t)]
   }
   const row = cell.row
   const gutter: GutterMenuInput = { t, document, tableId: nodeId, row, column: cell.column, itemCount, anchorRect, commands, rules }
   return [
      ...rowRepeatEntry(gutter),
      ...rowNestEntry(gutter),
      ...ruleMenuEntries(t, { kind: 'target', target: rowTarget(document, nodeId, row) }, anchorRect, rules),
   ]
}

/** This cell >: the cell's three rules, refused on the header. */
function cellDataEntry(cell: NonNullable<NodeMenuSubTargets['cell']>, input: NodeMenuInput): ContextMenuEntry {
   const { t, nodeId, anchorRect, rules } = input
   const base = { type: 'submenu', id: 'thisCell', label: t.typstRulesThisCell, icon: <Square size={ICON} /> } as const
   if (cell.row === 'header') return { ...base, entries: [], disabled: true, hint: t.typstMenuNotHeaderRow, title: t.typstMenuNotHeaderRow }
   return { ...base, entries: ruleMenuEntries(t, { kind: 'target', target: { kind: 'cell', nodeId, row: cell.row, column: cell.column } }, anchorRect, rules) }
}

/** Image from data... on a node whose main look is an image (an image, an image frame), Color from data... on a
 *  callout: both open the field picker of that property in the Block panel. Every other bindable property (a
 *  frame's fill and border, a cell's fill, a table's line color) stays in the panel. */
function bindFromDataEntries(input: NodeMenuInput, node: FlowNode): ContextMenuEntry[] {
   const { t, nodeId, commands } = input
   const image = imageOf(node)
   if (image !== null) {
      return [{ id: 'imageFromData', label: t.typstMenuImageFromData, icon: <Database size={ICON} />, onSelect: () => commands.bindFromData(nodeId, { nodeId: image.id, property: 'image' }) }]
   }
   if (node.kind === 'block' && node.type === 'callout') {
      return [{ id: 'colorFromData', label: t.typstMenuColorFromData, icon: <Database size={ICON} />, onSelect: () => commands.bindFromData(nodeId, { nodeId: node.id, property: 'calloutColor' }) }]
   }
   return []
}

/**
 * Data, where the Block panel shows its Data section. With nothing under the pointer: the node's three rules and
 * Repeat for each item of. On a printed field: "This field: {path}" and its rules inline, then the row and the cell
 * holding it (in a table) and the node, one submenu each. On a table row: "Row n" (or "Header row") inline, then This
 * cell and the table. A node of a repeat's template ends with "For each: {array}", the repeat's own Data; a Repeat
 * or a repeated row shows that Data as its own.
 */
function dataGroup({ input, node, isFilled, isPageItem, sub }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, hasFields, anchorRect, rules } = input
   if (isFilled || !showsDataSection(node, hasFields)) return []
   const ownHolder = repeatHolderOf(node)
   if (ownHolder !== null) return menuGroup(t.typstSectionData, repeatDataEntries(input, ownHolder))
   const ownEntries = [...bindFromDataEntries(input, node), ...ruleMenuEntries(t, { kind: 'target', target: { kind: 'node', nodeId } }, anchorRect, rules), ...startRepeatEntries(input, node)]
   const holder = repeatHolderOf(templateHolderOf(document, nodeId))
   const forEach = holder === null ? [] : [forEachEntry(input, holder)]
   const { cell, field } = sub
   if (cell === undefined && field === undefined) return menuGroup(t.typstSectionData, [...ownEntries, ...forEach])
   const ownEntry: ContextMenuEntry = {
      type:    'submenu',
      id:      'nodeData',
      label:   nodeKindLabel(node, isPageItem, t),
      icon:    <TypstBlockIcon kind={kindOfNode(node)} size={ICON} />,
      entries: ownEntries,
   }
   if (field === undefined) {
      return cell === undefined ? [] : menuGroup(rowName(cell.row, t), [...rowDataEntries(cell, input), cellDataEntry(cell, input), ownEntry, ...forEach])
   }
   const holders: ContextMenuEntry[] = []
   if (cell !== undefined) {
      const isHeader = cell.row === 'header'
      holders.push({
         type:     'submenu',
         id:       'rowData',
         label:    rowName(cell.row, t),
         icon:     <BetweenHorizontalStart size={ICON} />,
         entries:  isHeader ? [] : rowDataEntries(cell, input),
         disabled: isHeader,
         hint:     isHeader ? t.typstMenuNotHeaderRow : undefined,
         title:    isHeader ? t.typstMenuNotHeaderRow : undefined,
      }, cellDataEntry(cell, input))
   }
   return menuGroup(t.typstRulesThisField.replace('{path}', () => field.path), [
      ...ruleMenuEntries(t, { kind: 'target', target: field.target }, anchorRect, rules),
      ...holders,
      ownEntry,
      ...forEach,
   ])
}

/** How Select names a node holding the target: a Repeat by its array, a placed item by its name. */
function holderLabel(holder: FlowNode, t: T): string {
   if (holder.kind === 'repeat' && holder.array !== undefined) return t.typstRepeatBracket.replace('{array}', () => holder.array ?? '')
   if (holder.kind !== 'placed') return blockKindLabel(kindOfNode(holder), t)
   const name = nodeDisplayName(holder, t, NAME_LENGTH)
   return t.typstMenuTitleNamed.replace('{kind}', () => t.typstCatalogPlaced).replace('{name}', () => name)
}

/** Select (what holds the node, innermost first, each previewing its ring), Arrange on a page item and Show in
 *  Structure. */
function whereEntries({ input, location, isFilled }: MenuTarget): ContextMenuEntry[] {
   const { t, document, nodeId, commands } = input
   const holders = [...location.ancestors].reverse().flatMap(id => {
      const holder = findNode(document, id)?.node
      return holder === undefined ? [] : [holder]
   })
   const entries: ContextMenuEntry[] = [{ type: 'separator' }]
   if (holders.length > 0) {
      entries.push({
         type:    'submenu',
         id:      'select',
         label:   t.typstMenuSelect,
         icon:    <MousePointerClick size={ICON} />,
         entries: holders.map(holder => ({
            id:        `select:${holder.id}`,
            label:     holderLabel(holder, t),
            icon:      <TypstBlockIcon kind={kindOfNode(holder)} size={ICON} />,
            onSelect:  () => commands.select(holder.id),
            onPreview: (previewing: boolean) => commands.previewRing(previewing ? holder.id : null),
         })),
      })
   }
   entries.push(...arrangeMenuEntries(t, document, nodeId, commands.restack, isFilled ? inTemplateRefusal(t) : null))
   entries.push({ id: 'showInStructure', label: t.typstPanelShowInStructure, icon: <ListTree size={ICON} />, onSelect: () => commands.showInStructure(nodeId) })
   return entries
}

function deleteEntries(target: MenuTarget): ContextMenuEntry[] {
   const { t, nodeId, commands } = target.input
   return [
      { type: 'separator' },
      { id: 'delete', label: t.typstCanvasDelete, icon: <Trash2 size={ICON} />, danger: true, shortcut: shortcutText('delete', t), ...removalRefusal(target), onSelect: () => commands.remove(nodeId) },
   ]
}

function panelTail({ input }: MenuTarget): ContextMenuEntry[] {
   const { t, panel } = input
   if (panel === undefined) return []
   return [
      { type: 'separator' },
      { id: 'collapseAll', label: t.typstPanelCollapseAll, icon: <ChevronsDownUp size={ICON} />, onSelect: panel.collapseAll },
      { id: 'expandAll', label: t.typstPanelExpandAll, icon: <ChevronsUpDown size={ICON} />, onSelect: panel.expandAll },
   ]
}

// ##############
// # TABLE ROWS #
// ##############

/** A body row's Repeat for each item of: the arrays with their item counts, the one the row's range repeats over
 *  checked (another changes it), New Array field..., then Stop repeating. Refused inside a Repeat's template and
 *  while another range of the table repeats. */
export function rowRepeatEntry(input: GutterMenuInput): ContextMenuEntry[] {
   const { t, document, tableId, row, commands } = input
   const table = tableAt(document, tableId)
   if (table === null) return []
   const base = { type: 'submenu', id: 'repeat', label: t.typstRepeatForEach, icon: <Repeat size={ICON} /> } as const
   if (!canRowRepeatIn(document, tableId)) return [{ ...base, entries: [], disabled: true, hint: t.typstMenuInsideRepeat, title: t.typstMenuInsideRepeat }]
   const range = rowBindingAt(table.rowBindings, row)
   const repeating = repeatedRangeOf(table)
   if (repeating !== null && repeating !== range) return [{ ...base, entries: [], disabled: true, title: t.typstRepeatOnlyOne }]
   const current = range?.repeat
   const entries = arrayChoiceEntries(input, current ?? null, array => commands.repeatTableRow(tableId, row, array))
   if (current !== undefined) {
      entries.push({ type: 'separator' }, { id: 'stopRepeat', label: t.typstRepeatStop, icon: <X size={ICON} />, onSelect: () => commands.stopTableRepeat(tableId) })
   }
   return [{ ...base, entries }]
}

/** What the Nest items from picker lists for the items of `array`: the recursive fields under them, each tagged "same as
 *  lines" and doing it in one step when chosen. Empty when nothing can nest, which both doors show as a disabled
 *  control carrying the reason. The Block panel's button opens the same list. */
export function nestPickerEntries(t: T, document: TypstDocument, array: DataPath, choose: (path: DataPath) => void): ContextMenuEntry[] {
   const nestable = nestableFieldsOf(document.press?.fields ?? [], array)
   if (nestable.length === 0) return []
   const arrayName = lastKey(array)
   const entries: ContextMenuEntry[] = [{ type: 'header', label: t.typstTreeNestMenu }]
   for (const path of nestable) {
      entries.push({
         id:           `nest:${path}`,
         label:        lastKey(path),
         labelContent: <code className="font-mono text-[11.5px]">{lastKey(path)}</code>,
         icon:         <ListTree size={ICON} />,
         hint:         t.typstTreeTagSame.replace('{array}', () => arrayName),
         onSelect:     () => choose(path),
      })
   }
   entries.push({ type: 'separator' }, { type: 'note', label: t.typstTreeNestPickerHint.replace('{array}', () => arrayName) })
   return entries
}

/** Why nothing can be nested from the items of `array`, and how to make something that can. */
export function nestNoneText(t: T, array: DataPath): string {
   return t.typstTreeNestNone.replace(/{array}/g, () => lastKey(array))
}

/** A repeating row's Nest items from, the picker in a submenu. A range already nesting offers Stop nesting in its
 *  place (the sub-items stay in the data). Left out for a row that does not repeat, and for a table where a repeat may
 *  not stand. With nothing to nest the row is disabled and says why as its note. */
export function rowNestEntry(input: GutterMenuInput): ContextMenuEntry[] {
   const { t, document, tableId, row, column, commands } = input
   const table = tableAt(document, tableId)
   const range = table === null ? undefined : rowBindingAt(table.rowBindings, row)
   if (table === null || range?.repeat === undefined || !canRowRepeatIn(document, tableId)) return []
   if (range.nested !== undefined) {
      return [{ id: 'stopNesting', label: t.typstTreeNestStop, icon: <X size={ICON} />, title: t.typstTreeNestStopHint, onSelect: () => commands.stopTableNesting(tableId) }]
   }
   const entries = nestPickerEntries(t, document, range.repeat, path => commands.nestTableItems(tableId, row, path, column))
   const base = { type: 'submenu', id: 'nest', label: t.typstTreeNestMenu, icon: <ListTree size={ICON} />, entries } as const
   if (entries.length > 0) return [base]
   const reason = nestNoneText(t, range.repeat)
   return [{ ...base, disabled: true, hint: reason, title: reason }]
}

/** The gutter's menu of one table body row: Row n, Insert row above and below, Delete this row, then Repeat for
 *  each item of and the row's three rules. */
export function gutterMenuEntries(input: GutterMenuInput): ContextMenuEntry[] {
   const { t, document, tableId, row, anchorRect, commands, rules } = input
   if (tableAt(document, tableId) === null) return []
   const cannotRemove = removeTableRow(document, tableId, row).touched.length === 0
   return tidyMenu([
      { type: 'header', label: t.typstRuleTargetRow.replace('{row}', () => String(displayedRowNumber(row))) },
      { id: 'insertRowAbove', label: t.insertRowAbove, icon: <BetweenHorizontalStart size={ICON} />, onSelect: () => commands.insertRow(tableId, row) },
      { id: 'insertRowBelow', label: t.insertRowBelow, icon: <BetweenHorizontalEnd size={ICON} />, onSelect: () => commands.insertRow(tableId, row + 1) },
      { id: 'deleteRow', label: t.deleteTableRow, icon: <Trash2 size={ICON} />, danger: true, disabled: cannotRemove, onSelect: () => commands.removeRow(tableId, row) },
      { type: 'separator' },
      ...rowRepeatEntry(input),
      ...rowNestEntry(input),
      ...ruleMenuEntries(t, { kind: 'target', target: rowTarget(document, tableId, row) }, anchorRect, rules),
   ])
}

// ##############
// # PUBLIC API #
// ##############

/** The menu of a node, in the scene's order; empty for a node the document no longer holds. */
export function nodeMenuEntries(input: NodeMenuInput): ContextMenuEntry[] {
   const location = findNode(input.document, input.nodeId)
   if (location === null) return []
   const target: MenuTarget = {
      input,
      location,
      node:       location.node,
      isFilled:   location.region !== 'flow' && input.mode === 'content',
      isPageItem: location.node.kind === 'placed' && location.parent.kind === 'masterRegion',
      sub:        liveSubTargets(input.document, location.node, input.sub),
   }
   return tidyMenu([
      titleEntry(target),
      ...copyNoteEntries(input, input.nodeId),
      ...verbEntries(target),
      ...tableGroup(target),
      ...gridCellGroup(target),
      ...layoutGroup(target),
      ...templateGroup(target),
      ...pageTemplateGroups(target),
      ...dataGroup(target),
      ...whereEntries(target),
      ...deleteEntries(target),
      ...panelTail(target),
   ])
}
