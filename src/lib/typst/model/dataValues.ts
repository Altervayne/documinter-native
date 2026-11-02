/*
 * What a Color or an Image field's value must be, read exactly as the Typst helpers read it (pressEmit.ts
 * `hex-color`, `color-at`, `image-path-at`), so the editor, the sample checks and the compile agree on every value:
 * the parity probe (pressGate/dataValuesProbe.ts) holds both sides to the same answers.
 *
 * A color is a string holding 3, 4, 6 or 8 hex digits, with or without `#`, surrounding white space trimmed (Typst
 * trims what Unicode calls white space, so a byte order mark is kept and refused). An image is a string, either a
 * base64 data URI of a type Typst draws (`data:image/png;base64,...`) or a path naming a file inside the exported
 * folder in a form every system reads: not empty, at most 1024 bytes of UTF-8, not rooted, no control or reserved
 * character, no empty, "." or ".." step, no step ending in a dot or a space, and no device name Windows reserves.
 * Anything else prints the template's own value.
 */

// -- Type Imports --
import type { JsonValue } from './jsonText'

// #############
// # CONSTANTS #
// #############

const HEX_COLOR = /^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/

// What Typst's `str.trim()` removes: Unicode white space, which leaves out the byte order mark JavaScript's trim takes.
const EDGE_SPACE = /^\p{White_Space}+|\p{White_Space}+$/gu

/** The longest image path read, in UTF-8 bytes (Typst's `str.len()`). */
const MAX_IMAGE_PATH_BYTES = 1024

// The characters no portable file name holds besides the control characters (below U+0020, tested apart).
const RESERVED_CHARACTER = /[\u007F<>:"|?*\\]/
const FIRST_PRINTABLE = 0x20

// The `s` flag lets `.` take every character, as Typst's does but for a line feed, which never gets this far.
const DEVICE_NAME = /^(con|prn|aux|nul|com[0-9\u00B9\u00B2\u00B3]|lpt[0-9\u00B9\u00B2\u00B3])([.].*)?$/is

/** The JSON Schema pattern of an Image value carried as a data URI: an image type Typst draws, its payload plain
 *  base64. Nothing else may follow the comma: the value is written into an SVG attribute, so a quote or an angle
 *  bracket must never reach it. */
export const IMAGE_DATA_URI_SCHEMA_PATTERN = '^data:image/(?:png|jpeg|gif|webp|svg\\+xml);base64,[A-Za-z0-9+/]+={0,2}$'

const IMAGE_DATA_URI = new RegExp(IMAGE_DATA_URI_SCHEMA_PATTERN)

/** The file extensions a proposed Image field's values end in. Typst reads the bytes whatever the name says. */
export const IMAGE_EXTENSIONS: readonly string[] = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']

const IMAGE_NAME = new RegExp(`\\.(${IMAGE_EXTENSIONS.join('|')})$`, 'i')

// Proposed as a Color only when written the way a color is: a `#` and its digits, nothing around them.
const COLOR_LITERAL = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/

const ANY_HEX = '[0-9A-Fa-f]'

/** The JSON Schema pattern of a Color value: the forms the page reads, with no surrounding space. */
export const COLOR_SCHEMA_PATTERN = `^#?(${ANY_HEX}{3}|${ANY_HEX}{4}|${ANY_HEX}{6}|${ANY_HEX}{8})$`

const CASELESS = (word: string): string => [...word].map(letter => /[a-z]/.test(letter) ? `[${letter.toUpperCase()}${letter}]` : letter).join('')
const STEP_END = '(?:/|$)'
// The digits a COM or LPT device name takes: 0 to 9 and the superscript 1, 2 and 3 (U+00B9, U+00B2, U+00B3).
const DEVICE_DIGITS = '[0-9\\u00B9\\u00B2\\u00B3]'
const ANY_PREFIX = '(?:[\\s\\S]*/)?'

/** The JSON Schema pattern of an Image value given as a path, in plain ECMA-262 with no flags: every path the page
 *  refuses is refused (a path it accepts may still be refused here, for want of an image extension). */
export const IMAGE_SCHEMA_PATTERN = [
   '^',
   '(?!/)',
   `(?!${ANY_PREFIX}\\.{0,2}${STEP_END})`,
   `(?![\\s\\S]*[. ]${STEP_END})`,
   `(?!${ANY_PREFIX}(?:${['con', 'prn', 'aux', 'nul'].map(CASELESS).join('|')}|${CASELESS('com')}${DEVICE_DIGITS}|${CASELESS('lpt')}${DEVICE_DIGITS})(?:\\.[^/]*)?${STEP_END})`,
   '[^\\u0000-\\u001F\\u007F<>:"|?*\\\\]+',
   `\\.(?:${IMAGE_EXTENSIONS.map(CASELESS).join('|')})$`,
].join('')

// ##########
// # COLORS #
// ##########

/** A value's text as Typst trims it. */
function trimmed(value: string): string {
   return value.replace(EDGE_SPACE, '')
}

/** Whether a value is a hex color the page prints. */
export function isHexColor(value: JsonValue | undefined): boolean {
   return typeof value === 'string' && HEX_COLOR.test(trimmed(value))
}

/** A value's color as Typst writes it back (`to-hex()`): `#rrggbb`, or `#rrggbbaa` when it is not opaque, in lower
 *  case; null for a value that is not a hex color. */
export function hexColorOf(value: JsonValue | undefined): string | null {
   if (typeof value !== 'string') return null
   const hex = trimmed(value)
   const match = HEX_COLOR.exec(hex)
   if (match === null) return null
   const digits = match[1].toLowerCase()
   const full = digits.length <= 4 ? [...digits].map(digit => digit + digit).join('') : digits
   return full.length === 8 && full.endsWith('ff') ? `#${full.slice(0, 6)}` : `#${full}`
}

/** Whether a string is written the way a color is, `#` and its hex digits: what inference proposes as a Color. */
export function looksLikeColor(value: string): boolean {
   return COLOR_LITERAL.test(value)
}

// ##########
// # IMAGES #
// ##########

/** Whether a string holds a control character (U+0000 to U+001F). */
function hasControlCharacter(value: string): boolean {
   for (let index = 0; index < value.length; index += 1) if (value.charCodeAt(index) < FIRST_PRINTABLE) return true
   return false
}

/** Whether a value is an image data URI the page draws. */
export function isImageDataUri(value: JsonValue | undefined): boolean {
   return typeof value === 'string' && IMAGE_DATA_URI.test(value)
}

/** The image a value names as the page reads it, a data URI or a path to a file inside the folder, or null for a
 *  value it cannot use. */
export function safeImagePath(value: JsonValue | undefined): string | null {
   if (typeof value !== 'string' || value === '') return null
   if (IMAGE_DATA_URI.test(value)) return value
   if (new TextEncoder().encode(value).length > MAX_IMAGE_PATH_BYTES) return null
   if (value.startsWith('/') || hasControlCharacter(value) || RESERVED_CHARACTER.test(value)) return null
   const unsafeStep = value.split('/').some(step => step === '' || step === '.' || step === '..' || step.endsWith('.') || step.endsWith(' ') || DEVICE_NAME.test(step))
   return unsafeStep ? null : value
}

/** The file a value names inside the folder, or null for a data URI and for a value the page cannot use. */
export function imageFilePath(value: JsonValue | undefined): string | null {
   return isImageDataUri(value) ? null : safeImagePath(value)
}

/** Whether a string is a safe image path ending in an image extension: what inference proposes as an Image. */
export function looksLikeImagePath(value: string): boolean {
   return imageFilePath(value) !== null && IMAGE_NAME.test(value)
}

/** An Image value as a line of the interface shows it: a data URI cut after its type, any other value whole. */
export function imageValueLabel(value: string): string {
   return isImageDataUri(value) ? `${value.slice(0, value.indexOf(',') + 1)}...` : value
}
