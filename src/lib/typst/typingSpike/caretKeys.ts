/*
 * The typing spike's editing keys, as pure decisions over the caret's field. Left, Right, Backspace and Delete work on
 * the model's text, one code point at a time, and stop at the field's ends. Up, Down, Home and End read the shown
 * compile's geometry: the caret's offset is rebased into the printed text, moved there, and rebased back. A caret
 * never leaves its field and a key never removes more than one code point.
 */

// -- Utils Imports --
import { caretAt, caretPlace, codePointBoundaries, offsetOnLine, type FieldPrinting } from './caretGeometry'
import { offsetAcross } from './fieldText'

// -- Type Imports --
import type { TextSplice } from '../model/textEdits'

// #########
// # TYPES #
// #########

/** The parts of a keydown the decisions read: a DOM KeyboardEvent fits. */
export interface SpikeKeyEvent {
   key:      string
   ctrlKey:  boolean
   altKey:   boolean
   metaKey:  boolean
}

/** The caret as the keys move it: its offset in the model, which line a soft break boundary is drawn on, and the x a
 *  run of Up and Down aims for. */
export interface SpikeCaretSpot {
   offset:     number
   prefersEnd: boolean
   goalX:      number | null
}

/** The caret's field: its text in the model, its text in the shown compile, and the printing the caret is drawn in. */
export interface SpikeKeyField {
   modelText: string
   shownText: string | null
   printing:  FieldPrinting | null
}

export type SpikeKeyAction =
   | { kind: 'move'; spot: SpikeCaretSpot }
   | { kind: 'splice'; splice: TextSplice }
   | { kind: 'refuse'; reason: string }
   | { kind: 'leave' }

// ###########
// # HELPERS #
// ###########

function isLowSurrogate(code: number): boolean {
   return code >= 0xdc00 && code <= 0xdfff
}

function isHighSurrogate(code: number): boolean {
   return code >= 0xd800 && code <= 0xdbff
}

/** The UTF-16 length of the code point ending at `offset`. */
function lengthBefore(text: string, offset: number): number {
   return offset >= 2 && isLowSurrogate(text.charCodeAt(offset - 1)) && isHighSurrogate(text.charCodeAt(offset - 2)) ? 2 : 1
}

/** The UTF-16 length of the code point starting at `offset`. */
function lengthAfter(text: string, offset: number): number {
   return (text.codePointAt(offset) ?? 0) > 0xffff ? 2 : 1
}

/** The lines of a printing in reading order, across its pages. */
function linesOf(printing: FieldPrinting): { entry: number; line: number }[] {
   return printing.flatMap((field, entry) => field.lines.map((_, line) => ({ entry, line })))
}

/** Up or Down: the nearest offset to the goal x on the line above or below, within the printing. */
function lineStep(caret: SpikeCaretSpot, field: SpikeKeyField, direction: -1 | 1): SpikeKeyAction {
   const { modelText, shownText, printing } = field
   if (shownText === null || printing === null) return { kind: 'refuse', reason: 'the field has no geometry in the shown compile' }
   const shownOffset = offsetAcross(modelText, shownText, caret.offset)
   const place = caretPlace(printing, shownOffset, caret.prefersEnd)
   if (place === null) return { kind: 'refuse', reason: 'the field printed no character' }
   const lines = linesOf(printing)
   const index = lines.findIndex(line => line.entry === place.entry && line.line === place.line) + direction
   if (index < 0) return { kind: 'refuse', reason: 'on the field\'s first line' }
   if (index >= lines.length) return { kind: 'refuse', reason: 'on the field\'s last line' }
   const target = lines[index]
   const goalX = caret.goalX ?? place.x
   const boundaries = new Set(codePointBoundaries(shownText))
   const landed = offsetOnLine(printing, target.entry, target.line, goalX, inner => boundaries.has(inner))
   // The end of a soft-broken line is also the next line's start: draw it on the line it was found on.
   const drawn = caretAt(printing, landed)
   const prefersEnd = drawn !== null && (drawn.entry !== target.entry || drawn.line !== target.line)
   return { kind: 'move', spot: { offset: offsetAcross(shownText, modelText, landed), prefersEnd, goalX } }
}

/** Home or End: the first or last offset of the caret's line. */
function lineEdge(caret: SpikeCaretSpot, field: SpikeKeyField, edge: 'start' | 'end'): SpikeKeyAction {
   const { modelText, shownText, printing } = field
   if (shownText === null || printing === null) return { kind: 'refuse', reason: 'the field has no geometry in the shown compile' }
   const place = caretPlace(printing, offsetAcross(modelText, shownText, caret.offset), caret.prefersEnd)
   const clusters = place === null ? [] : printing[place.entry].lines[place.line].clusters
   if (clusters.length === 0) return { kind: 'refuse', reason: 'the field printed no character' }
   const shownOffset = edge === 'start' ? Math.min(...clusters.map(cluster => cluster[0])) : Math.max(...clusters.map(cluster => cluster[1]))
   return { kind: 'move', spot: { offset: offsetAcross(shownText, modelText, shownOffset), prefersEnd: edge === 'end', goalX: null } }
}

// ##############
// # PUBLIC API #
// ##############

/** True for a key that types its own character: one code point, no Ctrl, Alt or Command, or AltGr (Ctrl and Alt). */
export function isTypedKey(event: SpikeKeyEvent): boolean {
   return [...event.key].length === 1 && !event.metaKey && event.ctrlKey === event.altKey
}

/** What a key does to the caret, or null for a key the input types itself (a character, a paste). */
export function spikeKeyAction(event: SpikeKeyEvent, caret: SpikeCaretSpot, field: SpikeKeyField): SpikeKeyAction | null {
   const { offset } = caret
   const text = field.modelText
   const moveTo = (to: number): SpikeKeyAction => ({ kind: 'move', spot: { offset: to, prefersEnd: false, goalX: null } })
   switch (event.key) {
      case 'Escape':     return { kind: 'leave' }
      case 'Enter':      return { kind: 'splice', splice: { offset, deleteLength: 0, insert: '\n' } }
      case 'Tab':        return { kind: 'refuse', reason: 'Tab moves to no other field' }
      case 'ArrowLeft':  return offset <= 0 ? { kind: 'refuse', reason: 'at the field\'s start' } : moveTo(offset - lengthBefore(text, offset))
      case 'ArrowRight': return offset >= text.length ? { kind: 'refuse', reason: 'at the field\'s end' } : moveTo(offset + lengthAfter(text, offset))
      case 'ArrowUp':    return lineStep(caret, field, -1)
      case 'ArrowDown':  return lineStep(caret, field, 1)
      case 'Home':       return lineEdge(caret, field, 'start')
      case 'End':        return lineEdge(caret, field, 'end')
      case 'Backspace': {
         if (offset <= 0) return { kind: 'refuse', reason: 'Backspace at the field\'s start' }
         const length = lengthBefore(text, offset)
         return { kind: 'splice', splice: { offset: offset - length, deleteLength: length, insert: '' } }
      }
      case 'Delete': {
         if (offset >= text.length) return { kind: 'refuse', reason: 'Delete at the field\'s end' }
         return { kind: 'splice', splice: { offset, deleteLength: lengthAfter(text, offset), insert: '' } }
      }
      default:           return null
   }
}
