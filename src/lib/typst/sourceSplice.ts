/*
 * The splice a preview compile sends for a source file it sent before: the text between the common prefix and
 * suffix of the old and new text, in UTF-16 units, never splitting a surrogate pair, with a check the native side
 * holds the edited text to (its length and a hash of the text around the edit). The native side computes the same
 * check (typst_preview_session.rs `splice_check`), so a splice applied to any other text is caught.
 */

// #############
// # CONSTANTS #
// #############

/** How many UTF-16 units on each side of an edit the check hashes. */
export const CHECK_WINDOW = 32

const FNV_OFFSET = 0x811c9dc5
const FNV_PRIME = 0x01000193

// #########
// # TYPES #
// #########

/** An edit of a text: the UTF-16 range `start..end` of the old text replaced by `insert`. */
export interface TextSplice {
   start:  number
   end:    number
   insert: string
}

/** A splice as the native side receives it, against the version `base` of the file. */
export interface CheckedSplice extends TextSplice {
   base:   number
   length: number
   check:  number
}

// ###########
// # HELPERS #
// ###########

function isLowSurrogate(unit: number): boolean {
   return unit >= 0xdc00 && unit <= 0xdfff
}

/** FNV-1a over the UTF-16 units `from..to` of a text. */
export function fnv1aUtf16(text: string, from: number, to: number): number {
   let hash = FNV_OFFSET
   for (let index = from; index < to; index += 1) {
      hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME) >>> 0
   }
   return hash
}

// ##############
// # PUBLIC API #
// ##############

/** The splice turning `previous` into `next`. Equal texts give an empty splice at 0. */
export function spliceBetween(previous: string, next: string): TextSplice {
   if (previous === next) return { start: 0, end: 0, insert: '' }
   const shorter = Math.min(previous.length, next.length)
   let prefix = 0
   while (prefix < shorter && previous.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix += 1
   // A prefix ending inside a surrogate pair gives the pair back to the edit.
   if (prefix > 0 && prefix < shorter && isLowSurrogate(previous.charCodeAt(prefix))) prefix -= 1
   let suffix = 0
   const room = shorter - prefix
   while (suffix < room && previous.charCodeAt(previous.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)) suffix += 1
   if (suffix > 0 && isLowSurrogate(previous.charCodeAt(previous.length - suffix))) suffix -= 1
   return { start: prefix, end: previous.length - suffix, insert: next.slice(prefix, next.length - suffix) }
}

/** The hash of a text's window around an edit at `start` that inserted `inserted` units: from CHECK_WINDOW units
 *  before the edit to as many after the inserted text, clamped to the text and widened to whole surrogate pairs. */
export function spliceCheck(text: string, start: number, inserted: number): number {
   let from = Math.max(0, start - CHECK_WINDOW)
   if (from > 0 && isLowSurrogate(text.charCodeAt(from))) from -= 1
   let to = Math.min(text.length, start + inserted + CHECK_WINDOW)
   if (to < text.length && isLowSurrogate(text.charCodeAt(to))) to += 1
   return fnv1aUtf16(text, from, to)
}

/** The splice turning `previous`, sent as version `base`, into `next`, with its check. */
export function checkedSplice(previous: string, next: string, base: number): CheckedSplice {
   const splice = spliceBetween(previous, next)
   return { ...splice, base, length: next.length, check: spliceCheck(next, splice.start, splice.insert.length) }
}

/** The text a splice makes of the text it was cut from. */
export function applySplice(text: string, splice: TextSplice): string {
   return text.slice(0, splice.start) + splice.insert + text.slice(splice.end)
}
