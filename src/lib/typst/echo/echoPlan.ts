/*
 * What the echo of a typed edit draws, and how far it was from the truth, read from Typst's own output alone: the
 * shown compile's geometry of the field (its lines, clusters and runs) and the text that compile printed. Everything
 * typed and deleted since the shown compile is one splice, so a burst of keys draws as one. The echo keeps every
 * glyph before the splice, drops the glyphs it deletes, moves every glyph after it on the line by the insert's
 * advance less the deleted width (read from the shown clusters), stamps the insert in the run's font, size and fill,
 * and leaves every other line alone. Nothing here knows a block kind. Framework free.
 */

// -- Utils Imports --
import { caretAt, spliceBetween, type CaretRect, type FieldPrinting } from '../textGeometry'

// -- Type Imports --
import type { GeometryCluster, GeometryLine } from '../compilePreview'

// #########
// # TYPES #
// #########

export type EchoRun = NonNullable<GeometryLine['runs']>[number]

/** How a field's lines were seen to move on an earlier landing: a start-set line keeps the glyphs before an insert. */
export type LearnedSetting = 'start' | 'other'

/** One echo: the splice since the shown compile, where it goes, the caret's line and run there. */
export interface EchoPlan {
   offset:     number
   /** The UTF-16 units of the shown text the splice deletes from `offset`, and their width on the line in points. */
   deleteLength: number
   deletedWidth: number
   insert:     string
   page:       number
   entry:      number
   lineIndex:  number
   line:       GeometryLine
   caretX:     number
   run:        EchoRun
   /** The characters of the shown text around the splice, '' at an edge: the neighbours a kerning pair reads. */
   before:     string
   after:      string
   lineLeft:   number
   lineRight:  number
   /** The right edge of the widest other line of the printing on the page, and the leftmost start of the other
    *  lines, null for a single line. */
   widestRight: number | null
   othersLeft:  number | null
   /** The right edge of the ink of the line above on the page, null on the page's first line of the field. */
   aboveRight:  number | null
   /** Where the line's first word ends: its model offset and its right edge. */
   firstWordEnd:   number
   firstWordRight: number
   isLastLine: boolean
   /** The line ends with the widest of its printing while another line follows it: set to the measure. */
   isJustified: boolean
   printings:  number
   lineCount:  number
}

export type EchoRefusal = 'nothing pending' | 'no caret' | 'no run' | 'deletes across lines' | 'empties the line'

export interface EchoGate {
   shows:  boolean
   reason: string
}

/** Where the caret stands while an echo is drawn: after the echoed insert, on the echo's line. It holds for the
 *  field under `key` (node and geometry key) while that field's text as typed is `modelText` and the caret sits
 *  collapsed at `offset`, a model offset. */
export interface EchoCaret {
   key:       string
   modelText: string
   offset:    number
   rect:      CaretRect
}

/** The caret of the echo on screen, for the page's caret: null while no echo stands. */
export interface EchoCaretSource {
   caret:     () => EchoCaret | null
   subscribe: (listener: () => void) => () => void
}

/** Where the true compile put the echoed line's glyphs against where the echo drew them, in page points. */
export interface EchoLanding {
   maxShiftPt:     number
   beforeMovedPt:  number
   glyphErrorPt:   number | null
   trueAdvancePt:  number | null
   movedClusters:  number
   isRewrap:       boolean
   setting:        LearnedSetting | null
}

// #############
// # CONSTANTS #
// #############

/** Two edges this close in points are one. */
const SAME_EDGE_PT = 0.5

/** How far a hanging hyphen or punctuation may stick out past the measure, in points. */
const HANGING_PT = 3

// ###########
// # HELPERS #
// ###########

function inkOf(line: GeometryLine, text: string): GeometryCluster[] {
   return line.clusters.filter(([start, end]) => end > start && !/^\s$/u.test(text.slice(start, end)))
}

function rightOf(clusters: readonly GeometryCluster[]): number {
   const last = clusters[clusters.length - 1]
   return last === undefined ? 0 : last[2] + last[3]
}

function characterBefore(text: string, offset: number): string {
   return offset <= 0 ? '' : [...text.slice(0, offset)].pop() ?? ''
}

function characterAfter(text: string, offset: number): string {
   return [...text.slice(offset)][0] ?? ''
}

// ##############
// # PUBLIC API #
// ##############

/** The one splice turning the shown text into the model's, else 'nothing pending'. */
export function pendingSplice(shownText: string, modelText: string): { offset: number; deleteLength: number; insert: string } | EchoRefusal {
   const splice = spliceBetween(shownText, modelText)
   return splice === null ? 'nothing pending' : splice
}

/** The echo of everything typed and deleted since the shown compile, over the printing the caret is drawn in. A
 *  deletion is echoed only within one line, and never of the line's last ink. */
export function planEcho(printing: FieldPrinting, printings: number, shownText: string, modelText: string): EchoPlan | EchoRefusal {
   const pending = pendingSplice(shownText, modelText)
   if (typeof pending === 'string') return pending
   const { offset, deleteLength, insert } = pending
   // Typed against the end of a word at a soft break, the insert joins the line above; a deletion starts on the line
   // of the first glyph it takes.
   const before = characterBefore(shownText, offset)
   const place = caretAt(printing, offset, deleteLength === 0 && before !== '' && !/\s/u.test(before))
   if (place === null) return 'no caret'
   const field = printing[place.entry]
   const line = field.lines[place.line]
   const deletedEnd = deleteLength === 0 ? place : caretAt(printing, offset + deleteLength, true)
   if (deletedEnd === null || deletedEnd.entry !== place.entry || deletedEnd.line !== place.line) return 'deletes across lines'
   const runs = line.runs ?? []
   const run = runs.find(candidate => place.x > candidate.x + 1e-6 && place.x <= candidate.x + candidate.width + 1e-6)
      ?? runs.find(candidate => place.x >= candidate.x - 1e-6)
      ?? runs[0]
   if (run === undefined) return 'no run'
   const ink = inkOf(line, shownText)
   if (deleteLength > 0 && insert.length === 0 && ink.every(([start, end]) => start >= offset && end <= offset + deleteLength)) return 'empties the line'
   const others = field.lines.filter(other => other !== line).map(other => inkOf(other, shownText)).filter(clusters => clusters.length > 0)
   const widestRight = others.length === 0 ? null : Math.max(...others.map(rightOf))
   const othersLeft = others.length === 0 ? null : Math.min(...others.map(clusters => clusters[0][2]))
   const lineRight = rightOf(ink)
   const above = place.line === 0 ? [] : inkOf(field.lines[place.line - 1], shownText)
   const firstSpace = line.clusters.findIndex(([start, end]) => end > start && /^\s$/u.test(shownText.slice(start, end)))
   const firstWord = (firstSpace === -1 ? line.clusters : line.clusters.slice(0, firstSpace)).filter(([start, end]) => end > start)
   const isLastLine = place.entry === printing.length - 1 && place.line === field.lines.length - 1
   const isJustified = !isLastLine && widestRight !== null && (Math.abs(widestRight - lineRight) < SAME_EDGE_PT || lineRight >= widestRight - HANGING_PT)
   return {
      offset, deleteLength, deletedWidth: deletedEnd.x - place.x, insert, page: field.page, entry: place.entry, lineIndex: place.line, line,
      caretX: place.x, run, before, after: characterAfter(shownText, offset + deleteLength),
      lineLeft: ink[0]?.[2] ?? place.x, lineRight, widestRight, othersLeft, aboveRight: above.length === 0 ? null : rightOf(above),
      firstWordEnd: firstWord.at(-1)?.[1] ?? offset, firstWordRight: firstWord.length === 0 ? place.x : rightOf(firstWord), isLastLine, isJustified,
      printings, lineCount: printing.reduce((count, entry) => count + entry.lines.length, 0),
   }
}

/** The classes a sample is filed under before its landing. */
export function echoClasses(plan: EchoPlan, shownText: string, isAccent: boolean, isKerned: boolean): string[] {
   const tail = inkOf(plan.line, shownText).filter(([start]) => start >= plan.offset + plan.deleteLength)
   return [
      ...(plan.deleteLength > 0 ? [plan.insert.length > 0 ? 'replacement' : 'deletion'] : []),
      plan.isJustified ? 'justified' : plan.isLastLine ? 'last line' : 'ragged',
      tail.length === 0 ? 'end of line' : 'mid-line',
      ...(isKerned ? ['ligature or kerning neighbour'] : []),
      ...(isAccent ? ['dead-key accent'] : []),
   ]
}

/** Whether the first word of the line as edited could fit on the line above before `roomRight`, so the compile could
 *  pull it up: a deletion in it, or a space typed into it, makes it shorter. The space between the two words is left
 *  out, so a pull up is assumed whenever it might happen. */
function couldPullUp(plan: EchoPlan, advancePt: number, roomRight: number): boolean {
   if (plan.aboveRight === null || plan.offset >= plan.firstWordEnd) return false
   const splitsWord = /\s/u.test(plan.insert)
   if (plan.deleteLength === 0 && !splitsWord) return false
   const wordWidth = splitsWord ? plan.caretX - plan.lineLeft : plan.firstWordRight - plan.lineLeft + advancePt - plan.deletedWidth
   return plan.aboveRight + wordWidth <= roomRight + 1e-6
}

/**
 * Whether the echo's swap stays invisible, from what is known before the key: the caret's line is the last of the
 * field's only printing, it is not set to the measure, it was seen keeping the glyphs before an edit (or, never
 * seen, it starts where the other lines start), its first word cannot pull up onto the line above (whose room runs
 * to the widest other line or the box, whichever is wider), and the line as edited (the insert's advance in, the
 * deleted width out) stops one em of the run short of the widest other line, else of `boxRight`, the right edge of
 * the node's box. The em covers a mark hanging past the measure, which makes the widest line wider than the measure,
 * and the width the canvas measures the insert at against Typst's own.
 */
export function echoGate(plan: EchoPlan, advancePt: number, learned: LearnedSetting | undefined, boxRight: number | null): EchoGate {
   if (plan.printings > 1) return { shows: false, reason: 'printed more than once' }
   if (!plan.isLastLine) return { shows: false, reason: plan.isJustified ? 'justified line' : 'not the last line' }
   if (learned === 'other') return { shows: false, reason: 'seen moving the glyphs before the caret' }
   if (learned === undefined && (plan.othersLeft === null || Math.abs(plan.othersLeft - plan.lineLeft) > SAME_EDGE_PT)) {
      return { shows: false, reason: 'setting not seen yet' }
   }
   const measureRight = plan.widestRight ?? boxRight
   if (measureRight === null) return { shows: false, reason: 'no measure known' }
   if (couldPullUp(plan, advancePt, Math.max(measureRight, boxRight ?? measureRight))) return { shows: false, reason: 'the first word could pull up onto the line above' }
   if (plan.lineRight + advancePt - plan.deletedWidth > measureRight - plan.run.size + 1e-6) return { shows: false, reason: 'no room on the line' }
   return { shows: true, reason: 'last line with room' }
}

/** The caret after an echo drawn with `advancePt`: at the splice, moved right by the insert's advance, which covers
 *  every key typed since the shown compile, on the band of the echo's line. */
export function echoCaretOf(plan: EchoPlan, advancePt: number, key: string, modelText: string): EchoCaret {
   return {
      key, modelText, offset: plan.offset + plan.insert.length,
      rect: { page: plan.page, x: plan.caretX + advancePt, top: plan.line.top, height: plan.line.height },
   }
}

/** Where the true compile put the echoed line, against the echo drawn with `advancePt` and the insert at `glyphX`. A
 *  deleted glyph is not compared. */
export function echoLanding(plan: EchoPlan, truth: FieldPrinting | null, advancePt: number, glyphX: number): EchoLanding {
   const placed = new Map<number, { x: number; baseline: number }>()
   let lineCount = 0
   for (const entry of truth ?? []) {
      lineCount += entry.lines.length
      if (entry.page !== plan.page) continue
      for (const line of entry.lines) {
         for (const [start, end, x] of line.clusters) if (end > start && !placed.has(start)) placed.set(start, { x, baseline: line.baseline })
      }
   }
   const inserted = plan.insert.length
   const deletedEnd = plan.offset + plan.deleteLength
   const shift = advancePt - plan.deletedWidth
   let maxShiftPt = 0
   let beforeMovedPt = 0
   let movedClusters = 0
   let firstBefore: number | null = null
   let firstAfter: number | null = null
   for (const [start, end, x] of plan.line.clusters) {
      // The end of a data value broken over two lines: its start is placed on the line above.
      if (plan.line.continues === true && start === plan.line.clusters[0][0]) continue
      if (end <= start || (start >= plan.offset && start < deletedEnd)) continue
      const isAfter = start >= deletedEnd
      const found = placed.get(isAfter ? start - plan.deleteLength + inserted : start)
      if (found === undefined || Math.abs(found.baseline - plan.line.baseline) > SAME_EDGE_PT) {
         movedClusters += 1
         continue
      }
      maxShiftPt = Math.max(maxShiftPt, Math.abs(found.x - (isAfter ? x + shift : x)))
      if (isAfter) {
         firstAfter ??= found.x - x + plan.deletedWidth
      } else {
         beforeMovedPt = Math.max(beforeMovedPt, Math.abs(found.x - x))
         firstBefore ??= found.x - x
      }
   }
   const glyph = inserted === 0 ? undefined : placed.get(plan.offset)
   return {
      maxShiftPt,
      beforeMovedPt,
      glyphErrorPt:  glyph === undefined ? null : Math.abs(glyph.x - glyphX),
      trueAdvancePt: firstAfter,
      movedClusters,
      isRewrap:      movedClusters > 0 || (truth !== null && lineCount !== plan.lineCount),
      setting:       firstBefore === null ? null : Math.abs(firstBefore) < 0.01 && beforeMovedPt < 0.01 ? 'start' : 'other',
   }
}

/** How two equal-sized RGBA bands differ: the share of pixels with a channel apart by more than `threshold`. */
export function bandDifference(echo: Uint8ClampedArray, truth: Uint8ClampedArray, threshold = 24): { changedShare: number; maxChannel: number } {
   const pixels = Math.min(echo.length, truth.length) / 4
   let changed = 0
   let maxChannel = 0
   for (let pixel = 0; pixel < pixels; pixel += 1) {
      let apart = 0
      for (let channel = 0; channel < 4; channel += 1) apart = Math.max(apart, Math.abs(echo[pixel * 4 + channel] - truth[pixel * 4 + channel]))
      if (apart > threshold) changed += 1
      maxChannel = Math.max(maxChannel, apart)
   }
   return { changedShare: pixels === 0 ? 0 : changed / pixels, maxChannel }
}
