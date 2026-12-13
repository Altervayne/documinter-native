/*
 * What an input event does to a field typed on the page: each `beforeinput` input type becomes one splice of the
 * field's text and the caret after it, Enter's own command, or nothing. Typed text replaces the selection; a delete
 * takes the selection when there is one, else one code point or one word from the caret, and stops at the field's
 * edges. Pasted and typed text is plain: line ends become one line break and a chip's placeholder character never
 * comes in as text. Also the URL a typed space or Enter closes, which takes a link. Framework free.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../inline'
import { codePointBoundaries, type TextRange } from './textGeometry'

// -- Type Imports --
import type { TextSplice } from './model/textEdits'

// #########
// # TYPES #
// #########

/** The part of an input event the typing reads. */
export interface TypingInputEvent {
   inputType: string
   data:      string | null
}

/** A splice and the caret after it; Enter, whose split is not a splice; or an event that changes nothing. */
export type TypingResult =
   | { kind: 'splice'; splice: TextSplice; caret: number }
   | { kind: 'paragraph' }
   | { kind: 'none' }

/** A URL in a field's text and the address its link opens. */
export interface TypedUrl {
   range: TextRange
   href:  string
}

// #############
// # CONSTANTS #
// #############

const INSERT_TYPES: ReadonlySet<string> = new Set(['insertText', 'insertReplacementText', 'insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromYank'])

// Left to the input itself: a composition's preedit, which reaches the field only once the composition ends.
const COMPOSITION_TYPES: ReadonlySet<string> = new Set(['insertCompositionText', 'deleteCompositionText', 'insertFromComposition'])

const URL_START = /^(?:https?:\/\/\S|www\.\S+\.\S)/i

// Closing punctuation after a URL belongs to the sentence, not to the address.
const URL_TRAILING = /[.,;:!?)\]}'"\u00bb]+$/

// Opening punctuation before a URL.
const URL_LEADING = /^[([{'"\u00ab]+/

// ###########
// # HELPERS #
// ###########

/** The words of a text, a chip a word of its own. */
function wordsOf(text: string): TextRange[] {
   const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
   return [...segmenter.segment(text)]
      .filter(segment => segment.isWordLike === true || segment.segment === FIELD_CHIP_TEXT)
      .map(segment => ({ start: segment.index, end: segment.index + segment.segment.length }))
}

function spliceOf(range: TextRange, insert: string): TypingResult {
   if (range.start === range.end && insert.length === 0) return { kind: 'none' }
   return { kind: 'splice', splice: { offset: range.start, deleteLength: range.end - range.start, insert }, caret: range.start + insert.length }
}

/** The range a delete from a collapsed caret takes; null at the field's edge. */
function deletedRange(inputType: string, text: string, caret: number): TextRange | null {
   switch (inputType) {
      case 'deleteContentBackward': {
         const previous = codePointBoundaries(text).filter(boundary => boundary < caret).at(-1)
         return previous === undefined ? null : { start: previous, end: caret }
      }
      case 'deleteContentForward': {
         const next = codePointBoundaries(text).find(boundary => boundary > caret)
         return next === undefined ? null : { start: caret, end: next }
      }
      case 'deleteWordBackward': {
         if (caret === 0) return null
         const start = wordsOf(text).filter(word => word.start < caret).at(-1)?.start ?? 0
         return { start, end: caret }
      }
      case 'deleteWordForward': {
         if (caret === text.length) return null
         const end = wordsOf(text).find(word => word.end > caret)?.end ?? text.length
         return { start: caret, end }
      }
      default:
         return null
   }
}

// ##############
// # PUBLIC API #
// ##############

/** Text as the field takes it: every line end one line break, no chip placeholder. */
export function plainTypedText(text: string): string {
   return text.replace(/\r\n?/g, '\n').replaceAll(FIELD_CHIP_TEXT, '')
}

/** What an input event does to a field holding `text` with `range` selected; null for an event left to the input
 *  (a composition's preedit). A replacement's own target range, when the input reports one, is `range`. */
export function typingResultOf(event: TypingInputEvent, text: string, range: TextRange): TypingResult | null {
   const { inputType } = event
   if (COMPOSITION_TYPES.has(inputType)) return null
   if (INSERT_TYPES.has(inputType)) return spliceOf(range, plainTypedText(event.data ?? ''))
   if (inputType === 'insertLineBreak') return spliceOf(range, '\n')
   if (inputType === 'insertParagraph') return { kind: 'paragraph' }
   if (!inputType.startsWith('delete')) return { kind: 'none' }
   if (range.start !== range.end) return spliceOf(range, '')
   const deleted = deletedRange(inputType, text, range.start)
   return deleted === null ? { kind: 'none' } : spliceOf(deleted, '')
}

/** The URL ending at `offset` in a field's text (`http://`, `https://` or `www.`), without the punctuation around it;
 *  null when the word before `offset` is not one. */
export function urlEndingAt(text: string, offset: number): TypedUrl | null {
   let start = offset
   while (start > 0 && !/\s/.test(text[start - 1]) && text[start - 1] !== FIELD_CHIP_TEXT) start -= 1
   const word = text.slice(start, offset)
   const leading = URL_LEADING.exec(word)?.[0].length ?? 0
   const url = word.slice(leading).replace(URL_TRAILING, '')
   if (!URL_START.test(url)) return null
   const range = { start: start + leading, end: start + leading + url.length }
   return { range, href: /^www\./i.test(url) ? `https://${url}` : url }
}

/** True when `insert` closes the word before it: it starts with a space or a line break. */
export function closesWord(insert: string): boolean {
   return /^\s/.test(insert)
}

/** Whether a splice starts a new undo step of typed text: it does not continue where the previous one ended
 *  (`previousEnd`, the caret after it, null when there is none: another field, another tab), or it types the first
 *  character of a word after a space or punctuation run. A deletion keeps its step, so a held Backspace is one. */
export function opensTypingStep(previousEnd: number | null, splice: TextSplice, textBefore: string): boolean {
   if (previousEnd === null || previousEnd < splice.offset || previousEnd > splice.offset + splice.deleteLength) return true
   const [first] = splice.insert
   return first !== undefined && !/[\s\p{P}]/u.test(first) && /[\s\p{P}]/u.test(textBefore.charAt(splice.offset - 1))
}
