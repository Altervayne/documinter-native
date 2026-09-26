/*
 * The width handles of a flow leaf on the page. A leaf keeps its alignment when its width changes, so a handle
 * sits only on an edge that follows the width: a left-aligned leaf grows to the east, a right-aligned one to the
 * west, and a centered one on both sides at once, its two edges mirrored. The dragged edge snaps to the common
 * fractions of the leaf's container and to the edges of the other boxes on the page. Everything is in page points.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { HorizontalSide } from './model/placedAnchors'

// -- Utils Imports --
import { ptToMm } from './pageContentArea'
import { containerWidthOf } from './regionGeometry'

// #########
// # TYPES #
// #########

export type WidthHandle = 'east' | 'west'

/** A horizontal extent in page points. */
export interface Span {
   x:     number
   width: number
}

/** A dragged width after snapping: the percentage, and whether a stop caught it. */
export interface SnappedWidth {
   percent: number
   snapped: boolean
}

// #############
// # CONSTANTS #
// #############

/** The fractions of the container a dragged width snaps to. */
export const WIDTH_STOPS_PERCENT: readonly number[] = [25, 100 / 3, 50, 200 / 3, 75, 100]

// ###########
// # HELPERS #
// ###########

function clamp(value: number, min: number, max: number): number {
   return Math.max(min, Math.min(max, value))
}

function toTenth(value: number): number {
   return Math.round(value * 10) / 10
}

// ##############
// # PUBLIC API #
// ##############

/** The handles a leaf aligned on `side` shows: the edges that move when its width changes. */
export function widthHandlesOf(side: HorizontalSide): readonly WidthHandle[] {
   if (side === 'left') return ['east']
   if (side === 'right') return ['west']
   return ['west', 'east']
}

/** The extent a leaf is laid out in, read back from its region, its alignment and its width percentage. */
export function leafContainerSpan(region: Pick<ClickRegion, 'x' | 'width' | 'containerWidth'>, side: HorizontalSide, widthPercent: number): Span {
   const width = containerWidthOf(region, widthPercent)
   if (side === 'left') return { x: region.x, width }
   if (side === 'right') return { x: region.x + region.width - width, width }
   return { x: region.x + (region.width - width) / 2, width }
}

/** The leaf's extent at `percent` of its container, at its alignment. */
export function spanAtPercent(container: Span, side: HorizontalSide, percent: number): Span {
   const width = container.width * percent / 100
   if (side === 'left') return { x: container.x, width }
   if (side === 'right') return { x: container.x + container.width - width, width }
   return { x: container.x + (container.width - width) / 2, width }
}

/** Where a handle sits on a span. */
export function handleEdge(span: Span, handle: WidthHandle): number {
   return handle === 'east' ? span.x + span.width : span.x
}

/** The width percentage that puts the dragged edge at `edgeX`, unclamped. A centered leaf grows by twice the
 *  distance its edge moves, since the opposite edge mirrors it. */
export function percentAtEdge(edgeX: number, handle: WidthHandle, side: HorizontalSide, container: Span): number {
   if (container.width <= 0) return 100
   const width = side === 'center'
      ? 2 * (handle === 'east' ? edgeX - (container.x + container.width / 2) : container.x + container.width / 2 - edgeX)
      : handle === 'east' ? edgeX - container.x : container.x + container.width - edgeX
   return width / container.width * 100
}

/** The widths that line a moving edge up with an edge of another box. A centered leaf checks both of its edges. */
export function edgeStopsPercent(boxes: readonly Span[], handle: WidthHandle, side: HorizontalSide, container: Span): number[] {
   const handles: readonly WidthHandle[] = side === 'center' ? ['west', 'east'] : [handle]
   const stops: number[] = []
   for (const box of boxes) {
      for (const edge of [box.x, box.x + box.width]) {
         for (const moving of handles) {
            const percent = percentAtEdge(edge, moving, side, container)
            if (percent > 0 && percent < 100) stops.push(percent)
         }
      }
   }
   return stops
}

/** How far from a stop, in percent of the container, `thresholdPx` of edge travel reaches on screen. A centered
 *  leaf's width moves twice as fast as its edge. */
export function snapThresholdPercent(side: HorizontalSide, containerWidthPx: number, thresholdPx: number): number {
   if (containerWidthPx <= 0) return 0
   return thresholdPx * (side === 'center' ? 2 : 1) / containerWidthPx * 100
}

/** A dragged width: the nearest stop within `thresholdPercent` (to the tenth), else a whole percent, clamped to
 *  `[min, max]`. `free` (Alt held) skips the stops. */
export function snapWidthPercent(raw: number, stops: readonly number[], thresholdPercent: number, free: boolean, min: number, max: number): SnappedWidth {
   if (!free) {
      let nearest: number | null = null
      for (const stop of stops) {
         if (stop < min || stop > max || Math.abs(stop - raw) > thresholdPercent) continue
         if (nearest === null || Math.abs(stop - raw) < Math.abs(nearest - raw)) nearest = stop
      }
      if (nearest !== null) return { percent: toTenth(nearest), snapped: true }
   }
   return { percent: clamp(Math.round(raw), min, max), snapped: false }
}

/** The readout under a dragged edge: `template` with the whole percent and the width in millimetres, to the
 *  tenth, written with the language's decimal separator. */
export function widthReadout(template: string, percent: number, widthPt: number, decimalSeparator: string): string {
   const millimetres = ptToMm(widthPt).toFixed(1).replace('.', decimalSeparator)
   return template.replace('{percent}', () => String(Math.round(percent))).replace('{mm}', () => millimetres)
}

/** The width percentage a leaf stores: none at full width. */
export function storedWidthPercent(percent: number): number | undefined {
   return percent >= 100 ? undefined : percent
}
