/*
 * Where the columns of a grid or a table sit on a page, as far as the page can tell. Shares, percentages and
 * lengths resolve the way Typst resolves them (see regionGeometry.ts), so their boundaries follow the model at once.
 * An `auto` column is as wide as its content, which only the compile knows: its width comes from the vertical lines
 * a table draws (the preview probes every edge of a table, whatever its lines print), and without them it is
 * unknown. A boundary is resolved when its position and the widths a drag needs are known; an unresolved one carries
 * an estimate, for a grid's dimmed line that says why it cannot be dragged. Everything is in page points.
 */

// -- Type Imports --
import type { HorizontalSide } from './model/placedAnchors'
import type { TrackSize } from './model/types'
import type { Span } from './widthResize'
import type { LengthFormat } from '../lengthUnits'

// -- Utils Imports --
import { decimalText, formatLengthPt } from '../lengthUnits'
import { lengthToPt } from './pageContentArea'

// #########
// # TYPES #
// #########

/** How the Block panel names a column's width: fits its content, takes a share of the space left, or fixed. A
 *  percentage is a fixed width. */
export type ColumnKind = 'auto' | 'share' | 'fixed'

export interface ColumnLayoutInput {
   /** The tracks as the model holds them now. */
   tracks:   readonly TrackSize[]
   /** The extent the grid or the table is laid out in. */
   span:     Span
   gutterPt: number
   /** The x of each vertical line the table draws on this page, its outer edges included; null without strokes. */
   lines:    readonly number[] | null
   /** Whether `lines` were drawn from `tracks` as they are now (the page is not trailing an edit). */
   isDrawn:  boolean
   /** Where a table narrower than its span sits; a grid starts at the left. */
   side:     HorizontalSide
}

/** The boundary between column `index` and `index + 1`: where its divider sits (the middle of the gutter), and
 *  whether the page resolves it. An unresolved boundary's x is an estimate. */
export interface ColumnBoundary {
   index:    number
   x:        number
   resolved: boolean
}

export interface ColumnLayout {
   /** Each column's width where the page knows it. */
   widthsPt:    (number | null)[]
   /** Each column's width, estimated where unknown (an unknown `auto` counted as one share). */
   estimatesPt: number[]
   boundaries:  ColumnBoundary[]
}

/** A dragged boundary after snapping: its x, and whether a stop caught it. */
export interface SnappedBoundary {
   x:       number
   snapped: boolean
}

/** The words of a width chip, from the active language. */
export interface ColumnChipWords {
   share:            string
   percent:          string
   auto:             string
   fixed:            string
   chip:             string
   lengthFormat:     LengthFormat
}

// #############
// # CONSTANTS #
// #############

/** The fractions of a pair of columns a dragged boundary snaps to. */
const PAIR_STOPS: readonly number[] = [1 / 3, 1 / 2, 2 / 3]

// Two lines closer than this are one edge.
const SAME_EDGE_PT = 0.01

// ###########
// # HELPERS #
// ###########

function sum(values: readonly number[]): number {
   return values.reduce((total, value) => total + value, 0)
}

/** The lines as column edges when there is one per edge, ascending; null otherwise. */
function columnEdges(lines: readonly number[] | null, count: number): number[] | null {
   if (lines === null || lines.length !== count + 1) return null
   const edges = [...lines].sort((first, second) => first - second)
   return edges.every((edge, index) => index === 0 || edge - edges[index - 1] > SAME_EDGE_PT) ? edges : null
}

/** Where a grid or a table `totalPt` wide starts in `span`: at the start when it fills the span, else at its side. */
function startIn(span: Span, totalPt: number, side: HorizontalSide, fills: boolean): number {
   if (fills || side === 'left') return span.x
   return side === 'right' ? span.x + span.width - totalPt : span.x + (span.width - totalPt) / 2
}

/** Each column's width with every width known but the shares: the shares take what is left of the span. */
function sharedWidths(tracks: readonly TrackSize[], known: readonly (number | null)[], span: Span, gutterPt: number, unknownAsShare: boolean): number[] {
   const share = (index: number): number => {
      const track = tracks[index]
      if (track.kind === 'fr') return track.value
      return unknownAsShare && known[index] === null ? 1 : 0
   }
   const fixedTotal = sum(known.map(width => width ?? 0))
   const shareTotal = sum(tracks.map((_track, index) => share(index)))
   const remaining = Math.max(0, span.width - fixedTotal - gutterPt * Math.max(0, tracks.length - 1))
   return tracks.map((_track, index) => known[index] ?? (shareTotal > 0 ? remaining * share(index) / shareTotal : 0))
}

// ##############
// # PUBLIC API #
// ##############

export function columnKindOf(track: TrackSize): ColumnKind {
   return track.kind === 'auto' ? 'auto' : track.kind === 'fr' ? 'share' : 'fixed'
}

/** Whether a track is the only share of its tracks: it takes whatever is left, so its value never needs to move. */
export function isLoneShare(tracks: readonly TrackSize[], index: number): boolean {
   return tracks[index]?.kind === 'fr' && tracks.filter(track => track.kind === 'fr').length === 1
}

/** The columns of a grid or a table on one page, and which of their boundaries the page resolves. */
export function columnLayout({ tracks, span, gutterPt, lines, isDrawn, side }: ColumnLayoutInput): ColumnLayout {
   const count = tracks.length
   const edges = columnEdges(lines, count)
   // Lines drawn from the tracks as they are give every column exactly.
   if (edges !== null && isDrawn) {
      const widths = tracks.map((_track, index) => edges[index + 1] - edges[index])
      return {
         widthsPt:    widths,
         estimatesPt: widths,
         boundaries:  tracks.slice(1).map((_track, index) => ({ index, x: edges[index + 1], resolved: true })),
      }
   }
   const fills = tracks.some(track => track.kind === 'fr')
   // A length, a percentage of the span, or an auto column as wide as the page last drew it.
   const known = tracks.map((track, index): number | null => {
      switch (track.kind) {
         case 'length':  return lengthToPt(track.length)
         case 'percent': return span.width * track.value / 100
         case 'auto':    return edges === null ? null : edges[index + 1] - edges[index]
         case 'fr':      return null
      }
   })
   const isAutoUnknown = tracks.some((track, index) => track.kind === 'auto' && known[index] === null)
   const gutters = gutterPt * Math.max(0, count - 1)

   if (!isAutoUnknown) {
      const widths = sharedWidths(tracks, known, span, gutterPt, false)
      let x = startIn(span, sum(widths) + gutters, side, fills)
      const boundaries = widths.slice(0, -1).map((width, index) => {
         x += width
         const boundary = { index, x: x + gutterPt / 2, resolved: true }
         x += gutterPt
         return boundary
      })
      return { widthsPt: widths, estimatesPt: widths, boundaries }
   }

   const estimates = sharedWidths(tracks, known, span, gutterPt, true)
   const estimatedStart = startIn(span, sum(estimates) + gutters, side, fills)
   const isStartKnown = fills || side === 'left'
   const isEndKnown = fills || side === 'right'
   const isNeeded = (index: number): boolean => known[index] !== null || isLoneShare(tracks, index)
   const boundaries: ColumnBoundary[] = []
   let x = estimatedStart
   for (let index = 0; index < count - 1; index += 1) {
      x += estimates[index]
      const fromStart = isStartKnown && known.slice(0, index + 1).every(width => width !== null)
      const fromEnd = isEndKnown && known.slice(index + 1).every(width => width !== null)
      let at = x + gutterPt / 2
      if (fromStart) at = span.x + sum(known.slice(0, index + 1).map(width => width ?? 0)) + gutterPt * index + gutterPt / 2
      else if (fromEnd) at = span.x + span.width - sum(known.slice(index + 1).map(width => width ?? 0)) - gutterPt * (count - index - 2) - gutterPt / 2
      boundaries.push({ index, x: at, resolved: (fromStart || fromEnd) && isNeeded(index) && isNeeded(index + 1) })
      x += gutterPt
   }
   return { widthsPt: known, estimatesPt: estimates, boundaries }
}

/** Each column's extent in a layout, the gutters left out: between the boundaries around it, its width estimated
 *  where the page does not know it. */
export function columnSpans(layout: ColumnLayout, span: Span, gutterPt: number): Span[] {
   const count = layout.estimatesPt.length
   return layout.estimatesPt.map((width, index) => {
      if (index < count - 1) return { x: layout.boundaries[index].x - gutterPt / 2 - width, width }
      return { x: count > 1 ? layout.boundaries[count - 2].x + gutterPt / 2 : span.x, width }
   })
}

/** The x a dragged boundary snaps to at a third, a half and two thirds of its pair of columns, given the left
 *  column's start and both widths. */
export function pairStops(leftStartPt: number, leftWidthPt: number, rightWidthPt: number, gutterPt: number): number[] {
   return PAIR_STOPS.map(fraction => leftStartPt + (leftWidthPt + rightWidthPt) * fraction + gutterPt / 2)
}

/** A dragged boundary at `rawX`: the nearest stop within `thresholdPt`, else where the pointer is. `free` (Alt held,
 *  or snapping off) skips the stops. */
export function snapBoundary(rawX: number, stops: readonly number[], thresholdPt: number, free: boolean): SnappedBoundary {
   if (!free) {
      let nearest: number | null = null
      for (const stop of stops) {
         if (Math.abs(stop - rawX) > thresholdPt) continue
         if (nearest === null || Math.abs(stop - rawX) < Math.abs(nearest - rawX)) nearest = stop
      }
      if (nearest !== null) return { x: nearest, snapped: true }
   }
   return { x: rawX, snapped: false }
}

/** How a column reads on a chip: "1.2fr, 86.4 mm", "auto, 15 mm", or the kind alone where the width is unknown. */
export function columnChipText(track: TrackSize, widthPt: number | null, words: ColumnChipWords): string {
   const decimal = (value: number): string => decimalText(value, 2, words.lengthFormat.decimalSeparator)
   const kind = track.kind === 'fr'
      ? words.share.replace('{share}', () => decimal(track.value))
      : track.kind === 'percent'
         ? words.percent.replace('{percent}', () => decimal(track.value))
         : track.kind === 'auto' ? words.auto : words.fixed
   if (widthPt === null) return kind
   return words.chip.replace('{kind}', () => kind).replace('{length}', () => formatLengthPt(widthPt, words.lengthFormat))
}
