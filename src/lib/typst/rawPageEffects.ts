/*
 * What a raw node's page effects read as. A raw source sits inside a block, so Typst refuses a page break and a
 * page set rule there with a message of its own; those messages map to the app's sentences here, and any other
 * message keeps Typst's own words. Also the split of a refused page break out of the source: where a Page break
 * block can stand so the printed page stays what the source meant.
 */

// -- Type Imports --
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

export type RawPageEffect = 'pageBreak' | 'pageSet'

/** Why no Page break block can take a call out of a source: no plain call to take, or code on both sides of it. */
export type PageBreakPlanRefusal = 'noCall' | 'codeOnBothSides'

/** Where a Page break block goes against the raw block, and the source the raw block keeps. `only` replaces the
 *  block: the source held nothing but the call. */
export interface PageBreakSplit {
   placement: 'before' | 'after' | 'only'
   source:    string
}

// #############
// # CONSTANTS #
// #############

// Typst's refusals inside a container, as the compiler words them (pinned by the raw node tests in src-tauri).
const PAGE_BREAK_MESSAGE = 'pagebreaks are not allowed inside of containers'
const PAGE_SET_MESSAGE   = 'page configuration is not allowed inside of containers'

// A page break call with no arguments: the one a Page break block prints the same. A call with arguments (weak,
// to) is not matched, so it is refused with no action.
const PAGE_BREAK_CALL = /#pagebreak\(\s*\)/g

// A comment: block, or line (a `//` after a colon is a link, not a comment).
const COMMENT = /\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g

// ###########
// # HELPERS #
// ###########

/** The page effect Typst's message refuses, null for any other message. */
export function rawPageEffectOf(message: string): RawPageEffect | null {
   if (message.includes(PAGE_BREAK_MESSAGE)) return 'pageBreak'
   if (message.includes(PAGE_SET_MESSAGE)) return 'pageSet'
   return null
}

/** The sentence shown for a raw node's error: the app's own for a page effect, else Typst's message as it is. A
 *  page break held in place only by code on both sides of it asks for that code to move out first. */
export function rawErrorSentence(message: string, t: T, isBlockedByCode = false): string {
   switch (rawPageEffectOf(message)) {
      case 'pageBreak': return isBlockedByCode ? t.typstRawPageBreakCodeAround : t.typstRawPageBreakRefused
      case 'pageSet':   return t.typstRawPageSetRefused
      case null:        return message
   }
}

/** The source with every comment blanked to spaces, so offsets and lines are the source's own. */
function withoutComments(source: string): string {
   return source.replace(COMMENT, comment => comment.replace(/[^\n]/g, ' '))
}

/** The source without the call at `start`; a call alone on its line takes the line with it. */
function cutCall(source: string, start: number, length: number): string {
   const end = start + length
   const lineStart = source.lastIndexOf('\n', start - 1) + 1
   const lineBreak = source.indexOf('\n', end)
   const lineEnd = lineBreak === -1 ? source.length : lineBreak
   const isAlone = source.slice(lineStart, start).trim() === '' && source.slice(end, lineEnd).trim() === ''
   return isAlone
      ? source.slice(0, lineStart) + source.slice(lineBreak === -1 ? lineEnd : lineEnd + 1)
      : source.slice(0, start) + source.slice(end)
}

/** Where a Page break block can stand so the page stays as the source printed it: before the raw block when only
 *  blank text or comments precede the first call, after it when only blank text follows the last, in place of it
 *  when the source is the call alone. Otherwise why none: code sits on both sides, or no plain call is found, so
 *  nothing moves and nothing is offered. Only the one call that qualifies is cut; another is refused on the next
 *  pass. */
export function pageBreakPlanOf(source: string): PageBreakSplit | PageBreakPlanRefusal {
   const masked = withoutComments(source)
   const calls = [...masked.matchAll(PAGE_BREAK_CALL)]
   if (calls.length === 0) return 'noCall'
   const first = calls[0]
   const last = calls[calls.length - 1]
   if (masked.slice(0, first.index).trim() === '') {
      const rest = cutCall(source, first.index, first[0].length)
      return { placement: calls.length === 1 && rest.trim() === '' ? 'only' : 'before', source: rest }
   }
   if (masked.slice(last.index + last[0].length).trim() === '') {
      return { placement: 'after', source: cutCall(source, last.index, last[0].length) }
   }
   return 'codeOnBothSides'
}

/** The split of a refused page break out of the source, null when none is offered. */
export function planPageBreakReplacement(source: string): PageBreakSplit | null {
   const plan = pageBreakPlanOf(source)
   return typeof plan === 'string' ? null : plan
}
