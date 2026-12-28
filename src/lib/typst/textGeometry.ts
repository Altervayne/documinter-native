/*
 * Caret lookups over the text geometry of a compile, whose clusters already carry model offsets (the native walk maps
 * each glyph through the source map, a chip standing for its one unit). A field prints once per copy, a cell of a
 * repeated table row once per item, and a band's text once per page: a printing is the run of pages one print of the
 * field covers (a paragraph running on to the next page stays one printing). An offset's caret stands before the first cluster it starts, else inside the cluster it
 * splits (in proportion), else after the last cluster it ends, so a boundary at a soft line break stands at the start
 * of the next line. A point takes the nearest boundary on its line; on a tie a cluster's start wins, then the smaller
 * offset. A data value broken over lines is one unit with a cluster on each: a caret stands before its first piece or
 * after its last, never at the break. Geometry belongs to the shown compile: a model offset is rebased into the text that compile printed before
 * any lookup, and back after it. Framework free.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../inline'
import { rebaseOffset, type TextSplice } from './model/textEdits'
import { isCellFieldKey } from './textLeafTable'

// -- Type Imports --
import type { FieldGeometry, GeometryCluster, GeometryLine } from './compilePreview'

// #########
// # TYPES #
// #########

/** One print of a field: its geometry page by page. */
export type FieldPrinting = FieldGeometry[]

/** Where a caret stands: the printing's entry (a page of it), the line on that page, and the x in page points. */
export interface CaretPlace {
   entry: number
   line:  number
   x:     number
}

/** A caret drawn on a page, in page points: its x, and the top and height of its line. */
export interface CaretRect {
   page:   number
   x:      number
   top:    number
   height: number
}

/** One line's share of a selection on a page, in page points. */
export interface SelectionRect {
   page:   number
   x:      number
   top:    number
   width:  number
   height: number
}

/** A range of a field's text, in UTF-16 units, `start` at most `end`. */
export interface TextRange {
   start: number
   end:   number
}

/** A point on a field: the field, the copy it printed in, the printing (and which of its copy's printings it is, in
 *  page order) and its page entry, the offset there, and the cluster whose box holds the point, if any. */
export interface FieldHit {
   node:     string
   field:    string
   copy?:    number[]
   printing: FieldPrinting
   print:    number
   entry:    number
   offset:   number
   cluster:  GeometryCluster | null
}

// ###########
// # HELPERS #
// ###########

function clustersOf(field: FieldGeometry): GeometryCluster[] {
   return field.lines.flatMap(line => line.clusters)
}

function sameCopy(first: readonly number[] | undefined, second: readonly number[] | undefined): boolean {
   return (first ?? []).join('.') === (second ?? []).join('.') && (first === undefined) === (second === undefined)
}

/** Every cluster of a printing in reading order, with where it sits. */
function placedClusters(printing: FieldPrinting): { entry: number; line: number; cluster: GeometryCluster }[] {
   return printing.flatMap((field, entry) => field.lines.flatMap((geometry, line) => geometry.clusters.map(cluster => ({ entry, line, cluster }))))
}

/** The x of an offset inside or at the edge of a cluster, in proportion across a cluster holding several units. */
function xInCluster([start, end, x, advance]: GeometryCluster, offset: number): number {
   if (end <= start || offset <= start) return x
   if (offset >= end) return x + advance
   return x + (advance * (offset - start)) / (end - start)
}

/** How far a point lies from a line's box: vertically first, then horizontally. */
function distanceToLine(line: GeometryLine, x: number, y: number): [number, number] {
   const vertical = y < line.top ? line.top - y : y > line.top + line.height ? y - line.top - line.height : 0
   const first = line.clusters[0]
   const last = line.clusters[line.clusters.length - 1]
   if (first === undefined || last === undefined) return [vertical, Infinity]
   const left = first[2]
   const right = last[2] + last[3]
   return [vertical, x < left ? left - x : x > right ? x - right : 0]
}

/** Whether a line beats the best one so far at the same height. Between two cells' lines the cell starting at or
 *  nearest before the point wins, so a click right of an empty cell's line (which has no width) stays in that cell
 *  rather than reaching the next cell's text; else the horizontally nearer line wins. */
function isNearerOnLevel(
   geometry: FieldGeometry, line: GeometryLine, distance: [number, number], best: { geometry: FieldGeometry; line: number; distance: [number, number] }, x: number,
): boolean {
   const left = line.clusters[0]?.[2]
   const bestLeft = best.geometry.lines[best.line].clusters[0]?.[2]
   const areCells = geometry.node === best.geometry.node && isCellFieldKey(geometry.field) && isCellFieldKey(best.geometry.field)
   if (!areCells || left === undefined || bestLeft === undefined || (left > x && bestLeft > x)) return distance[1] < best.distance[1]
   return left <= x && (bestLeft > x || left > bestLeft)
}

// ##############
// # PRINTINGS #
// ##############

/** A field's geometry on one page cut into its prints. A cell of a repeated table row prints once per item under one
 *  copy, so one page holds every item's lines under one entry: a line that starts at or before the start of the line
 *  above, or before its end, starts the next print, unless it goes on inside the data value the line above began. */
function printsOnPage(geometry: FieldGeometry): FieldGeometry[] {
   const runs: GeometryLine[][] = []
   let previous: { start: number; end: number } | null = null
   for (const line of geometry.lines) {
      if (line.clusters.length === 0 && runs.length > 0) {
         runs[runs.length - 1].push(line)
         continue
      }
      const start = Math.min(...line.clusters.map(cluster => cluster[0]))
      const end = Math.max(...line.clusters.map(cluster => cluster[1]))
      if (previous === null || (line.continues !== true && (start <= previous.start || start < previous.end))) runs.push([line])
      else runs[runs.length - 1].push(line)
      previous = { start, end }
   }
   return runs.length <= 1 ? [geometry] : runs.map(lines => ({ ...geometry, lines }))
}

/** The printings of one field's geometry (every entry of one node and field key), copies and pages apart, in page
 *  order. */
export function printingsIn(entries: readonly FieldGeometry[]): FieldPrinting[] {
   const printings: { copy: number[] | undefined; pages: FieldPrinting }[] = []
   for (const geometry of entries.flatMap(printsOnPage)) {
      const first = Math.min(...clustersOf(geometry).map(cluster => cluster[0]))
      const open = printings.findLast(printing => sameCopy(printing.copy, geometry.copy))
      const previous = open?.pages[open.pages.length - 1]
      const previousEnd = previous === undefined ? 0 : Math.max(0, ...clustersOf(previous).map(cluster => cluster[1]))
      if (open !== undefined && previous !== undefined && previous.page < geometry.page && previousEnd > 0 && (first >= previousEnd || geometry.lines[0]?.continues === true)) {
         open.pages.push(geometry)
      } else {
         printings.push({ copy: geometry.copy, pages: [geometry] })
      }
   }
   return printings.map(printing => printing.pages)
}

/** The printings of one field, copies and pages apart, in page order. */
export function printingsOf(fields: readonly FieldGeometry[], node: string, field: string): FieldPrinting[] {
   return printingsIn(fields.filter(geometry => geometry.node === node && geometry.field === field))
}

/** The printing a caret is drawn in: with `print`, that printing of its copy; else (or past the copy's last) the one
 *  of its copy holding its page, else the copy's first. */
export function printingOfCaret(
   fields: readonly FieldGeometry[], node: string, field: string, copy: readonly number[] | undefined, page: number, print?: number,
): FieldPrinting | null {
   const printings = printingsOf(fields, node, field).filter(printing => sameCopy(printing[0].copy, copy))
   const printed = print === undefined ? undefined : printings[print]
   return printed ?? printings.find(pages => pages.some(entry => entry.page === page)) ?? printings[0] ?? null
}

// #########
// # CARET #
// #########

/** Where the caret of an offset stands, or null when the printing holds no cluster at or around it. With
 *  `prefersEnd`, a boundary at a soft line break stands at the end of the line above instead. */
export function caretAt(printing: FieldPrinting, offset: number, prefersEnd = false): CaretPlace | null {
   const placed = placedClusters(printing)
   const ended = prefersEnd ? placed.findLast(({ cluster }) => cluster[1] === offset) : undefined
   if (ended !== undefined) return { entry: ended.entry, line: ended.line, x: ended.cluster[2] + ended.cluster[3] }
   const starting = placed.find(({ cluster }) => cluster[0] === offset && cluster[1] > cluster[0])
   if (starting !== undefined) return { entry: starting.entry, line: starting.line, x: starting.cluster[2] }
   const splitting = placed.find(({ cluster }) => cluster[0] < offset && offset < cluster[1])
   if (splitting !== undefined) return { entry: splitting.entry, line: splitting.line, x: xInCluster(splitting.cluster, offset) }
   const ending = placed.findLast(({ cluster }) => cluster[1] === offset)
   return ending === undefined ? null : { entry: ending.entry, line: ending.line, x: ending.cluster[2] + ending.cluster[3] }
}

/** Where the caret of an offset stands, else at the nearest offset the printing places (a line break prints no
 *  cluster); null only for a printing with no cluster at all. */
export function caretPlace(printing: FieldPrinting, offset: number, prefersEnd = false): CaretPlace | null {
   const exact = caretAt(printing, offset, prefersEnd)
   if (exact !== null) return exact
   let nearest: { distance: number; place: CaretPlace } | null = null
   for (const { entry, line, cluster: [start, end, x, advance] } of placedClusters(printing)) {
      // An earlier end wins a tie over a later start: the unprinted text sits after the printed one.
      if (end <= offset && (nearest === null || offset - end <= nearest.distance)) nearest = { distance: offset - end, place: { entry, line, x: x + advance } }
      if (start >= offset && end > start && (nearest === null || start - offset < nearest.distance)) nearest = { distance: start - offset, place: { entry, line, x } }
   }
   return nearest?.place ?? null
}

/** The page box of an offset's caret: its x and its line's top and height. */
export function caretRectAt(printing: FieldPrinting, offset: number, prefersEnd = false): CaretRect | null {
   const place = caretPlace(printing, offset, prefersEnd)
   if (place === null) return null
   const line = printing[place.entry].lines[place.line]
   return { page: printing[place.entry].page, x: place.x, top: line.top, height: line.height }
}

/** The line an offset's caret is drawn on: the printing's entry and the line on that page. */
export function lineOf(printing: FieldPrinting, offset: number, prefersEnd = false): { entry: number; line: number } | null {
   const place = caretPlace(printing, offset, prefersEnd)
   return place === null ? null : { entry: place.entry, line: place.line }
}

/** The lines of a printing in reading order, across its pages. */
export function linesOf(printing: FieldPrinting): { entry: number; line: number }[] {
   return printing.flatMap((field, entry) => field.lines.map((_, line) => ({ entry, line })))
}

/** Each line's share of a range, from the clusters it overlaps: justified space and a chip's width included. */
export function selectionRects(printing: FieldPrinting, range: TextRange): SelectionRect[] {
   if (range.end <= range.start) return []
   const rects: SelectionRect[] = []
   for (const field of printing) {
      for (const line of field.lines) {
         let left = Infinity
         let right = -Infinity
         for (const cluster of line.clusters) {
            const [start, end] = cluster
            if (end <= range.start || start >= range.end || end <= start) continue
            left = Math.min(left, xInCluster(cluster, Math.max(start, range.start)))
            right = Math.max(right, xInCluster(cluster, Math.min(end, range.end)))
         }
         if (right > left) rects.push({ page: field.page, x: left, top: line.top, width: right - left, height: line.height })
      }
   }
   return rects
}

// ##########
// # POINTS #
// ##########

/** The line of a page a height falls on: the one holding it, else the nearest. */
export function lineAt(field: FieldGeometry, y: number): number {
   const distance = (line: GeometryLine): number => (y < line.top ? line.top - y : y > line.top + line.height ? y - line.top - line.height : 0)
   let best = 0
   field.lines.forEach((line, index) => {
      if (distance(line) < distance(field.lines[best])) best = index
   })
   return best
}

/** A place on a line where a caret may stand. */
interface CaretStop {
   position: number
   offset:   number
   isStart:  boolean
}

/** Where a caret may stand on one line of a printing: the edges of its clusters and the boundaries inside them, less
 *  the edges where a data value breaks from the line above or onto the line below. A line holding only the middle of
 *  a value has none. */
export function stopsOnLine(printing: FieldPrinting, entry: number, line: number, isBoundary: (offset: number) => boolean = () => false): CaretStop[] {
   const { clusters, continues } = printing[entry].lines[line]
   const below = printing[entry].lines[line + 1] ?? printing[entry + 1]?.lines[0]
   const brokenStart = continues === true ? Math.min(...clusters.map(cluster => cluster[0])) : null
   const brokenEnd = below?.continues === true ? Math.max(...clusters.map(cluster => cluster[1])) : null
   const stops: CaretStop[] = []
   for (const [start, end, left, advance] of clusters) {
      if (start !== brokenStart) stops.push({ position: left, offset: start, isStart: end > start })
      if (end !== brokenEnd) stops.push({ position: left + advance, offset: end, isStart: false })
      for (let inner = start + 1; inner < end; inner += 1) {
         if (isBoundary(inner)) stops.push({ position: left + (advance * (inner - start)) / (end - start), offset: inner, isStart: false })
      }
   }
   return stops
}

/** The offset nearest an x on one line of a printing; `isBoundary` names the offsets a caret may stand at inside a
 *  cluster (code point boundaries). A line with no stop gives the start of the value running through it. */
export function offsetOnLine(printing: FieldPrinting, entry: number, line: number, x: number, isBoundary: (offset: number) => boolean): number {
   const nearest = stopsOnLine(printing, entry, line, isBoundary).reduce<CaretStop | null>((best, candidate) => {
      if (best === null) return candidate
      const gap = Math.abs(candidate.position - x) - Math.abs(best.position - x)
      if (Math.abs(gap) > 1e-9) return gap < 0 ? candidate : best
      if (candidate.isStart !== best.isStart) return candidate.isStart ? candidate : best
      return candidate.offset < best.offset ? candidate : best
   }, null)
   return nearest?.offset ?? printing[entry].lines[line].clusters[0]?.[0] ?? 0
}

/**
 * The field a page point falls on and the offset there. Without `nodeId`, the line holding the point within its
 * reach, of any field; with it, the nearest line of that node's fields on the page, so a click anywhere in the node's
 * box finds its text, in the copy `copy` when it prints there. `textOf` gives a field's printed text, for the
 * boundaries inside a cluster.
 */
export function offsetAtPoint(
   fields: readonly FieldGeometry[],
   page:   number,
   point:  { x: number; y: number },
   textOf: (node: string, field: string) => string | null,
   nodeId?: string,
   copy?:   readonly number[] | null,
): FieldHit | null {
   const { x, y } = point
   const nearest = (isInCopy: (geometry: FieldGeometry) => boolean): { geometry: FieldGeometry; line: number } | null => {
      let best: { geometry: FieldGeometry; line: number; distance: [number, number] } | null = null
      for (const geometry of fields) {
         if (geometry.page !== page || (nodeId !== undefined && geometry.node !== nodeId) || !isInCopy(geometry)) continue
         for (let index = 0; index < geometry.lines.length; index += 1) {
            const distance = distanceToLine(geometry.lines[index], x, y)
            const isReached = distance[0] === 0 && distance[1] <= 2
            if (nodeId === undefined && !isReached) continue
            if (best === null || distance[0] < best.distance[0] || (distance[0] === best.distance[0] && isNearerOnLevel(geometry, geometry.lines[index], distance, best, x))) {
               best = { geometry, line: index, distance }
            }
         }
         if (nodeId === undefined && best !== null) break
      }
      return best
   }
   const inCopy = nodeId === undefined || copy === undefined ? null : nearest(geometry => sameCopy(geometry.copy, copy ?? undefined))
   const best = inCopy ?? nearest(() => true)
   if (best === null) return null
   const { geometry } = best
   const clicked = geometry.lines[best.line]
   const ofCopy = printingsOf(fields, geometry.node, geometry.field).filter(printing => sameCopy(printing[0].copy, geometry.copy))
   const print = ofCopy.findIndex(pages => pages.some(entry => entry.lines.includes(clicked)))
   const printing = ofCopy[print]
   if (printing === undefined) return null
   const entry = printing.findIndex(onPage => onPage.lines.includes(clicked))
   const line = printing[entry].lines.indexOf(clicked)
   const boundaries = new Set(codePointBoundaries(textOf(geometry.node, geometry.field) ?? ''))
   const offset = offsetOnLine(printing, entry, line, x, inner => boundaries.has(inner))
   const cluster = clicked.clusters.find(([start, end, left, advance]) => end > start && x >= left && x <= left + advance) ?? null
   return { node: geometry.node, field: geometry.field, ...(geometry.copy === undefined ? {} : { copy: geometry.copy }), printing, print, entry, offset, cluster }
}

/** The offset a point on the page of entry `entry` aims at inside one printing of `text`, clamped to the field: above
 *  its first line the start, below its last line the end, else the nearest boundary on the nearest line. */
export function offsetInPrinting(printing: FieldPrinting, entry: number, point: { x: number; y: number }, text: string): number {
   const lines = printing[entry]?.lines ?? []
   if (lines.length === 0) return 0
   const first = lines[0]
   const last = lines[lines.length - 1]
   if (entry === 0 && point.y < first.top) return 0
   if (entry === printing.length - 1 && point.y > last.top + last.height) return text.length
   const boundaries = new Set(codePointBoundaries(text))
   return offsetOnLine(printing, entry, lineAt(printing[entry], point.y), point.x, inner => boundaries.has(inner))
}

// ########
// # TEXT #
// ########

/** The UTF-16 offsets a caret may stand at in a text: every code point boundary. */
export function codePointBoundaries(text: string): number[] {
   const boundaries = [0]
   let offset = 0
   for (const character of text) {
      offset += character.length
      boundaries.push(offset)
   }
   return boundaries
}

/** The whole of a field's text. */
export function fieldRange(text: string): TextRange {
   return { start: 0, end: text.length }
}

/** The words of a text and what lies between them, in order; a chip is a word of its own. */
function segmentsOf(text: string): { start: number; end: number; isWord: boolean }[] {
   const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
   return [...segmenter.segment(text)].map(segment => ({
      start:  segment.index,
      end:    segment.index + segment.segment.length,
      isWord: segment.isWordLike === true || segment.segment === FIELD_CHIP_TEXT,
   }))
}

/** The word a double-click at `offset` selects: the word holding it, else the word it touches, else the run of
 *  space or punctuation it stands in. */
export function wordAt(text: string, offset: number): TextRange {
   const segments = segmentsOf(text)
   const inside = segments.find(segment => segment.start < offset && offset < segment.end)
   if (inside !== undefined) return { start: inside.start, end: inside.end }
   const after = segments.find(segment => segment.start === offset)
   const before = segments.find(segment => segment.end === offset)
   const chosen = after?.isWord === true ? after : before?.isWord === true ? before : after ?? before
   return chosen === undefined ? { start: offset, end: offset } : { start: chosen.start, end: chosen.end }
}

/** The offsets where the words of a text start, in order. */
export function wordStartsOf(text: string): number[] {
   return segmentsOf(text).filter(segment => segment.isWord).map(segment => segment.start)
}

/** How near a chip's edge a press puts the caret beside it instead of selecting it, in points: at most this, and at
 *  most a quarter of the chip. */
const CHIP_EDGE_PT = 4

/** Whether a press at `x` on a chip lands on its outer edge, so the caret goes beside it. Where the chip breaks onto
 *  another line there is no edge. */
export function isOnChipEdge(hit: FieldHit, x: number): boolean {
   if (hit.cluster === null) return false
   const [start, end, left, advance] = hit.cluster
   const line = hit.printing[hit.entry].lines.findIndex(candidate => candidate.clusters.includes(hit.cluster as GeometryCluster))
   const reach = Math.min(CHIP_EDGE_PT, advance / 4)
   return stopsOnLine(hit.printing, hit.entry, line).some(stop => (stop.offset === start || stop.offset === end) && Math.abs(stop.position - x) <= reach
      && stop.position >= left - 1e-6 && stop.position <= left + advance + 1e-6)
}

/** True when a range holds exactly one chip. */
export function isChipRange(text: string, range: TextRange): boolean {
   return range.end - range.start === FIELD_CHIP_TEXT.length && text.slice(range.start, range.end) === FIELD_CHIP_TEXT
}

/** The one splice turning `before` into `after` (their common start and end kept), or null when they are equal. */
export function spliceBetween(before: string, after: string): TextSplice | null {
   if (before === after) return null
   let start = 0
   while (start < before.length && start < after.length && before[start] === after[start]) start += 1
   let end = 0
   while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1
   return { offset: start, deleteLength: before.length - start - end, insert: after.slice(start, after.length - end) }
}

/** Where an offset of one version of a field's text stands in another: rebased through the edits between them, as
 *  one splice. A position never lands inside a surrogate pair. */
export function rebaseBetween(from: string, to: string, offset: number): number {
   const splice = spliceBetween(from, to)
   const rebased = splice === null ? offset : rebaseOffset(offset, splice)
   const clamped = Math.min(Math.max(rebased, 0), to.length)
   const isInsidePair = clamped > 0 && clamped < to.length && /[\uD800-\uDBFF]/.test(to[clamped - 1]) && /[\uDC00-\uDFFF]/.test(to[clamped])
   return isInsidePair ? clamped - 1 : clamped
}
