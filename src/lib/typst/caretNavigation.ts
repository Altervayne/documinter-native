/*
 * The caret's own keys while text is typed on the page, as pure decisions over its field. Left and Right step one
 * code point of the model's text (a chip is one), Ctrl or Command with them a word; Up, Down, Home and End read the
 * shown compile's geometry, the caret's offset rebased into the printed text, moved there and rebased back. Up and
 * Down keep the x a run of them aims for. Shift extends the selection from its anchor; without it a selection
 * collapses to its edge. Ctrl+A selects the field. A caret never leaves its field by itself: at an edge the key is
 * taken and nothing moves; `caretCrossing` names the arrow at an edge that goes on to the neighbouring field, and
 * `crossingSpot` where it lands there.
 */

// -- Utils Imports --
import { caretAt, caretPlace, codePointBoundaries, linesOf, offsetOnLine, rebaseBetween, stopsOnLine, wordStartsOf, type FieldPrinting } from './textGeometry'

// -- Type Imports --
import type { CaretLine } from './verticalCrossing'

// #########
// # TYPES #
// #########

/** The parts of a keydown the decisions read: a DOM KeyboardEvent fits. */
export interface CaretKeyEvent {
   key:      string
   shiftKey: boolean
   ctrlKey:  boolean
   altKey:   boolean
   metaKey:  boolean
}

/** The caret as the keys move it: its offset in the model, whether a boundary at a soft line break is drawn at the
 *  end of the line above, and the x a run of Up and Down aims for. */
export interface CaretSpot {
   offset:     number
   prefersEnd: boolean
   goalX:      number | null
}

/** The caret and the other end of the selection; equal offsets are a bare caret. */
export interface CaretSelection {
   anchor: number
   caret:  CaretSpot
}

/** The caret's field: its text in the model, its text in the shown compile, and the printing the caret is drawn in. */
export interface CaretKeyField {
   modelText: string
   shownText: string | null
   printing:  FieldPrinting | null
}

/** An arrow at a field's edge that goes on to the neighbouring field: the way it goes in reading order, whether it is
 *  Up or Down, the x a vertical one carries over, and the line a vertical one leaves from. */
export interface CaretCrossing {
   step:       -1 | 1
   isVertical: boolean
   goalX:      number | null
   line?:      CaretLine
}

/** A key's effect: the selection it leaves, `'stay'` for a caret key that moves nothing (an edge, no geometry), or
 *  null for a key that is not the caret's. */
export type CaretKeyResult = CaretSelection | 'stay' | null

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

function bareSpot(offset: number): CaretSpot {
   return { offset, prefersEnd: false, goalX: null }
}

/** Up or Down: the nearest offset to the goal x on the line above or below, within the printing, past a line a long
 *  data value fills; null on the printing's first or last line, or without geometry. */
function lineStep(caret: CaretSpot, field: CaretKeyField, direction: -1 | 1): CaretSpot | null {
   const { modelText, shownText, printing } = field
   if (shownText === null || printing === null) return null
   const place = caretPlace(printing, rebaseBetween(modelText, shownText, caret.offset), caret.prefersEnd)
   if (place === null) return null
   const lines = linesOf(printing)
   let index = lines.findIndex(line => line.entry === place.entry && line.line === place.line) + direction
   while (index >= 0 && index < lines.length && stopsOnLine(printing, lines[index].entry, lines[index].line).length === 0) index += direction
   if (index < 0 || index >= lines.length) return null
   return spotOnLine(printing, lines[index], caret.goalX ?? place.x, shownText, modelText)
}

/** The caret at the nearest offset to an x on one line of a printing, as the model's offset. */
function spotOnLine(printing: FieldPrinting, target: { entry: number; line: number }, goalX: number, shownText: string, modelText: string): CaretSpot {
   const boundaries = new Set(codePointBoundaries(shownText))
   const landed = offsetOnLine(printing, target.entry, target.line, goalX, inner => boundaries.has(inner))
   return { offset: rebaseBetween(shownText, modelText, landed), prefersEnd: isDrawnElsewhere(printing, landed, target), goalX }
}

/** Whether an offset found on a line is drawn on another: the end of a soft-broken line is also the next line's start,
 *  and is drawn on its own line only when the caret prefers the end. */
function isDrawnElsewhere(printing: FieldPrinting, offset: number, target: { entry: number; line: number }): boolean {
   const drawn = caretAt(printing, offset)
   return drawn !== null && (drawn.entry !== target.entry || drawn.line !== target.line)
}

/** Home or End: the first or last offset of the caret's line; null without geometry. */
function lineEdge(caret: CaretSpot, field: CaretKeyField, edge: 'start' | 'end'): CaretSpot | null {
   const { modelText, shownText, printing } = field
   if (shownText === null || printing === null) return null
   const place = caretPlace(printing, rebaseBetween(modelText, shownText, caret.offset), caret.prefersEnd)
   const offsets = place === null ? [] : stopsOnLine(printing, place.entry, place.line).map(stop => stop.offset)
   if (place === null || offsets.length === 0) return null
   const shownOffset = edge === 'start' ? Math.min(...offsets) : Math.max(...offsets)
   const isLineEnd = edge === 'end' && printing[place.entry].lines[place.line].clusters.every(cluster => cluster[1] <= shownOffset)
   return { offset: rebaseBetween(shownText, modelText, shownOffset), prefersEnd: isLineEnd || isDrawnElsewhere(printing, shownOffset, place), goalX: null }
}

/** Ctrl+Left: the start of the word before the caret, else the field's start. */
function previousWordStart(text: string, offset: number): number {
   return wordStartsOf(text).findLast(start => start < offset) ?? 0
}

/** Ctrl+Right: the start of the next word, else the field's end. */
function nextWordStart(text: string, offset: number): number {
   return wordStartsOf(text).find(start => start > offset) ?? text.length
}

/** Where a horizontal key puts the caret: by a code point, by a word, or to a collapsed selection's edge. */
function horizontalSpot(event: CaretKeyEvent, selection: CaretSelection, text: string): CaretSpot | null {
   const { offset } = selection.caret
   const isWord = event.ctrlKey || event.metaKey
   const isLeft = event.key === 'ArrowLeft'
   if (!event.shiftKey && !isWord && selection.anchor !== offset) {
      return bareSpot(isLeft ? Math.min(selection.anchor, offset) : Math.max(selection.anchor, offset))
   }
   if (isLeft) {
      if (offset <= 0) return null
      return bareSpot(isWord ? previousWordStart(text, offset) : offset - lengthBefore(text, offset))
   }
   if (offset >= text.length) return null
   return bareSpot(isWord ? nextWordStart(text, offset) : offset + lengthAfter(text, offset))
}

// ##############
// # PUBLIC API #
// ##############

/** What a key does to the caret and the selection in its field. */
export function caretKeyResult(event: CaretKeyEvent, selection: CaretSelection, field: CaretKeyField): CaretKeyResult {
   if (event.altKey) return null
   const text = field.modelText
   const isWord = event.ctrlKey || event.metaKey
   if (isWord && !event.shiftKey && event.key.toLowerCase() === 'a') return { anchor: 0, caret: bareSpot(text.length) }
   const { caret, anchor } = selection
   const start = Math.min(anchor, caret.offset)
   const end = Math.max(anchor, caret.offset)
   const collapses = !event.shiftKey && anchor !== caret.offset
   let spot: CaretSpot | null
   switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
         spot = horizontalSpot(event, selection, text)
         break
      case 'ArrowUp':
      case 'ArrowDown': {
         const from = collapses ? { ...caret, offset: event.key === 'ArrowUp' ? start : end } : caret
         spot = lineStep(from, field, event.key === 'ArrowUp' ? -1 : 1)
         // On the first or last line a collapsing key still collapses.
         if (spot === null && collapses) spot = bareSpot(from.offset)
         break
      }
      case 'Home':
      case 'End':
         spot = isWord ? bareSpot(event.key === 'Home' ? 0 : text.length) : lineEdge(caret, field, event.key === 'Home' ? 'start' : 'end')
         break
      default:
         return null
   }
   if (spot === null) return 'stay'
   return { anchor: event.shiftKey ? anchor : spot.offset, caret: spot }
}

/**
 * The arrow at the edge of the caret's field that moves on to the neighbouring one, or null when the key is not one or
 * the caret is not at the edge. Left and Up go back, Right and Down forward; Shift only extends inside the field, and
 * Up and Down need the field's geometry (without it the key stays).
 */
export function caretCrossing(event: CaretKeyEvent, selection: CaretSelection, field: CaretKeyField): CaretCrossing | null {
   if (event.shiftKey || event.altKey || caretKeyResult(event, selection, field) !== 'stay') return null
   switch (event.key) {
      case 'ArrowLeft':  return { step: -1, isVertical: false, goalX: null }
      case 'ArrowRight': return { step: 1, isVertical: false, goalX: null }
      case 'ArrowUp':
      case 'ArrowDown': {
         const { shownText, printing, modelText } = field
         if (shownText === null || printing === null || event.ctrlKey || event.metaKey) return null
         const place = caretPlace(printing, rebaseBetween(modelText, shownText, selection.caret.offset), selection.caret.prefersEnd)
         if (place === null) return null
         const entry = printing[place.entry]
         const { top, height } = entry.lines[place.line]
         return { step: event.key === 'ArrowUp' ? -1 : 1, isVertical: true, goalX: selection.caret.goalX ?? place.x, line: { page: entry.page, top, height } }
      }
      default:           return null
   }
}

/** Where a crossing lands in the next field: the end of the field it goes back into, the start of the one it goes
 *  forward into; a vertical one the last or first line at the carried x, when the field has geometry. */
export function crossingSpot(crossing: CaretCrossing, field: CaretKeyField): CaretSpot {
   const { modelText, shownText, printing } = field
   if (crossing.isVertical && crossing.goalX !== null && shownText !== null && printing !== null) {
      const lines = linesOf(printing)
      const target = crossing.step === -1 ? lines.at(-1) : lines[0]
      if (target !== undefined) return spotOnLine(printing, target, crossing.goalX, shownText, modelText)
   }
   return { offset: crossing.step === -1 ? modelText.length : 0, prefersEnd: false, goalX: crossing.goalX }
}

/** Tab's way through the fields: forward, Shift+Tab back; null for any other key. */
export function tabStepOf(event: CaretKeyEvent): 1 | -1 | null {
   if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return null
   return event.shiftKey ? -1 : 1
}

/** A plain arrow, the keys that move off a selected image. */
export function arrowStepOf(event: CaretKeyEvent): { step: -1 | 1; isVertical: boolean } | null {
   if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return null
   switch (event.key) {
      case 'ArrowLeft':  return { step: -1, isVertical: false }
      case 'ArrowRight': return { step: 1, isVertical: false }
      case 'ArrowUp':    return { step: -1, isVertical: true }
      case 'ArrowDown':  return { step: 1, isVertical: true }
      default:           return null
   }
}
