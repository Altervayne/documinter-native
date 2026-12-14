/*
 * Enter, Backspace and Delete across the text fields typed on the page: a field split in two at the caret, and a
 * field joined with the one before or after it in the same container. A split keeps the block's kind and settings
 * on both halves, except where Enter leaves the block (the end of a heading, an empty list item, the empty last line
 * of a callout or a quote, a quote's source); a slot, a table cell and a callout or quote passage take a line break
 * instead. A join keeps the earlier field's block and kind, the later field's runs (marks, chips, text ranges)
 * carried after the seam, a range whose id the earlier block already holds under a fresh one; the placed items
 * anchored to a block that goes move to the block it joined. A join does nothing at a slot's or a cell's edge, and
 * selects the block that would go instead
 * when it carries rules, a data binding or a quote's source. A quote's source never joins its passage: the caret steps
 * across, and an empty source goes. Ids come from the caller, so an operation that runs again mints the same nodes.
 * Framework free.
 */

// -- Utils Imports --
import { mergeRuns, splitInlineContent } from '../../inline'
import { insertListItemAfter, mutateListItem, unindentListItem } from '../../listItemTree'
import { isCellField, isTypableNode } from '../typableFields'
import { withAttribution } from './inlineFields'
import { findNode, isIdInUse } from './nodeIndex'
import { anchoredIndicesIn, canAnchor } from './placedAnchors'
import { isSlot } from './slotSetting'
import { editText, spliceInlineContent, type TextFieldRef } from './textEdits'
import { pruneTextRanges, textRangesOf, withTextRanges } from './textRanges'
import { resolveParent, updateNodeById, updateParentList } from './treeUpdate'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../../types'
import type { CanvasMode } from '../editPermissions'
import type { TextRange } from './ruleTypes'
import type { BlockNode, FlowNode, NodeId, OperationResult, ParentRef, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** A text field of a node. */
export interface FieldAt {
   nodeId: NodeId
   field:  TextFieldRef
}

/** A caret in a text field. */
export interface TextSpot extends FieldAt {
   offset: number
}

/** The selection Enter replaces: [start, end) of one field, collapsed for a plain caret. */
export interface SplitRange extends FieldAt {
   start: number
   end:   number
}

/** The ids a split may mint: a new block, the second half of a list cut in two, a new list item. */
export interface SplitIds {
   node: NodeId
   list: NodeId
   item: string
}

/** A structural edit and where the caret goes after it. */
export interface StructureEdit {
   result: OperationResult
   caret:  TextSpot
}

/** What a Backspace at a field's start or a Delete at its end does: a join, the selection of a neighbour that holds
 *  no typed text (deleted by a second press), the selection of the block a join may not take (selected only), a caret
 *  step to another field with nothing edited, or nothing. */
export type JoinOutcome =
   | { kind: 'joined'; edit: StructureEdit }
   | { kind: 'neighbour'; nodeId: NodeId }
   | { kind: 'refused'; nodeId: NodeId }
   | { kind: 'caret'; caret: TextSpot }
   | { kind: 'none' }

// #############
// # CONSTANTS #
// #############

const HEADING_TYPES: ReadonlySet<string> = new Set(['h2', 'h3', 'h4'])

const NOTHING: JoinOutcome = { kind: 'none' }

// ###########
// # CONTENT #
// ###########

function lengthOf(content: InlineContent): number {
   return content.reduce((total, run) => total + run.text.length, 0)
}

function textOf(content: InlineContent): string {
   return content.map(run => run.text).join('')
}

function isList(node: BlockNode): boolean {
   return node.type === 'list' || node.type === 'checklist'
}

/** Every item of a list, depth first, as they print. */
function itemsInOrder(items: readonly ListItem[]): ListItem[] {
   return items.flatMap(item => [item, ...itemsInOrder(item.children)])
}

function itemOf(node: BlockNode, itemId: string): ListItem | null {
   return itemsInOrder(node.items ?? []).find(item => item.id === itemId) ?? null
}

/** The list holding the item and the item's index in it. */
function siblingsOf(items: readonly ListItem[], itemId: string): { siblings: readonly ListItem[]; index: number } | null {
   const index = items.findIndex(item => item.id === itemId)
   if (index !== -1) return { siblings: items, index }
   for (const item of items) {
      const found = siblingsOf(item.children, itemId)
      if (found !== null) return found
   }
   return null
}

function contentOf(node: BlockNode, field: TextFieldRef): InlineContent | null {
   switch (field.kind) {
      case 'richText':    return node.richText ?? []
      case 'attribution': return node.type === 'quote' ? node.richAttribution ?? [] : null
      case 'listItem': {
         const item = isList(node) ? itemOf(node, field.itemId) : null
         return item === null ? null : item.richText ?? []
      }
      case 'tableHeader': return node.richHeaders?.[field.column] ?? null
      case 'tableCell':   return node.richRows?.[field.row]?.[field.column] ?? null
      default:            return null
   }
}

function withContent(node: BlockNode, field: TextFieldRef, content: InlineContent): BlockNode {
   switch (field.kind) {
      case 'attribution': return withAttribution(node, content)
      case 'listItem':    return { ...node, items: mutateListItem(node.items ?? [], field.itemId, item => ({ ...item, richText: content })) }
      default:            return { ...node, richText: content }
   }
}

function prunedLeaf(node: BlockNode): BlockNode {
   return pruneTextRanges(node) as BlockNode
}

/** A block of the same kind and settings holding other text: its anchor handle stays with the original. */
function sameKindCopy(node: BlockNode, id: NodeId, content: InlineContent): BlockNode {
   const { handle: _handle, ...settings } = node
   return prunedLeaf({ ...settings, id, richText: content })
}

function emptyParagraph(id: NodeId): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [] }
}

// ##########
// # PLACES #
// ##########

function blockAt(document: TypstDocument, nodeId: NodeId): { node: BlockNode; parent: ParentRef; index: number } | null {
   const location = findNode(document, nodeId)
   if (location === null || location.node.kind !== 'block') return null
   return { node: location.node, parent: location.parent, index: location.index }
}

/** The index a block's group starts at in its list: its anchored items sit right before it. */
function groupStartOf(list: readonly FlowNode[], index: number): number {
   return anchoredIndicesIn(list, index)[0] ?? index
}

/** The list with `nodes` put in place of the node at `index`. */
function replacedAt(document: TypstDocument, parent: ParentRef, index: number, nodes: readonly FlowNode[]): TypstDocument {
   return updateParentList(document, parent, list => [...list.slice(0, index), ...nodes, ...list.slice(index + 1)])
}

function insertedAt(document: TypstDocument, parent: ParentRef, index: number, nodes: readonly FlowNode[]): TypstDocument {
   return updateParentList(document, parent, list => [...list.slice(0, index), ...nodes, ...list.slice(index)])
}

function listOf(document: TypstDocument, parent: ParentRef): readonly FlowNode[] {
   return resolveParent(document, parent)?.list ?? []
}

/** The nearest block before (`step` -1) or after (`step` 1) the node in its list, placed items skipped: they sit over
 *  the page, outside the text's order. */
function neighbourOf(document: TypstDocument, parent: ParentRef, index: number, step: -1 | 1): FlowNode | null {
   const list = listOf(document, parent)
   for (let at = index + step; at >= 0 && at < list.length; at += step) {
      if (list[at].kind !== 'placed') return list[at]
   }
   return null
}

// #########
// # SPLIT #
// #########

function edited(next: TypstDocument, touched: NodeId[], caret: TextSpot): StructureEdit {
   return { result: { document: next, touched }, caret }
}

function lineBreak(document: TypstDocument, range: SplitRange): StructureEdit | null {
   const result = editText(document, { nodeId: range.nodeId, field: range.field, splice: { offset: range.start, deleteLength: range.end - range.start, insert: '\n' } })
   return result.touched.length === 0 ? null : { result, caret: { nodeId: range.nodeId, field: range.field, offset: range.start + 1 } }
}

/** A new paragraph after the block, the block's text otherwise kept: Enter leaving a callout, a quote or a heading. */
function paragraphAfter(document: TypstDocument, node: BlockNode, parent: ParentRef, index: number, id: NodeId): StructureEdit {
   const next = insertedAt(updateNodeById(document, node.id, () => node), parent, index + 1, [emptyParagraph(id)])
   return edited(next, [node.id, id], { nodeId: id, field: { kind: 'richText' }, offset: 0 })
}

/** Enter in a callout or a quote's passage: a line break, except on an empty last line, which goes and leaves the
 *  block for a new paragraph after it. */
function splitPassage(document: TypstDocument, node: BlockNode, parent: ParentRef, index: number, range: SplitRange, content: InlineContent, ids: SplitIds): StructureEdit | null {
   const text = textOf(content)
   const isOnEmptyLastLine = range.start === text.length && (text === '' || text.endsWith('\n'))
   if (!isOnEmptyLastLine) return lineBreak(document, range)
   const kept = text === '' ? content : spliceInlineContent(content, { offset: text.length - 1, deleteLength: 1, insert: '' }) ?? content
   return paragraphAfter(document, prunedLeaf(withContent(node, range.field, kept)), parent, index, ids.node)
}

/** Enter in a paragraph or a heading: the text after the caret goes to a block of the same kind after it; at a
 *  heading's end that block is a paragraph. At the start of a field holding text an empty block goes before it, so
 *  the text keeps its block. */
function splitBlock(document: TypstDocument, node: BlockNode, parent: ParentRef, index: number, range: SplitRange, content: InlineContent, ids: SplitIds): StructureEdit {
   const [head, tail] = splitInlineContent(content, range.start)
   if (tail.length === 0 && HEADING_TYPES.has(node.type)) return paragraphAfter(document, prunedLeaf({ ...node, richText: head }), parent, index, ids.node)
   if (head.length === 0 && tail.length > 0) {
      const before = sameKindCopy(node, ids.node, [])
      const next = insertedAt(updateNodeById(document, node.id, () => prunedLeaf({ ...node, richText: tail })), parent, groupStartOf(listOf(document, parent), index), [before])
      return edited(next, [node.id, ids.node], { nodeId: node.id, field: { kind: 'richText' }, offset: 0 })
   }
   const after = sameKindCopy(node, ids.node, tail)
   const next = insertedAt(updateNodeById(document, node.id, () => prunedLeaf({ ...node, richText: head })), parent, index + 1, [after])
   return edited(next, [node.id, ids.node], { nodeId: ids.node, field: { kind: 'richText' }, offset: 0 })
}

/** Enter on an empty item: one level out, or out of the list at the top level, which cuts the list in two around a
 *  new paragraph. The item's own items open the second half. */
function leaveItem(document: TypstDocument, node: BlockNode, parent: ParentRef, index: number, itemId: string, ids: SplitIds): StructureEdit {
   const items = node.items ?? []
   const rootIndex = items.findIndex(item => item.id === itemId)
   const caret: TextSpot = { nodeId: ids.node, field: { kind: 'richText' }, offset: 0 }
   if (rootIndex === -1) {
      const unindented = unindentListItem(withFollowersAdopted(items, itemId), itemId)
      const next = updateNodeById(document, node.id, () => ({ ...node, items: unindented }))
      return edited(next, [node.id], { nodeId: node.id, field: { kind: 'listItem', itemId }, offset: 0 })
   }
   const before = items.slice(0, rootIndex)
   const after = [...items[rootIndex].children, ...items.slice(rootIndex + 1)]
   const paragraph = emptyParagraph(ids.node)
   if (before.length === 0) {
      const list = listOf(document, parent)
      const kept: FlowNode[] = after.length === 0 ? [] : [prunedLeaf({ ...node, items: after })]
      const withoutList = replacedAt(document, parent, index, kept)
      const next = insertedAt(withoutList, parent, groupStartOf(list, index), [paragraph])
      return edited(next, [node.id, ids.node], caret)
   }
   const second: FlowNode[] = after.length === 0 ? [] : [sameKindListCopy(node, ids.list, after)]
   const next = replacedAt(document, parent, index, [prunedLeaf({ ...node, items: before }), paragraph, ...second])
   return edited(next, [node.id, ids.node, ...second.map(list => list.id)], caret)
}

/** The items with the siblings after `itemId` moved under it, so stepping it out keeps them after it. */
export function withFollowersAdopted(items: ListItem[], itemId: string): ListItem[] {
   const index = items.findIndex(item => item.id === itemId)
   if (index === -1) return items.map(item => ({ ...item, children: withFollowersAdopted(item.children, itemId) }))
   const item = items[index]
   return [...items.slice(0, index), { ...item, children: [...item.children, ...items.slice(index + 1)] }]
}

function sameKindListCopy(node: BlockNode, id: NodeId, items: ListItem[]): BlockNode {
   const { handle: _handle, ...settings } = node
   return prunedLeaf({ ...settings, id, items })
}

/** Enter in a list item: the text after the caret goes to a new item after it, which takes the item's own items; at
 *  the start of an item holding text an empty item goes before it. */
function splitItem(document: TypstDocument, node: BlockNode, range: SplitRange & { field: { kind: 'listItem' } }, content: InlineContent, ids: SplitIds): StructureEdit | null {
   const items = node.items ?? []
   const item = itemOf(node, range.field.itemId)
   const place = siblingsOf(items, range.field.itemId)
   if (item === null || place === null) return null
   const [head, tail] = splitInlineContent(content, range.start)
   if (head.length === 0 && tail.length > 0) {
      const empty: ListItem = { id: ids.item, richText: [], children: [] }
      const previous = place.siblings[place.index - 1]
      const withText = mutateListItem(items, item.id, current => ({ ...current, richText: tail }))
      const nextItems = previous !== undefined
         ? insertListItemAfter(withText, previous.id, empty)
         : insertFirstAmong(withText, item.id, empty)
      const next = updateNodeById(document, node.id, () => prunedLeaf({ ...node, items: nextItems }))
      return edited(next, [node.id], { nodeId: node.id, field: range.field, offset: 0 })
   }
   const { childMarker, children } = item
   const created: ListItem = { id: ids.item, richText: tail, children, ...(childMarker === undefined ? {} : { childMarker }) }
   const shortened = mutateListItem(items, item.id, current => {
      const { childMarker: _marker, ...rest } = current
      return { ...rest, richText: head, children: [] }
   })
   const next = updateNodeById(document, node.id, () => prunedLeaf({ ...node, items: insertListItemAfter(shortened, item.id, created) }))
   return edited(next, [node.id], { nodeId: node.id, field: { kind: 'listItem', itemId: ids.item }, offset: 0 })
}

/** The items with `created` put right before the first item of its level, `itemId`. */
function insertFirstAmong(items: ListItem[], itemId: string, created: ListItem): ListItem[] {
   if (items[0]?.id === itemId) return [created, ...items]
   return items.map(item => ({ ...item, children: insertFirstAmong(item.children, itemId, created) }))
}

/**
 * Enter at a selection or a caret of a field typed on the page: the selection goes, then the field splits there
 * (a heading's end gives a paragraph, a list a new item, an empty item steps out of its list), or takes a line break
 * (a slot, a callout or a quote's passage, `isLineBreak` anywhere). An empty last line of a callout or a quote's
 * passage, and a quote's source, give a paragraph after the block. Null when nothing applies or an id is in use.
 */
export function splitTextField(document: TypstDocument, range: SplitRange, ids: SplitIds, isLineBreak: boolean): StructureEdit | null {
   const place = blockAt(document, range.nodeId)
   if (place === null || range.start < 0 || range.end < range.start) return null
   const { node, parent, index } = place
   const original = contentOf(node, range.field)
   if (original === null || range.end > lengthOf(original)) return null
   if (isLineBreak || isSlot(node) || isCellField(range.field)) return lineBreak(document, range)
   if ([ids.node, ids.list, ids.item].some(id => isIdInUse(document, id))) return null
   const content = spliceInlineContent(original, { offset: range.start, deleteLength: range.end - range.start, insert: '' }) ?? original
   const at: SplitRange = { ...range, end: range.start }
   switch (range.field.kind) {
      case 'attribution':
         return paragraphAfter(document, prunedLeaf(withContent(node, range.field, content)), parent, index, ids.node)
      case 'listItem': {
         const isEmptyItem = lengthOf(original) === 0
         return isEmptyItem
            ? leaveItem(document, node, parent, index, range.field.itemId, ids)
            : splitItem(document, node, { ...at, field: range.field }, content, ids)
      }
      case 'richText':
         if (node.type === 'callout' || node.type === 'quote') return splitPassage(document, node, parent, index, at, content, ids)
         return isList(node) ? null : splitBlock(document, node, parent, index, at, content, ids)
      default:
         return null
   }
}

// ########
// # JOIN #
// ########

function firstFieldOf(node: BlockNode): TextFieldRef | null {
   if (node.type === 'table') return null
   if (!isList(node)) return { kind: 'richText' }
   const first = node.items?.[0]
   return first === undefined ? null : { kind: 'listItem', itemId: first.id }
}

/** The field a join into the block lands in: a list's last item, a quote's source when it has one, else its text. */
function lastFieldOf(node: BlockNode): TextFieldRef | null {
   if (node.type === 'table') return null
   if (isList(node)) {
      const last = itemsInOrder(node.items ?? []).at(-1)
      return last === undefined ? null : { kind: 'listItem', itemId: last.id }
   }
   if (node.type === 'quote' && lengthOf(node.richAttribution ?? []) > 0) return { kind: 'attribution' }
   return { kind: 'richText' }
}

/** The field before (`step` -1) or after (`step` 1) another in the same block, or null at the block's edge. */
function fieldBeside(node: BlockNode, field: TextFieldRef, step: -1 | 1): TextFieldRef | null {
   if (field.kind === 'listItem') {
      const order = itemsInOrder(node.items ?? [])
      const index = order.findIndex(item => item.id === field.itemId)
      const beside = index === -1 ? undefined : order[index + step]
      return beside === undefined ? null : { kind: 'listItem', itemId: beside.id }
   }
   return null
}

/** Backspace at the start of a quote's source, or Delete at the end of its passage before a source holding text: the
 *  caret steps to the passage's end or the source's start, and an empty source goes. Null for any other field. */
function quoteStep(document: TypstDocument, node: BlockNode, field: TextFieldRef, step: -1 | 1): JoinOutcome | null {
   if (node.type !== 'quote') return null
   const sourceLength = lengthOf(node.richAttribution ?? [])
   if (field.kind === 'richText' && step === 1) {
      return sourceLength === 0 ? null : { kind: 'caret', caret: { nodeId: node.id, field: { kind: 'attribution' }, offset: 0 } }
   }
   if (field.kind !== 'attribution' || step === 1) return null
   const caret: TextSpot = { nodeId: node.id, field: { kind: 'richText' }, offset: lengthOf(node.richText ?? []) }
   if (sourceLength > 0 || node.richAttribution === undefined) return { kind: 'caret', caret }
   const next = withAttribution(node, [])
   return { kind: 'joined', edit: edited(updateNodeById(document, node.id, () => next), [node.id], caret) }
}

/** The items without `itemId`; its own items go to the item before it on its level, else take its place. */
function withoutItem(items: readonly ListItem[], itemId: string): ListItem[] {
   const index = items.findIndex(item => item.id === itemId)
   if (index === -1) return items.map(item => ({ ...item, children: withoutItem(item.children, itemId) }))
   const gone = items[index]
   if (index === 0) return [...gone.children, ...items.slice(1)]
   const previous = items[index - 1]
   return [...items.slice(0, index - 1), { ...previous, children: [...previous.children, ...gone.children] }, ...items.slice(index + 1)]
}

function hasBindings(node: BlockNode): boolean {
   return node.rules !== undefined || node.from !== undefined
}

/** The range entries the runs of `content` name, to move from `going` to `keep`, and `content` naming them: an entry
 *  whose id `keep` already holds takes a fresh id. */
function rangesMoving(keep: BlockNode, going: BlockNode, content: InlineContent, newId: () => string): { moving: TextRange[]; content: InlineContent } {
   const named = new Set(content.flatMap(run => (run.range === undefined ? [] : [run.range])))
   const taken = new Set(textRangesOf(keep).map(entry => entry.id))
   const renamed = new Map<string, string>()
   const moving = textRangesOf(going).filter(entry => named.has(entry.id)).map(entry => {
      if (!taken.has(entry.id)) return entry
      const id = newId()
      renamed.set(entry.id, id)
      return { ...entry, id }
   })
   if (renamed.size === 0) return { moving, content }
   return { moving, content: content.map(run => (run.range === undefined || !renamed.has(run.range) ? run : { ...run, range: renamed.get(run.range) })) }
}

/** The list with the block at `goingIndex` gone and the placed items anchored to it moved right before `keepIndex`,
 *  so they anchor to the block kept, their offsets unchanged. Before a heading, which anchors nothing, they stay and
 *  anchor to what follows it. */
function withoutJoinedBlock(list: readonly FlowNode[], keepIndex: number, goingIndex: number): FlowNode[] {
   const anchored = new Set(anchoredIndicesIn(list, goingIndex))
   if (anchored.size === 0 || !canAnchor(list[keepIndex])) return list.filter((_node, index) => index !== goingIndex)
   const moved = list.filter((_node, index) => anchored.has(index))
   const rest = list.filter((_node, index) => index !== goingIndex && !anchored.has(index))
   const at = rest.indexOf(list[keepIndex])
   return [...rest.slice(0, at), ...moved, ...rest.slice(at)]
}

/** Joins `later` into `earlier`, its neighbour in reading order within one container. A block that would go
 *  carrying rules, a data binding or a quote's source refuses by being selected. */
function joinFields(document: TypstDocument, earlier: FieldAt, later: FieldAt, newId: () => string): JoinOutcome {
   const keepPlace = blockAt(document, earlier.nodeId)
   const goingPlace = blockAt(document, later.nodeId)
   if (keepPlace === null || goingPlace === null || isSlot(keepPlace.node) || isSlot(goingPlace.node)) return NOTHING
   const keepContent = contentOf(keepPlace.node, earlier.field)
   const goingContent = contentOf(goingPlace.node, later.field)
   if (keepContent === null || goingContent === null) return NOTHING
   const caret: TextSpot = { ...earlier, offset: lengthOf(keepContent) }
   if (earlier.nodeId === later.nodeId) {
      if (later.field.kind !== 'listItem') return NOTHING
      const node = withContent(keepPlace.node, earlier.field, mergeRuns([...keepContent, ...goingContent]))
      const next = { ...node, items: withoutItem(node.items ?? [], later.field.itemId) }
      return { kind: 'joined', edit: edited(updateNodeById(document, node.id, () => next), [node.id], caret) }
   }
   const going = goingPlace.node
   const remaining = later.field.kind === 'listItem' ? withoutItem(going.items ?? [], later.field.itemId) : []
   const isGoing = remaining.length === 0 || later.field.kind !== 'listItem'
   const hasSource = going.type === 'quote' && lengthOf(going.richAttribution ?? []) > 0
   if (isGoing && (hasSource || hasBindings(going))) return { kind: 'refused', nodeId: going.id }
   const { moving, content } = rangesMoving(keepPlace.node, going, goingContent, newId)
   const withJoined = withContent(keepPlace.node, earlier.field, mergeRuns([...keepContent, ...content]))
   const kept = moving.length === 0 ? withJoined : withTextRanges(withJoined, [...textRangesOf(withJoined), ...moving]) as BlockNode
   const withKept = updateNodeById(document, kept.id, () => kept)
   if (!isGoing) {
      const next = updateNodeById(withKept, going.id, () => prunedLeaf({ ...going, items: remaining }))
      return { kind: 'joined', edit: edited(next, [kept.id, going.id], caret) }
   }
   const next = updateParentList(withKept, goingPlace.parent, list => withoutJoinedBlock(list, keepPlace.index, goingPlace.index))
   return { kind: 'joined', edit: edited(next, [kept.id, going.id], caret) }
}

/** The block beside a field's block, in the direction of `step`, and what a join with it does. */
function joinAcross(document: TypstDocument, at: FieldAt, step: -1 | 1, newId: () => string, mode: CanvasMode): JoinOutcome {
   const place = blockAt(document, at.nodeId)
   if (place === null) return NOTHING
   const beside = neighbourOf(document, place.parent, place.index, step)
   if (beside === null) return NOTHING
   if (beside.kind !== 'block' || !isTypableNode(document, beside.id, mode)) return { kind: 'neighbour', nodeId: beside.id }
   const field = step === -1 ? lastFieldOf(beside) : firstFieldOf(beside)
   if (field === null) return { kind: 'neighbour', nodeId: beside.id }
   const other: FieldAt = { nodeId: beside.id, field }
   return step === -1 ? joinFields(document, other, at, newId) : joinFields(document, at, other, newId)
}

function joinBeside(document: TypstDocument, at: FieldAt, step: -1 | 1, newId: () => string, mode: CanvasMode): JoinOutcome {
   const place = blockAt(document, at.nodeId)
   if (place === null || isSlot(place.node) || isCellField(at.field) || contentOf(place.node, at.field) === null) return NOTHING
   const quote = quoteStep(document, place.node, at.field, step)
   if (quote !== null) return quote
   const inBlock = fieldBeside(place.node, at.field, step)
   if (inBlock === null) return joinAcross(document, at, step, newId, mode)
   const other: FieldAt = { nodeId: at.nodeId, field: inBlock }
   return step === -1 ? joinFields(document, other, at, newId) : joinFields(document, at, other, newId)
}

/** Backspace at the start of a field: the field joins the one before it in its block or its container, never one
 *  across a container's edge (a cell, a placed item, a page template region). `newId` mints the fresh text range ids a
 *  join needs; `mode` is the canvas mode the neighbour must be typable in. */
export function joinWithPrevious(document: TypstDocument, at: FieldAt, newId: () => string, mode: CanvasMode = 'content'): JoinOutcome {
   return joinBeside(document, at, -1, newId, mode)
}

/** Delete at the end of a field: the field after it in its block or its container joins it. */
export function joinWithNext(document: TypstDocument, at: FieldAt, newId: () => string, mode: CanvasMode = 'content'): JoinOutcome {
   return joinBeside(document, at, 1, newId, mode)
}
