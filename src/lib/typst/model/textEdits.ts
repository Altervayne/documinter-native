/*
 * Positional text edits: one splice (offset, deleted length, inserted text) in one text field of one node.
 * Offsets are UTF-16 code units into the field's flattened text, the unit the model and the source map's
 * model side use, so a click resolved against an older compile can be rebased through the edits recorded
 * since. Inserted text takes the marks of the character before it (the first run's at offset 0).
 */

// -- Utils Imports --
import { findNode } from './nodeIndex'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { InlineContent, InlineRun, ListItem } from '../../../types'
import type { FlowNode, NodeId, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Which text inside a node. */
export type TextFieldRef =
   | { kind: 'richText' }
   | { kind: 'caption' }
   | { kind: 'slot' }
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

// ##################
// # INLINE CONTENT #
// ##################

function sameMarks(first: InlineRun, second: InlineRun): boolean {
   return !!first.bold          === !!second.bold
       && !!first.italic        === !!second.italic
       && !!first.underline     === !!second.underline
       && !!first.strikethrough === !!second.strikethrough
       && (first.link      ?? '') === (second.link      ?? '')
       && (first.color     ?? '') === (second.color     ?? '')
       && (first.highlight ?? '') === (second.highlight ?? '')
}

function contentLength(content: InlineContent): number {
   return content.reduce((total, run) => total + run.text.length, 0)
}

/** The runs covering [start, end), cut at the range edges. */
function sliceContent(content: InlineContent, start: number, end: number): InlineRun[] {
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
function runBefore(content: InlineContent, offset: number): InlineRun | undefined {
   let runStart = 0
   for (const run of content) {
      const runEnd = runStart + run.text.length
      if (offset > runStart && offset <= runEnd) return run
      runStart = runEnd
   }
   return content[0]
}

function mergeAdjacent(runs: readonly InlineRun[]): InlineRun[] {
   const merged: InlineRun[] = []
   for (const run of runs) {
      if (run.text.length === 0) continue
      const last = merged[merged.length - 1]
      if (last !== undefined && sameMarks(last, run)) merged[merged.length - 1] = { ...last, text: last.text + run.text }
      else merged.push(run)
   }
   return merged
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
   const template = runBefore(content, offset)
   const inserted: InlineRun[] = insert.length === 0 ? [] : [{ ...template, text: insert }]
   return mergeAdjacent([
      ...sliceContent(content, 0, offset),
      ...inserted,
      ...sliceContent(content, offset + deleteLength, contentLength(content)),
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

/** The node with the splice applied to one of its text fields, the node itself for a no-op, or null when the
 *  field does not exist on it or the range is out of bounds. */
function spliceNodeField(node: FlowNode, field: TextFieldRef, splice: TextSplice): FlowNode | null {
   if (field.kind === 'title') {
      if (node.kind !== 'title') return null
      const text = spliceString(node.text, splice)
      return text === null ? null : text === node.text ? node : { ...node, text }
   }
   if (field.kind === 'slot') {
      if (node.kind !== 'slot') return null
      const richText = spliceInlineContent(node.richText, splice)
      return richText === null ? null : richText === node.richText ? node : { ...node, richText }
   }
   if (node.kind !== 'block') return null
   switch (field.kind) {
      case 'richText': {
         const current = node.richText ?? []
         const richText = spliceInlineContent(current, splice)
         return richText === null ? null : richText === current ? node : { ...node, richText }
      }
      case 'caption': {
         const current = node.caption ?? ''
         const caption = spliceString(current, splice)
         return caption === null ? null : caption === current ? node : { ...node, caption }
      }
      case 'listItem': {
         let noOp = false
         const items = updateListItem(node.items ?? [], field.itemId, item => {
            const current = item.richText ?? []
            const richText = spliceInlineContent(current, splice)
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
         const header = spliceInlineContent(current, splice)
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
         const cell = spliceInlineContent(current, splice)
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

// #############
// # OPERATION #
// #############

/** Applies one positional text edit. Refused (input returned, nothing touched) when the node or field does
 *  not exist or the range falls outside the text. */
export function editText(document: TypstDocument, edit: TextEdit): OperationResult {
   const location = findNode(document, edit.nodeId)
   if (location === null) return { document, touched: [] }
   const next = spliceNodeField(location.node, edit.field, edit.splice)
   if (next === null || next === location.node) return { document, touched: [] }
   return { document: updateNodeById(document, edit.nodeId, () => next), touched: [edit.nodeId] }
}

/** Where a UTF-16 position in the same field lands after an edit: before the edit it stays, inside the
 *  deleted range it moves to the edit's start, after it it shifts by the length difference. */
export function rebaseOffset(position: number, splice: TextSplice): number {
   if (position <= splice.offset) return position
   if (position < splice.offset + splice.deleteLength) return splice.offset
   return position - splice.deleteLength + splice.insert.length
}
