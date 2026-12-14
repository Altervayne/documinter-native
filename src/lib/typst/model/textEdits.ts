/*
 * Positional text edits: one splice (offset, deleted length, inserted text) in one text field of one node,
 * and the insertion of a data chip at one position. Offsets are UTF-16 code units into the field's
 * flattened text, the unit the model and the source map's model side use, so a click resolved against an
 * older compile can be rebased through the edits recorded since. Inserted text takes the marks of the
 * character before it (the first run's at offset 0), its text range included, never its bound field, nor its link
 * unless the text lands between two of the link's characters, nor the
 * chip's rules: a chip is one unit of text that a splice keeps or deletes whole and that typing next to it
 * never extends. A text range whose last run an edit deletes leaves the node's range table with it.
 */

// -- Utils Imports --
import { fieldChipRun, marksForTypedText, mergeRuns } from '../../inline'
import { canonicalPath } from './dataPath'
import { withAttribution } from './inlineFields'
import { findNode } from './nodeIndex'
import { innermostArray, isChipPath, isPathInScope, repeatSourcesAt } from './pressScope'
import { pruneTextRanges } from './textRanges'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { InlineContent, InlineRun, ListItem } from '../../../types'
import type { DataPath, FlowNode, NodeId, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Which text inside a node. */
export type TextFieldRef =
   | { kind: 'richText' }
   | { kind: 'attribution' }
   | { kind: 'caption' }
   | { kind: 'title' }
   | { kind: 'listItem'; itemId: string }
   | { kind: 'tableHeader'; column: number }
   | { kind: 'tableCell'; row: number; column: number }

export interface TextSplice {
   /** UTF-16 code units into the field's flattened text. */
   offset:       number
   deleteLength: number
   insert:       string
}

/** A recorded text edit: enough to replay it or to rebase a position through it. */
export interface TextEdit {
   nodeId: NodeId
   field:  TextFieldRef
   splice: TextSplice
}

/** Returns null when the edit does not apply, the content itself when it changes nothing. */
export type ContentEdit = (content: InlineContent) => InlineContent | null

/** Returns null when the edit does not apply, the text itself when it changes nothing. A null edit refuses
 *  plain-text fields altogether. */
type StringEdit = ((text: string) => string | null) | null

// ##################
// # INLINE CONTENT #
// ##################

export function contentLength(content: InlineContent): number {
   return content.reduce((total, run) => total + run.text.length, 0)
}

/** The runs covering [start, end), cut at the range edges. */
export function sliceContent(content: InlineContent, start: number, end: number): InlineRun[] {
   const slice: InlineRun[] = []
   let runStart = 0
   for (const run of content) {
      const runEnd = runStart + run.text.length
      const from = Math.max(start, runStart)
      const to = Math.min(end, runEnd)
      if (from < to) slice.push(from === runStart && to === runEnd ? run : { ...run, text: run.text.slice(from - runStart, to - runStart) })
      runStart = runEnd
   }
   return slice
}

/** The run whose marks an insertion at `offset` takes: the run holding the character before it. */
export function runBefore(content: InlineContent, offset: number): InlineRun | undefined {
   let runStart = 0
   for (const run of content) {
      const runEnd = runStart + run.text.length
      if (offset > runStart && offset <= runEnd) return run
      runStart = runEnd
   }
   return content[0]
}

/** The marks typed text takes at `offset`: those of the run before it, except a link, which text takes only from
 *  between two of its characters, never at its start or its end. */
function typedTextMarks(content: InlineContent, offset: number): InlineRun {
   const before = runBefore(content, offset)
   if (before?.link === undefined) return marksForTypedText(before)
   let runStart = 0
   let after: InlineRun | undefined
   for (const run of content) {
      const runEnd = runStart + run.text.length
      if (offset >= runStart && offset < runEnd) {
         after = run
         break
      }
      runStart = runEnd
   }
   const marks = marksForTypedText(before)
   if (offset > 0 && after?.link === before.link) return marks
   delete marks.link
   return marks
}

function isValidSplice(splice: TextSplice, length: number): boolean {
   return Number.isInteger(splice.offset) && Number.isInteger(splice.deleteLength)
      && splice.offset >= 0 && splice.deleteLength >= 0 && splice.offset + splice.deleteLength <= length
}

function isNoOp(splice: TextSplice): boolean {
   return splice.deleteLength === 0 && splice.insert.length === 0
}

/** Applies a splice to inline content, or returns null when the range falls outside it. A no-op splice
 *  returns the content itself. */
export function spliceInlineContent(content: InlineContent, splice: TextSplice): InlineContent | null {
   if (!isValidSplice(splice, contentLength(content))) return null
   if (isNoOp(splice)) return content
   const { offset, deleteLength, insert } = splice
   const inserted: InlineRun[] = insert.length === 0 ? [] : [{ ...typedTextMarks(content, offset), text: insert }]
   return mergeRuns([
      ...sliceContent(content, 0, offset),
      ...inserted,
      ...sliceContent(content, offset + deleteLength, contentLength(content)),
   ])
}

/** Inserts a chip bound to `path` at `offset`, carrying the marks of the character before it. Null when
 *  the offset falls outside the content. */
export function insertChipInContent(content: InlineContent, offset: number, path: DataPath): InlineContent | null {
   if (!Number.isInteger(offset) || offset < 0 || offset > contentLength(content)) return null
   return mergeRuns([
      ...sliceContent(content, 0, offset),
      fieldChipRun(path, marksForTypedText(runBefore(content, offset))),
      ...sliceContent(content, offset, contentLength(content)),
   ])
}

/** Links the text in [start, end) to `href`, leaving a chip and text already linked as they are. Null when the range
 *  is empty or falls outside the content; the content itself when nothing in it takes the link. */
export function linkInlineContent(content: InlineContent, start: number, end: number, href: string): InlineContent | null {
   const length = contentLength(content)
   if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > length || start >= end) return null
   const isKept = (run: InlineRun): boolean => run.link !== undefined || run.field !== undefined
   const inside = sliceContent(content, start, end)
   if (inside.every(isKept)) return content
   return mergeRuns([
      ...sliceContent(content, 0, start),
      ...inside.map(run => (isKept(run) ? run : { ...run, link: href })),
      ...sliceContent(content, end, length),
   ])
}

/** Applies a splice to a plain string, or returns null when the range falls outside it. */
export function spliceString(text: string, splice: TextSplice): string | null {
   if (!isValidSplice(splice, text.length)) return null
   if (isNoOp(splice)) return text
   return text.slice(0, splice.offset) + splice.insert + text.slice(splice.offset + splice.deleteLength)
}

// ##########
// # FIELDS #
// ##########

function updateListItem(items: readonly ListItem[], itemId: string, update: (item: ListItem) => ListItem | null): ListItem[] | null {
   for (let index = 0; index < items.length; index += 1) {
      const item = items[index]
      if (item.id === itemId) {
         const next = update(item)
         if (next === null) return null
         const copy = items.slice()
         copy[index] = next
         return copy
      }
      const children = updateListItem(item.children, itemId, update)
      if (children !== null) {
         const copy = items.slice()
         copy[index] = { ...item, children }
         return copy
      }
   }
   return null
}

/** The node with one of its text fields edited, the node itself for a no-op, or null when the field does
 *  not exist on it or the edit does not apply. */
function editNodeField(node: FlowNode, field: TextFieldRef, editContent: ContentEdit, editString: StringEdit): FlowNode | null {
   if (field.kind === 'title') {
      if (node.kind !== 'title') return null
      const richText = editContent(node.richText)
      return richText === null ? null : richText === node.richText ? node : { ...node, richText }
   }
   if (node.kind !== 'block') return null
   switch (field.kind) {
      case 'richText': {
         const current = node.richText ?? []
         const richText = editContent(current)
         return richText === null ? null : richText === current ? node : { ...node, richText }
      }
      case 'attribution': {
         if (node.type !== 'quote') return null
         const current = node.richAttribution ?? []
         const richAttribution = editContent(current)
         return richAttribution === null ? null : richAttribution === current ? node : withAttribution(node, richAttribution)
      }
      case 'caption': {
         if (editString === null) return null
         const current = node.caption ?? ''
         const caption = editString(current)
         return caption === null ? null : caption === current ? node : { ...node, caption }
      }
      case 'listItem': {
         let noOp = false
         const items = updateListItem(node.items ?? [], field.itemId, item => {
            const current = item.richText ?? []
            const richText = editContent(current)
            if (richText === null) return null
            if (richText === current) noOp = true
            return { ...item, richText }
         })
         return items === null ? null : noOp ? node : { ...node, items }
      }
      case 'tableHeader': {
         const headers = node.richHeaders ?? []
         const current = headers[field.column]
         if (current === undefined) return null
         const header = editContent(current)
         if (header === null) return null
         if (header === current) return node
         const richHeaders = headers.slice()
         richHeaders[field.column] = header
         return { ...node, richHeaders }
      }
      case 'tableCell': {
         const rows = node.richRows ?? []
         const current = rows[field.row]?.[field.column]
         if (current === undefined) return null
         const cell = editContent(current)
         if (cell === null) return null
         if (cell === current) return node
         const row = rows[field.row].slice()
         row[field.column] = cell
         const richRows = rows.slice()
         richRows[field.row] = row
         return { ...node, richRows }
      }
   }
}

function applyNodeEdit(document: TypstDocument, nodeId: NodeId, edit: (node: FlowNode) => FlowNode | null): OperationResult {
   const location = findNode(document, nodeId)
   if (location === null) return { document, touched: [] }
   const edited = edit(location.node)
   if (edited === null || edited === location.node) return { document, touched: [] }
   const next = pruneTextRanges(edited)
   return { document: updateNodeById(document, nodeId, () => next), touched: [nodeId] }
}

// ##############
// # OPERATIONS #
// ##############

/** Applies one positional text edit. Refused (input returned, nothing touched) when the node or field does
 *  not exist or the range falls outside the text. */
export function editText(document: TypstDocument, edit: TextEdit): OperationResult {
   // The title is one line: a line end typed or pasted into it becomes a space, so offsets stay as typed.
   const splice = edit.field.kind === 'title' ? { ...edit.splice, insert: edit.splice.insert.replace(/\r\n|[\r\n]/g, ' ') } : edit.splice
   return applyNodeEdit(document, edit.nodeId, node => editNodeField(
      node, edit.field,
      content => spliceInlineContent(content, splice),
      text => spliceString(text, splice),
   ))
}

/** Inserts a chip bound to `path` into a rich text field at a UTF-16 position. Refused when the field is
 *  plain text (a caption), when no declared field prints at `path`, or when the path reads an array item
 *  where no row repeats over that array. */
export function insertFieldChip(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, offset: number, given: DataPath): OperationResult {
   const path = canonicalPath(document.press?.fields ?? [], given)
   if (!isChipPath(document.press, path) || !isPathInScope(path, innermostArray(repeatSourcesAt(document, nodeId, field)))) return { document, touched: [] }
   return applyNodeEdit(document, nodeId, node => editNodeField(node, field, content => insertChipInContent(content, offset, path), null))
}

/** Applies `editContent` to a rich text field. Refused on a plain-text field (a caption), the title (it carries no
 *  marks), a missing field, or an edit that returns null; an edit returning the content itself changes nothing. */
export function editRichText(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, editContent: ContentEdit): OperationResult {
   if (field.kind === 'title') return { document, touched: [] }
   return applyNodeEdit(document, nodeId, node => editNodeField(node, field, editContent, null))
}

/** The runs of a rich text field, or null when the node lacks it or it is plain text. */
export function richTextOf(document: TypstDocument, nodeId: NodeId, field: TextFieldRef): InlineContent | null {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return null
   let found: InlineContent | null = null
   editNodeField(node, field, content => {
      found = content
      return content
   }, null)
   return found
}

/** Links [start, end) of a rich text field to `href`. Refused on a plain-text field (a caption), the title and a
 *  range outside the text; a range already linked changes nothing. */
export function linkText(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, start: number, end: number, href: string): OperationResult {
   if (field.kind === 'title') return { document, touched: [] }
   return applyNodeEdit(document, nodeId, node => editNodeField(node, field, content => linkInlineContent(content, start, end, href), null))
}

/** Where a UTF-16 position in the same field lands after an edit: before the edit it stays, inside the
 *  deleted range it moves to the edit's start, after it it shifts by the length difference. */
export function rebaseOffset(position: number, splice: TextSplice): number {
   if (position <= splice.offset) return position
   if (position < splice.offset + splice.deleteLength) return splice.offset
   return position - splice.deleteLength + splice.insert.length
}
