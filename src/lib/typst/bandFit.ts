/*
 * How a block written into a header or footer band keeps to the band's room, so nothing it holds runs off the
 * paper. A figure (an image, a graph, a diagram) written straight into the band that would stand taller than the
 * room is written at the room's height instead, its width following its shape; inside a grid, columns or a placed
 * item of the band its width is not known here, so only a display height of its own is held to the room. An empty
 * leaf keeps a blank box no taller than the room wherever it sits in the band. Anywhere else nothing changes.
 */

// -- Type Imports --
import type { TypstImageOptions } from './emitBlock'
import type { PageMaster } from './model/types'
import type { ResolvedLook } from './styles/resolve'
import type { TemplateBand } from './templateDropTarget'

// -- Utils Imports --
import { bandLayoutRect } from './bandRoom'
import { paperSizeOf } from './pageContentArea'

// #########
// # TYPES #
// #########

/** A band's room as the nodes written into it see it: its height, the width a figure straight in it takes its
 *  percentage of (null inside a container of the band), and the size of an em there. Points. */
export interface BandFit {
   heightPt: number
   widthPt:  number | null
   emPt:     number
}

// #############
// # CONSTANTS #
// #############

// The width and height a viewBox gives an SVG, whatever its origin.
const VIEW_BOX = /viewBox="\s*[-\d.eE]+[\s,]+[-\d.eE]+[\s,]+([\d.eE]+)[\s,]+([\d.eE]+)\s*"/

// A figure this close to the room still fits it, in points.
const FIT_TOLERANCE_PT = 0.01

// ###########
// # HELPERS #
// ###########

/** Points to the hundredth, rounded down so a capped box never ends past the room. */
function hundredthsDown(points: number): number {
   return Math.floor(points * 100) / 100
}

// ##############
// # PUBLIC API #
// ##############

/** The room of `band` on the pages of `master`, where an em is `emPt`. */
export function bandFitOf(master: PageMaster, band: TemplateBand, emPt: number): BandFit {
   const room = bandLayoutRect(master, band, paperSizeOf(master))
   return { heightPt: room.height, widthPt: room.width, emPt }
}

/** The room as the nodes inside a container of the band see it: the height alone. */
export function nestedBandFit(band: BandFit | undefined): BandFit | undefined {
   return band === undefined ? undefined : { ...band, widthPt: null }
}

/** The room left to the picture of a captioned image: what its caption takes is one line under its gap. */
export function captionedBandFit(band: BandFit, caption: ResolvedLook): BandFit {
   return { ...band, heightPt: Math.max(FIT_TOLERANCE_PT, band.heightPt - caption.spaceAbovePt.value - caption.sizePt.value) }
}

/** The height of a blank box `heightEm` tall, held to the band's room: the em length as it is when it fits. */
export function blankHeightIn(band: BandFit | undefined, heightEm: number): string {
   if (band === undefined || heightEm * band.emPt <= band.heightPt + FIT_TOLERANCE_PT) return `${heightEm}em`
   return `${hundredthsDown(band.heightPt)}pt`
}

/** A figure's sizing held to the band's room. `aspect` is its height over its width. A figure standing taller
 *  than the room is written at the room's height, its width following; one filling a frame, or whose height is
 *  not known, is written as it is. */
export function figureSizingIn(band: BandFit | undefined, sizing: TypstImageOptions, aspect: number | null): TypstImageOptions {
   if (band === undefined || sizing.heightPercent !== undefined) return sizing
   let height: number | null = null
   if (sizing.heightPt !== undefined) height = sizing.heightPt
   else if (aspect !== null && band.widthPt !== null) height = (sizing.widthPercent ?? 100) / 100 * band.widthPt * aspect
   if (height === null || height <= band.heightPt + FIT_TOLERANCE_PT) return sizing
   return { ...(sizing.align === undefined ? {} : { align: sizing.align }), heightPt: hundredthsDown(band.heightPt) }
}

/** An SVG's height over its width, read off its viewBox; null without one. */
export function svgAspect(svg: string): number | null {
   const match = VIEW_BOX.exec(svg)
   if (match === null) return null
   const width = Number.parseFloat(match[1])
   const height = Number.parseFloat(match[2])
   return width > 0 && height > 0 ? height / width : null
}
