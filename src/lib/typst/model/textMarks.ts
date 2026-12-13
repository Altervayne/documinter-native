/*
 * Bold and italic on text typed on the page. A toggle over a range turns the mark on when some of its text lacks it,
 * else off, and leaves every chip as it is: a chip keeps the marks it prints its value with. With a collapsed caret
 * nothing in the model changes; the mark is held as pending, for the text typed next at the caret, and only while it
 * differs from what that text would take anyway (the marks of the character before the caret).
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { contentLength, editRichText, richTextOf, runBefore, sliceContent, type TextFieldRef } from './textEdits'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { NodeId, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export type TextMark = 'bold' | 'italic'

/** The marks the text typed next at a collapsed caret takes, each only where it differs from the caret's own. */
export type PendingMarks = Partial<Record<TextMark, boolean>>

// ###########
// # HELPERS #
// ###########

function isChip(run: InlineRun): boolean {
   return run.field !== undefined
}

function withMark(run: InlineRun, mark: TextMark, isOn: boolean): InlineRun {
   if (!!run[mark] === isOn) return run
   const next: InlineRun = { ...run }
   if (isOn) next[mark] = true
   else delete next[mark]
   return next
}

function isValidRange(content: InlineContent, start: number, end: number): boolean {
   return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= contentLength(content) && start < end
}

/** The content with [start, end) set to each mark's value, chips left alone. Null for a range outside it. */
function markRange(content: InlineContent, start: number, end: number, marks: PendingMarks): InlineContent | null {
   if (!isValidRange(content, start, end)) return null
   const entries = Object.entries(marks) as [TextMark, boolean][]
   const inside = sliceContent(content, start, end).map(run => (isChip(run) ? run : entries.reduce((marked, [mark, isOn]) => withMark(marked, mark, isOn), run)))
   return mergeRuns([...sliceContent(content, 0, start), ...inside, ...sliceContent(content, end, contentLength(content))])
}

// ##############
// # PUBLIC API #
// ##############

/** Whether every character of [start, end) that is not a chip carries the mark; false when only chips sit there. */
export function hasMarkThroughout(content: InlineContent, start: number, end: number, mark: TextMark): boolean {
   if (!isValidRange(content, start, end)) return false
   const text = sliceContent(content, start, end).filter(run => !isChip(run))
   return text.length > 0 && text.every(run => run[mark] === true)
}

/** Toggles a mark over [start, end) of a rich text field: on when some text there lacks it, else off. Refused on an
 *  empty range, a range outside the text, a plain-text field, and a range holding only chips. */
export function toggleTextMark(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, start: number, end: number, mark: TextMark): OperationResult {
   return editRichText(document, nodeId, field, content => {
      if (!isValidRange(content, start, end) || sliceContent(content, start, end).every(isChip)) return null
      return markRange(content, start, end, { [mark]: !hasMarkThroughout(content, start, end, mark) })
   })
}

/** Sets the pending marks on [start, end) of a rich text field, the text a collapsed caret just typed. */
export function applyPendingMarks(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, start: number, end: number, marks: PendingMarks): OperationResult {
   return editRichText(document, nodeId, field, content => markRange(content, start, end, marks))
}

/** Whether text typed at `offset` takes the mark by itself, from the character before it. */
export function caretHasMark(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, offset: number, mark: TextMark): boolean {
   const content = richTextOf(document, nodeId, field)
   return content !== null && runBefore(content, offset)?.[mark] === true
}

/** The pending marks after a toggle at a collapsed caret whose own text has the mark or not; undefined when nothing
 *  stays pending. */
export function togglePendingMark(pending: PendingMarks | undefined, mark: TextMark, caretHas: boolean): PendingMarks | undefined {
   const isOn = !(pending?.[mark] ?? caretHas)
   const next: PendingMarks = { ...pending }
   if (isOn === caretHas) delete next[mark]
   else next[mark] = isOn
   return Object.keys(next).length === 0 ? undefined : next
}
