/*
 * Where Up or Down goes from the first or last line of a field: to the field printed nearest above or below, not the
 * next one in reading order. The fields first printed in the nearest band of the page above or below (the nearest
 * field and every field whose box overlaps it on that page) are candidates, and the one under the carried x wins, so
 * Down in a table goes to the cell below in the same column and a field on the next page continues the column. A
 * reading order neighbour the shown compile placed nowhere (its page not walked yet) is entered as before, so its page
 * is asked for. Framework free.
 */

// -- Utils Imports --
import { regionsOfCopy } from './copyRegions'
import { geometryKeyOf } from './pageTextField'
import { printingOfCaret } from './textGeometry'

// -- Type Imports --
import type { ClickRegion, FieldGeometry } from './compilePreview'
import type { TypstDocument } from './model/types'
import type { FieldStop, ReadingStop } from './typableFields'

// #########
// # TYPES #
// #########

/** The line the caret leaves from: its page, and its top and height in page points. */
export interface CaretLine {
   page:   number
   top:    number
   height: number
}

/** A stop's box on the page it is entered on: its vertical extent there and its horizontal one, in page points. */
interface StopBox {
   page:   number
   top:    number
   bottom: number
   left:   number
   right:  number
}

// ###########
// # HELPERS #
// ###########

/** The box of a field's printing on its first page (`step` 1) or its last (`step` -1); null when nothing of it is
 *  placed. */
function fieldBoxOf(document: TypstDocument, pages: readonly FieldGeometry[], stop: FieldStop, step: -1 | 1): StopBox | null {
   const key = geometryKeyOf(document, stop.nodeId, stop.field)
   const printing = key === null ? null : printingOfCaret(pages, stop.nodeId, key, stop.copy ?? undefined, -1, stop.print)
   const entry = printing === null ? undefined : step === 1 ? printing[0] : printing[printing.length - 1]
   const clusters = entry?.lines.flatMap(line => line.clusters) ?? []
   if (entry === undefined || entry.lines.length === 0 || clusters.length === 0) return null
   return {
      page:   entry.page,
      top:    Math.min(...entry.lines.map(line => line.top)),
      bottom: Math.max(...entry.lines.map(line => line.top + line.height)),
      left:   Math.min(...clusters.map(cluster => cluster[2])),
      right:  Math.max(...clusters.map(cluster => cluster[2] + cluster[3])),
   }
}

/** The box of an image on its first page (`step` 1) or its last (`step` -1); null when the shown compile has none. */
function imageBoxOf(regions: readonly ClickRegion[], nodeId: string, step: -1 | 1): StopBox | null {
   let found: ClickRegion | null = null
   for (const region of regionsOfCopy(regions, nodeId, null)) {
      if (found === null || (step === 1 ? region.page < found.page : region.page > found.page)) found = region
   }
   return found === null ? null : { page: found.page, top: found.y, bottom: found.y + found.height, left: found.x, right: found.x + found.width }
}

function boxOf(document: TypstDocument, pages: readonly FieldGeometry[], regions: readonly ClickRegion[], stop: ReadingStop, step: -1 | 1): StopBox | null {
   return stop.kind === 'field' ? fieldBoxOf(document, pages, stop, step) : imageBoxOf(regions, stop.nodeId, step)
}

/** Whether a box lies past the caret's line in the way of `step`: below its middle going down, above it going up. */
function isPast(box: StopBox, line: CaretLine, step: -1 | 1): boolean {
   if (box.page !== line.page) return (box.page - line.page) * step > 0
   const middle = line.top + line.height / 2
   return step === 1 ? box.top >= middle : box.bottom <= middle
}

/** Whether `box` is nearer the caret than `best` in the way of `step`: an earlier page and a higher top going down,
 *  a later page and a lower bottom going up. */
function isNearer(box: StopBox, best: StopBox, step: -1 | 1): boolean {
   if (box.page !== best.page) return (best.page - box.page) * step > 0
   return step === 1 ? box.top < best.top : box.bottom > best.bottom
}

function overlaps(box: StopBox, other: StopBox): boolean {
   return box.page === other.page && box.top < other.bottom && box.bottom > other.top
}

/** The candidate under `x`: the one spanning it, else the rightmost one starting at or before it, else the leftmost;
 *  reading order breaks a tie. */
function underX<Candidate extends { box: StopBox }>(candidates: readonly Candidate[], x: number): Candidate | undefined {
   const spanning = candidates.find(candidate => candidate.box.left <= x && x <= candidate.box.right)
   if (spanning !== undefined) return spanning
   let before: Candidate | undefined
   for (const candidate of candidates) {
      if (candidate.box.left <= x && (before === undefined || candidate.box.left > before.box.left)) before = candidate
   }
   if (before !== undefined) return before
   let leftmost: Candidate | undefined
   for (const candidate of candidates) {
      if (leftmost === undefined || candidate.box.left < leftmost.box.left) leftmost = candidate
   }
   return leftmost
}

// ##############
// # PUBLIC API #
// ##############

/**
 * The stop Up (`step` -1) or Down (`step` 1) goes to from the stop at `fromIndex` of `stops` (the reading order),
 * leaving from `line` and aiming at `goalX`; undefined when there is none. A stop on the caret's page wins over a
 * reading order neighbour placed nowhere; past the page that neighbour wins, so a field on a page not walked yet is
 * entered in reading order.
 */
export function verticalNeighbour(
   document: TypstDocument, stops: readonly ReadingStop[], fromIndex: number, line: CaretLine, goalX: number, step: -1 | 1,
   pages: readonly FieldGeometry[], regions: readonly ClickRegion[],
): ReadingStop | undefined {
   const candidates: { stop: ReadingStop; box: StopBox }[] = []
   stops.forEach((stop, index) => {
      if (index === fromIndex) return
      const box = boxOf(document, pages, regions, stop, step)
      if (box !== null && isPast(box, line, step)) candidates.push({ stop, box })
   })
   let nearest: StopBox | undefined
   for (const { box } of candidates) {
      if (nearest === undefined || isNearer(box, nearest, step)) nearest = box
   }
   const neighbour = stops[fromIndex + step]
   const isNeighbourUnplaced = neighbour !== undefined && boxOf(document, pages, regions, neighbour, step) === null
   if (nearest === undefined) return isNeighbourUnplaced ? neighbour : undefined
   if (nearest.page !== line.page && isNeighbourUnplaced) return neighbour
   const band = nearest
   return underX(candidates.filter(candidate => overlaps(candidate.box, band)), goalX)?.stop
}
