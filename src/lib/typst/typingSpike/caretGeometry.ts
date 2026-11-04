/*
 * Caret lookups over the text geometry of a compile. A field prints once per copy and, in a band, once per page: a
 * printing is the run of pages one print of the field covers (a paragraph running on to the next page stays one
 * printing). An offset's caret stands before the first cluster it starts, else inside the cluster it splits (in
 * proportion), else after the last cluster it ends, so a boundary at a soft line break stands at the start of the
 * next line. A point takes the nearest boundary on its line; on a tie a cluster's start wins, then the smaller offset.
 */

// -- Type Imports --
import type { FieldGeometry, GeometryCluster, GeometryLine } from '../compilePreview'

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

// ##############
// # PUBLIC API #
// ##############

/** The printings of one field, copies and pages apart, in page order. */
export function printingsOf(fields: readonly FieldGeometry[], node: string, field: string): FieldPrinting[] {
   const printings: { copy: number[] | undefined; pages: FieldPrinting }[] = []
   for (const geometry of fields) {
      if (geometry.node !== node || geometry.field !== field) continue
      const first = Math.min(...clustersOf(geometry).map(cluster => cluster[0]))
      const open = printings.findLast(printing => sameCopy(printing.copy, geometry.copy))
      const previous = open?.pages[open.pages.length - 1]
      const previousEnd = previous === undefined ? 0 : Math.max(0, ...clustersOf(previous).map(cluster => cluster[1]))
      if (open !== undefined && previous !== undefined && previous.page < geometry.page && previousEnd > 0 && first >= previousEnd) {
         open.pages.push(geometry)
      } else {
         printings.push({ copy: geometry.copy, pages: [geometry] })
      }
   }
   return printings.map(printing => printing.pages)
}

/** Where the caret of an offset stands, or null when the printing holds no cluster at or around it. With
 *  `prefersEnd`, a boundary at a soft line break stands at the end of the line above instead. */
export function caretAt(printing: FieldPrinting, offset: number, prefersEnd = false): CaretPlace | null {
   const placed = placedClusters(printing)
   const ended = prefersEnd ? placed.findLast(({ cluster }) => cluster[1] === offset) : undefined
   if (ended !== undefined) return { entry: ended.entry, line: ended.line, x: ended.cluster[2] + ended.cluster[3] }
   const starting = placed.find(({ cluster }) => cluster[0] === offset && cluster[1] > cluster[0])
   if (starting !== undefined) return { entry: starting.entry, line: starting.line, x: starting.cluster[2] }
   const splitting = placed.find(({ cluster }) => cluster[0] < offset && offset < cluster[1])
   if (splitting !== undefined) {
      const [start, end, x, advance] = splitting.cluster
      return { entry: splitting.entry, line: splitting.line, x: x + (advance * (offset - start)) / (end - start) }
   }
   const ending = placed.findLast(({ cluster }) => cluster[1] === offset)
   return ending === undefined ? null : { entry: ending.entry, line: ending.line, x: ending.cluster[2] + ending.cluster[3] }
}

/** Where the caret of an offset stands, else at the nearest offset the printing places (a trailing space or line
 *  break prints no cluster); null only for a printing with no cluster at all. */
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

/** The printing a caret is drawn in: the one of its copy holding its page, else the copy's first. */
export function printingOfCaret(fields: readonly FieldGeometry[], node: string, field: string, copy: readonly number[] | undefined, page: number): FieldPrinting | null {
   const printings = printingsOf(fields, node, field).filter(printing => sameCopy(printing[0].copy, copy))
   return printings.find(pages => pages.some(entry => entry.page === page)) ?? printings[0] ?? null
}

/** The line of a page a height falls on: the one holding it, else the nearest. */
export function lineAt(field: FieldGeometry, y: number): number {
   const distance = (line: GeometryLine): number => (y < line.top ? line.top - y : y > line.top + line.height ? y - line.top - line.height : 0)
   let best = 0
   field.lines.forEach((line, index) => {
      if (distance(line) < distance(field.lines[best])) best = index
   })
   return best
}

/** The offset nearest an x on one line of a printing; `isBoundary` names the offsets a caret may stand at inside a
 *  cluster (code point boundaries). */
export function offsetOnLine(printing: FieldPrinting, entry: number, line: number, x: number, isBoundary: (offset: number) => boolean): number {
   const candidates: { position: number; offset: number; isStart: boolean }[] = []
   for (const [start, end, left, advance] of printing[entry].lines[line].clusters) {
      candidates.push({ position: left, offset: start, isStart: end > start }, { position: left + advance, offset: end, isStart: false })
      for (let inner = start + 1; inner < end; inner += 1) {
         if (isBoundary(inner)) candidates.push({ position: left + (advance * (inner - start)) / (end - start), offset: inner, isStart: false })
      }
   }
   const nearest = candidates.reduce<(typeof candidates)[number] | null>((best, candidate) => {
      if (best === null) return candidate
      const gap = Math.abs(candidate.position - x) - Math.abs(best.position - x)
      if (Math.abs(gap) > 1e-9) return gap < 0 ? candidate : best
      if (candidate.isStart !== best.isStart) return candidate.isStart ? candidate : best
      return candidate.offset < best.offset ? candidate : best
   }, null)
   return nearest?.offset ?? 0
}

/** A point on a field: the field, the copy it printed in, the printing and its page entry, and the offset there. */
export interface FieldHit {
   node:     string
   field:    string
   copy?:    number[]
   printing: FieldPrinting
   entry:    number
   offset:   number
}

/** The printing of any field a page point falls on: the line holding the point, its x within the line's reach.
 *  `textOf` gives a field's model text, for the boundaries inside a cluster. */
export function fieldAtPoint(
   fields: readonly FieldGeometry[],
   page:   number,
   x:      number,
   y:      number,
   textOf: (node: string, field: string) => string | null,
): FieldHit | null {
   for (const geometry of fields) {
      if (geometry.page !== page) continue
      const line = geometry.lines.findIndex(candidate => {
         const last = candidate.clusters[candidate.clusters.length - 1]
         return y >= candidate.top && y <= candidate.top + candidate.height && last !== undefined
            && x >= candidate.clusters[0][2] - 2 && x <= last[2] + last[3] + 2
      })
      if (line < 0) continue
      const printing = printingsOf(fields, geometry.node, geometry.field).find(pages => pages.includes(geometry))
      if (printing === undefined) continue
      const entry = printing.indexOf(geometry)
      const boundaries = new Set(codePointBoundaries(textOf(geometry.node, geometry.field) ?? ''))
      const offset = offsetOnLine(printing, entry, line, x, inner => boundaries.has(inner))
      return { node: geometry.node, field: geometry.field, ...(geometry.copy === undefined ? {} : { copy: geometry.copy }), printing, entry, offset }
   }
   return null
}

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
