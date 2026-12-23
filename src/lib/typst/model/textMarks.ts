/*
 * Bold, italic, color and links on text typed on the page. A toggle over a range turns the mark on when some of its text lacks it,
 * else off, and leaves every chip as it is: a chip keeps the marks it prints its value with. With a collapsed caret
 * nothing in the model changes; the mark is held as pending, for the text typed next at the caret, and only while it
 * differs from what that text would take anyway (the marks of the character before the caret). A link is set or
 * cleared over a range of text, never on a chip.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { contentLength, editRichText, richTextOf, runBefore, sliceContent, type TextFieldRef } from './textEdits'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { NodeId, OperationResult, StyleColor, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export type TextMark = 'bold' | 'italic'

/** A link's text in a field: where it starts and ends and where it points. */
export interface LinkExtent {
   start: number
   end:   number
   href:  string
}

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

/** A link is an address with a scheme, a page anchor or a path; anything else is read as a web address. */
const HAS_TARGET_SCHEME = /^([a-z][a-z0-9+.-]*:|#|\/)/i

// ##############
// # PUBLIC API #
// ##############

/** The address a link editor's text stands for: trimmed, a web address given bare takes https://. Null when blank or
 *  holding a space, which no address does. */
export function linkTargetOf(input: string): string | null {
   const trimmed = input.trim()
   if (trimmed === '' || /\s/.test(trimmed)) return null
   return HAS_TARGET_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** Whether [start, end) holds text a link can take: some character that is not a chip. */
export function isLinkableRange(content: InlineContent, start: number, end: number): boolean {
   return isValidRange(content, start, end) && !sliceContent(content, start, end).every(isChip)
}

/** The address of the first link in the text of [start, end), or null when none of it is linked. */
export function linkInRange(content: InlineContent, start: number, end: number): string | null {
   if (!isValidRange(content, start, end)) return null
   return sliceContent(content, start, end).find(run => !isChip(run) && run.link !== undefined)?.link ?? null
}

/** The link the caret stands in or at the end of, widened over the neighbouring runs that point to the same address
 *  (a link with a bold word is several runs); null when the character before `offset` is not linked text. */
export function linkExtentAt(content: InlineContent, offset: number): LinkExtent | null {
   const spans: { run: InlineRun; start: number; end: number }[] = []
   let runStart = 0
   for (const run of content) {
      spans.push({ run, start: runStart, end: runStart + run.text.length })
      runStart += run.text.length
   }
   const isLinked = (index: number, href: string): boolean => !isChip(spans[index].run) && spans[index].run.link === href
   const hit = spans.findIndex(span => !isChip(span.run) && span.run.link !== undefined && offset > span.start && offset <= span.end)
   if (hit < 0) return null
   const href = spans[hit].run.link as string
   let first = hit
   let last = hit
   while (first > 0 && isLinked(first - 1, href)) first -= 1
   while (last < spans.length - 1 && isLinked(last + 1, href)) last += 1
   return { start: spans[first].start, end: spans[last].end, href }
}

/** Links the text of [start, end) to `href`, or clears its links when `href` is null. Chips stay as they are. Refused
 *  on the title, a plain-text field, an empty range, a range outside the text and a range holding only chips. */
export function setTextLink(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, start: number, end: number, href: string | null): OperationResult {
   return editRichText(document, nodeId, field, content => {
      if (!isLinkableRange(content, start, end)) return null
      const inside = sliceContent(content, start, end).map(run => {
         if (isChip(run) || run.link === (href ?? undefined)) return run
         const { link: _previous, ...rest } = run
         return href === null ? rest : { ...rest, link: href }
      })
      return mergeRuns([...sliceContent(content, 0, start), ...inside, ...sliceContent(content, end, contentLength(content))])
   })
}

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

/** The color all of the text of [start, end) that is not a chip has, null where it has none or they differ. */
export function colorThroughout(content: InlineContent, start: number, end: number): StyleColor | null {
   if (!isValidRange(content, start, end)) return null
   const colors = new Set(sliceContent(content, start, end).filter(run => !isChip(run)).map(run => run.color))
   return colors.size === 1 ? [...colors][0] ?? null : null
}

/** Colors the text of [start, end), or takes its color off when `color` is null. Chips stay as they are. Refused on an
 *  empty range, a range outside the text, a plain-text field, and a range that already is as asked. */
export function setTextColor(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, start: number, end: number, color: StyleColor | null): OperationResult {
   return editRichText(document, nodeId, field, content => {
      if (!isValidRange(content, start, end)) return null
      const wanted = color ?? undefined
      const selected = sliceContent(content, start, end)
      if (selected.every(run => isChip(run) || run.color === wanted)) return null
      const inside = selected.map(run => {
         if (isChip(run)) return run
         const { color: _previous, ...rest } = run
         return color === null ? rest : { ...rest, color }
      })
      return mergeRuns([...sliceContent(content, 0, start), ...inside, ...sliceContent(content, end, contentLength(content))])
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
