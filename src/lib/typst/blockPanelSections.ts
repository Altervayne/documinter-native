/*
 * The sections of the Typst Block panel: one fixed order for every node, the sections a selected node shows in it,
 * which of them are optional (one line with a plus until used), and which hold a value off its default. A value is
 * off its default while the model stores it: the operations drop a value set back to its default, so presence is
 * the whole test. The item's size and offsets are where it is, never a default, and set no mark.
 *
 * The panel speaks for the selected node and, for a placed item holding one text block, for that block too: its text,
 * slot, layout and link show with the item's own placement and frame. A leaf edited in its window (a table, a list,
 * code, math, a graph, a diagram, a checklist, a divider) has no Content section, nor has text typed on the page in
 * content mode, but for a callout's color. Data never shows for a page break, a table of contents or a page number, and
 * shows on any other node holding a repeat or rules, even outside a data document. A Repeat has no text of its own: its Columns are its
 * copies per line and their gap, its Layout the space above and below the group. Outside template mode, page template
 * content shows only what filling it allows. A shape item holds nothing: no content, no slot, and its paint is not a
 * frame style but its Shape section, above Placement. A text block and the title have a Text section, their style and
 * color, before their Layout; a divider has a Divider section there. A line has no Frame section: its length and angle
 * are its Shape fields. A Focused document has no Slot, Placement or Template section: nothing in it makes a slot, places an item or locks one.
 */

// -- Lib Imports --
import { nodeDisplayName } from './blockKinds'
import { canEditContent, movableTargetOf } from './editPermissions'
import { cellOfNode } from './model/cellAlign'
import { densityOf } from './model/density'
import { JUSTIFIABLE_LEAF_TYPES } from './model/leafBlock'
import { findNode } from './model/nodeIndex'
import { anchoredRunOf } from './model/placedAnchors'
import { loneTextBlockOf } from './model/placedName'
import { imageFrameHolding, isImageFrame } from './model/placedOperations'
import { nodeRuleSites } from './model/ruleSites'
import { nodeBindings } from './model/propertyFrom'
import { holdsTemplate } from './model/repeatPlacement'
import { canBeSlot, isSlotEligible, slotFrameOf } from './model/slotSetting'
import { templateEntryOf } from './templateMode'
import { isDividerChanged } from './styles/divider'
import { isTypableNode } from './typableFields'

// -- Type Imports --
import type { CanvasMode } from './editPermissions'
import type { BlockNode, ContentsNode, FlowNode, NodeId, PlacedNode, SlotSetting, TitleNode, TypstDocument } from './model/types'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

export const BLOCK_PANEL_SECTIONS = [
   'content', 'slot', 'columns', 'rowsLines', 'text', 'divider', 'layout', 'shape', 'placement', 'frame', 'frameStyle', 'template', 'data', 'placedItems', 'link',
] as const

export type BlockPanelSectionId = typeof BLOCK_PANEL_SECTIONS[number]

export interface BlockPanelContext {
   /** Page template content outside template mode, where the template is filled, not built. */
   isFilled:  boolean
   /** The document reads data fields. */
   hasFields: boolean
   /** The page's mode: in content mode text typed on the page has no Content field. */
   mode:      CanvasMode
}

export interface BlockPanelSection {
   id:      BlockPanelSectionId
   /** An optional section in use. Always true for the others. */
   used:    boolean
   /** A value in it is off its default. */
   changed: boolean
}

/** What filling a page template allows on a node: the text block whose text can be typed, and the image whose
 *  picture shows (replaced when its lock allows). */
export interface FilledContent {
   text:  BlockNode | null
   image: BlockNode | null
}

// #############
// # CONSTANTS #
// #############

export const OPTIONAL_SECTIONS: ReadonlySet<BlockPanelSectionId> = new Set<BlockPanelSectionId>(['slot', 'frameStyle', 'placedItems', 'link'])

// What a Focused document leaves out: the slot's authoring, the item's placement and the template's lock.
const FOCUSED_HIDDEN: ReadonlySet<BlockPanelSectionId> = new Set<BlockPanelSectionId>(['slot', 'placement', 'template'])

// A new slot's label is the block's name as Structure shows it, cut to this length.
const SLOT_LABEL_LENGTH = 60

// ###########
// # SUBJECT #
// ###########

/** The leaf whose own fields the panel shows: the selected leaf, or the text block a placed item holds alone. */
export function panelLeafOf(node: FlowNode): BlockNode | null {
   return node.kind === 'block' ? node : loneTextBlockOf(node)
}

/** The node Edit in window opens: a leaf or raw node, or the one leaf or raw node a placed item holds (its text
 *  block, an image frame's image); null for a node with no window. */
export function windowTargetOf(node: FlowNode): NodeId | null {
   const opened = node.kind === 'placed' && node.body.length === 1 ? node.body[0] : node
   return opened.kind === 'block' || opened.kind === 'raw' ? opened.id : null
}

/** A placed item anchored in the flow or on a page template: the two that place and frame themselves. */
function placedItemOf(document: TypstDocument, node: FlowNode): PlacedNode | null {
   if (node.kind !== 'placed') return null
   const location = findNode(document, node.id)
   if (location === null) return null
   return location.region === 'flow' || location.parent.kind === 'masterRegion' ? node : null
}

/** A Repeat, a grid repeating its row, or a table whose row range repeats. */
function hasRepeat(node: FlowNode, leaf: BlockNode | null): boolean {
   if (holdsTemplate(node)) return true
   return leaf !== null && leaf.type === 'table' && (leaf.rowBindings ?? []).some(binding => binding.repeat !== undefined)
}

/** Whether the node, or a node a placed item holds, reads a property from the data (an image, a color). */
function readsFromData(node: FlowNode): boolean {
   const held: readonly FlowNode[] = node.kind === 'placed' ? [node, ...node.body] : [node]
   return held.some(entry => nodeBindings(entry).length > 0)
}

function holdsRules(node: FlowNode): boolean {
   const lone = loneTextBlockOf(node)
   return nodeRuleSites(node).length > 0 || (lone !== null && nodeRuleSites(lone).length > 0)
}

/** The setting that makes a text block a slot: its label starts from the block's name, and in a frame of a set
 *  height its overflow rule starts at Warn, which never changes what prints. */
export function newSlotSetting(document: TypstDocument, leaf: BlockNode, t: T): SlotSetting {
   const label = nodeDisplayName(leaf, t, SLOT_LABEL_LENGTH)
   return slotFrameOf(document, leaf.id) === null ? { label, placeholder: '' } : { label, placeholder: '', overflow: 'warn' }
}

// ##########
// # FILLED #
// ##########

/** What filling a page template allows on `nodeId`: a page item holding one node is filled through it. */
export function filledContentOf(document: TypstDocument, nodeId: NodeId): FilledContent {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return { text: null, image: null }
   const itemId = movableTargetOf(document, nodeId)
   const item = itemId === null ? undefined : findNode(document, itemId)?.node
   const inner = item?.kind === 'placed' && item.id === nodeId && item.body.length === 1 ? item.body[0] : node
   const text = isSlotEligible(inner) && canEditContent(document, inner.id, 'content') ? inner : null
   const framed = item?.kind === 'placed' && isImageFrame(item) ? item.body[0] : null
   const image = framed?.kind === 'block' ? framed : inner.kind === 'block' && inner.type === 'image' ? inner : null
   return { text, image }
}

// ############
// # SECTIONS #
// ############

/** Whether the node holds a value the Data section shows: never on a page break, a table of contents or
 *  a page number; on any other node of a data document, or holding a repeat, rules or a property read from the data, stale ones included;
 *  always on a Repeat, whose array is chosen there. */
export function showsDataSection(node: FlowNode, hasFields: boolean): boolean {
   if (node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return false
   return hasFields || hasRepeat(node, panelLeafOf(node)) || holdsRules(node) || readsFromData(node)
}

/** Whether the Content section has something for the node: a text block's text where it is not typed on the page, a
 *  callout's color, a title where it is not typed on the page, an image's picture, an image's and a table's
 *  caption, a page number's style, a table of contents' title and levels. Any other leaf edited in its window has
 *  none. */
function hasContent(document: TypstDocument, node: FlowNode, leaf: BlockNode | null, mode: CanvasMode): boolean {
   if (node.kind === 'title') return !isTypableNode(document, node.id, mode)
   if (node.kind === 'pageNumber' || node.kind === 'contents') return true
   if (leaf !== null) return leaf.type === 'image' || leaf.type === 'table' || leaf.type === 'callout' || (isSlotEligible(leaf) && !isTypableNode(document, leaf.id, mode))
   const item = placedItemOf(document, node)
   return item !== null && isImageFrame(item)
}

function columnsChanged(node: FlowNode, leaf: BlockNode | null): boolean {
   if (node.kind === 'grid') {
      return node.columnGap !== undefined || node.verticalAlign !== undefined || (node.repeat !== undefined && (node.rowGap !== undefined || node.splitRows === true))
   }
   if (node.kind === 'repeat') return node.columns !== undefined || node.gap !== undefined
   if (leaf === null) return false
   return (leaf.columnAlign ?? []).some(align => align !== 'left') || leaf.columnWidths !== undefined
}

function rowsLinesChanged(leaf: BlockNode): boolean {
   return leaf.headerRow === false || leaf.headerRepeat === false || leaf.lines !== undefined
}

function layoutChanged(node: BlockNode | TitleNode | ContentsNode): boolean {
   return node.blockWidth !== undefined || node.align !== undefined || node.spaceAbovePt !== undefined
      || node.spaceBelowPt !== undefined || (node.kind !== 'contents' && (node.keepWithNext === true || node.keepTogether === true))
      || (node.kind === 'block' && node.imageHeight !== undefined)
}

/** The node whose text takes a look of its own: the title, or a text block. */
export function textSubjectOf(node: FlowNode): BlockNode | TitleNode | null {
   if (node.kind === 'title') return node
   const leaf = panelLeafOf(node)
   return leaf !== null && JUSTIFIABLE_LEAF_TYPES.has(leaf.type) ? leaf : null
}

function frameChanged(document: TypstDocument, node: FlowNode, item: PlacedNode | null, leaf: BlockNode | null): boolean {
   const cell = cellOfNode(document, node.id)?.cell
   if (cell !== undefined && (cell.align !== undefined || cell.verticalAlign !== undefined || cell.fill !== undefined || cell.from !== undefined)) return true
   if (leaf?.type === 'image' && leaf.fit !== undefined) return true
   if (item === null) return false
   const image = isImageFrame(item) ? item.body[0] : null
   return item.rotation !== undefined || item.contentAlign !== undefined || (image?.kind === 'block' && image.fit !== undefined)
}

/** The page template fields a template node has: the lock of the item around it, and the pages its list prints on
 *  while it is the list's own node (or the item holding it). */
export function templateFieldsOf(document: TypstDocument, nodeId: NodeId): { lockOf: PlacedNode | null; showsOn: boolean } {
   const entry = templateEntryOf(document, nodeId)
   if (entry === null) return { lockOf: null, showsOn: false }
   const itemId = movableTargetOf(document, nodeId)
   const item = itemId === null ? undefined : findNode(document, itemId)?.node
   return {
      lockOf:  item?.kind === 'placed' ? item : null,
      showsOn: entry.nodeId === nodeId || entry.nodeId === itemId,
   }
}

/** Whether "Place an item here" can anchor a new placed item to the node: a node of the main flow's top level, or of
 *  a Repeat's template, where the item joins the template and is drawn in every copy. */
export function canPlaceItemAt(document: TypstDocument, node: FlowNode): boolean {
   if (node.kind === 'placed' || node.kind === 'pageNumber' || node.kind === 'break') return false
   const location = findNode(document, node.id)
   if (location === null) return false
   if (location.parent.kind === 'flow') return true
   return location.parent.kind === 'body' && findNode(document, location.parent.nodeId)?.node.kind === 'repeat'
}

/** The sections the panel shows for `nodeId`, in the panel's order, each with its use and its changed mark. */
export function blockPanelSections(document: TypstDocument, nodeId: NodeId, context: BlockPanelContext): BlockPanelSection[] {
   const location = findNode(document, nodeId)
   if (location === null) return []
   const { node } = location
   if (context.isFilled) {
      const filled = filledContentOf(document, nodeId)
      const text = filled.text !== null && !isTypableNode(document, filled.text.id, context.mode)
      return text || filled.image !== null ? [{ id: 'content', used: true, changed: false }] : []
   }

   const leaf = panelLeafOf(node)
   const item = placedItemOf(document, node)
   const imageFrame = leaf?.type === 'image' ? imageFrameHolding(document, leaf.id) : null
   const isTable = leaf?.type === 'table'
   const template = location.region === 'flow' ? null : templateFieldsOf(document, nodeId)
   const anchored = node.kind === 'placed' || node.kind === 'pageNumber' ? 0 : anchoredRunOf(document, nodeId).length

   const sections: BlockPanelSection[] = []
   const hidden = densityOf(document) === 'focused' ? FOCUSED_HIDDEN : null
   const add = (id: BlockPanelSectionId, changed: boolean, used = true): void => {
      if (hidden === null || !hidden.has(id)) sections.push({ id, used, changed })
   }

   if (hasContent(document, node, leaf, context.mode)) add('content', node.kind === 'contents' && (node.title !== undefined || node.levels !== undefined))
   // Inside a repeat's template no slot can be made: the section stays only to take an existing one off.
   if (leaf !== null && isSlotEligible(leaf) && (leaf.slot !== undefined || canBeSlot(document, leaf.id))) {
      add('slot', leaf.slot?.overflow !== undefined, leaf.slot !== undefined)
   }
   if (isTable || node.kind === 'grid' || node.kind === 'repeat') add('columns', columnsChanged(node, leaf))
   if (isTable && leaf !== null) add('rowsLines', rowsLinesChanged(leaf))
   const textSubject = textSubjectOf(node)
   if (textSubject !== null) add('text', textSubject.color !== undefined || textSubject.from?.color !== undefined)
   if (leaf?.type === 'hr') add('divider', isDividerChanged(leaf.divider))
   if (leaf !== null && imageFrame === null) add('layout', layoutChanged(leaf))
   if (node.kind === 'title' || node.kind === 'contents') add('layout', layoutChanged(node))
   if (node.kind === 'repeat') add('layout', node.spaceAbovePt !== undefined || node.spaceBelowPt !== undefined)
   if (item?.shape !== undefined) add('shape', false)
   if (item !== null) add('placement', item.layer !== undefined)
   const isLine = item?.shape?.kind === 'line'
   if (!isLine && (item !== null || imageFrame !== null || cellOfNode(document, nodeId) !== null)) add('frame', frameChanged(document, node, item, leaf))
   // A fill or a border read from the data is a frame style in use, whatever the item stores itself.
   if (item !== null && item.shape === undefined) add('frameStyle', item.frame !== undefined || item.from !== undefined, item.frame !== undefined || item.from !== undefined)
   if (template !== null && (template.lockOf !== null || template.showsOn)) {
      const entry = templateEntryOf(document, nodeId)
      add('template', template.lockOf?.lock !== undefined || (template.showsOn && entry?.showsOn !== 'every'))
   }
   // A repeat is what a Repeat is: only its rules mark its Data as changed. A property read from the data marks it
   // too, though its control sits beside the value it falls back to.
   if (showsDataSection(node, context.hasFields)) add('data', holdsRules(node) || readsFromData(node) || (!holdsTemplate(node) && hasRepeat(node, leaf)))
   if (anchored > 0 || canPlaceItemAt(document, node)) add('placedItems', false, anchored > 0)
   if (leaf !== null) add('link', leaf.handle !== undefined, leaf.handle !== undefined)
   return sections
}
