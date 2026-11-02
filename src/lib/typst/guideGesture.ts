/*
 * Where a ruler guide lands while it is dragged on the Typst page: the page under the pointer (a horizontal guide
 * needs the pointer over a page's height, a vertical one over its width), the lines it snaps to on that page, and the
 * position it takes. Within 6 screen pixels of a line (the paper's edges and center, the margins, every drawn box
 * edge and the other guides) it snaps; otherwise it lands on the ruler's smallest visible tick, and Alt places it
 * freely to the tenth of a millimetre. Over a ruler or off the paper, a dragged guide is on its way out.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { PageGuide } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { PaperDimensions } from './paperCatalog'
import type { LengthUnit } from '../lengthUnits'

// -- Utils Imports --
import { guideMillimetres } from './model/guideOperations'
import { PT_PER_MM } from './pageContentArea'
import { quantize, tickPlan } from './rulerScale'
import { rotatedBounds, unrotatedRect } from './placedGeometry'

// #############
// # CONSTANTS #
// #############

/** How close on screen a dragged guide has to come to a line to be caught by it. */
export const GUIDE_SNAP_PX = 6

/** Pointer travel before a press on a ruler or a guide becomes a drag. */
export const GUIDE_ACTIVATION_PX = 3

// Where Alt places a guide: to the tenth of a millimetre.
const FREE_STEP_MM = 0.1

// #########
// # TYPES #
// #########

export type GuideAxis = PageGuide['axis']

/** A drawn page on screen, as a guide drag reads it: its index, the template it is laid out with, its box in client
 *  pixels and its paper in points. */
export interface GuidePageBox {
   index:    number
   masterId: string
   left:     number
   top:      number
   width:    number
   height:   number
   widthPt:  number
   heightPt: number
}

/** Where a dragged guide is: over a page of a template it may land on, with the pointer's distance from the paper's
 *  edge along the guide's axis in points; off the paper or over a ruler; or over a page of another template. */
export type GuidePlace =
   | { kind: 'page'; page: GuidePageBox; rawPt: number }
   | { kind: 'off' }
   | { kind: 'elsewhere' }

/** What a dragged guide's lines are taken from on one page. */
export interface GuideLinesInput {
   axis:        GuideAxis
   page:        PageSize
   contentArea: PageRect
   /** The regions drawn on the page. */
   regions:     readonly ClickRegion[]
   /** The page template's shown guides; the dragged one is left out by `exceptId`. */
   guides:      readonly PageGuide[]
   exceptId:    string | null
}

/** Where a dragged guide lands on its page, in millimetres, and whether a line caught it. */
export interface GuideDrop {
   mm:      number
   snapped: boolean
}

interface GuideDropInput {
   axis:     GuideAxis
   rawPt:    number
   page:     PageSize
   /** The lines the guide snaps to, in points along its axis. */
   lines:    readonly number[]
   pxPerPt:  number
   unit:     LengthUnit
   /** Alt: no snapping, no ticks. */
   free:     boolean
   /** The Snap toggle: off, the guide still lands on the ticks. */
   snapping: boolean
}

// ##############
// # PUBLIC API #
// ##############

/** The page's length along the axis a guide is measured on: its width for a vertical guide, its height otherwise. */
export function guideExtentPt(axis: GuideAxis, page: PageSize): number {
   return axis === 'vertical' ? page.widthPt : page.heightPt
}

/** A drawn page's paper in millimetres, which a percent guide on it is a percent of. */
export function pagePaperMm(page: PageSize): PaperDimensions {
   return { width: page.widthPt / PT_PER_MM, height: page.heightPt / PT_PER_MM }
}

/** Where a guide is dragged with the pointer at (`clientX`, `clientY`). `overRuler` is true while the pointer is
 *  over a ruler. `masterId` keeps a moved guide on the pages of its own template; a new guide (null) takes the
 *  template of the page it is over. */
export function guidePlaceAt(axis: GuideAxis, pages: readonly GuidePageBox[], clientX: number, clientY: number, overRuler: boolean, masterId: string | null): GuidePlace {
   if (overRuler || pages.length === 0) return { kind: 'off' }
   const page = axis === 'horizontal'
      ? pages.find(candidate => clientY >= candidate.top && clientY <= candidate.top + candidate.height)
      : nearestPage(pages, clientY)
   if (page === undefined) return { kind: 'off' }
   const pxPerPt = page.width / page.widthPt
   const along = axis === 'horizontal' ? clientY - page.top : clientX - page.left
   const extent = axis === 'horizontal' ? page.height : page.width
   if (along < 0 || along > extent) return { kind: 'off' }
   if (masterId !== null && page.masterId !== masterId) return { kind: 'elsewhere' }
   return { kind: 'page', page, rawPt: along / pxPerPt }
}

/** The lines a dragged guide snaps to on a page, in points along its axis: the paper's edges and center, the
 *  margins, every drawn box's edges (a grid's or table's inner lines included) and the template's other guides. */
export function guideSnapLines({ axis, page, contentArea, regions, guides, exceptId }: GuideLinesInput): number[] {
   const isVertical = axis === 'vertical'
   const extent = guideExtentPt(axis, page)
   const lines = isVertical
      ? [0, extent, extent / 2, contentArea.x, contentArea.x + contentArea.width]
      : [0, extent, extent / 2, contentArea.y, contentArea.y + contentArea.height]
   for (const region of regions) {
      const box = region.frame === undefined ? region : rotatedBounds(unrotatedRect(region.frame), region.frame.rotation)
      if (isVertical) lines.push(box.x, box.x + box.width, ...(region.columnLines ?? []))
      else lines.push(box.y, box.y + box.height, ...(region.rowLines ?? []))
   }
   const paper = pagePaperMm(page)
   for (const guide of guides) {
      if (guide.axis === axis && guide.id !== exceptId) lines.push(guideMillimetres(guide, paper) * PT_PER_MM)
   }
   return lines
}

/** Where a guide dragged to `rawPt` lands, held on the paper: on the nearest line within GUIDE_SNAP_PX, else on the
 *  ruler's smallest visible tick in the unit; Alt places it to the tenth of a millimetre. */
export function guideDropAt({ axis, rawPt, page, lines, pxPerPt, unit, free, snapping }: GuideDropInput): GuideDrop {
   const extentPt = guideExtentPt(axis, page)
   const clampedPt = Math.min(extentPt, Math.max(0, rawPt))
   const extentMm = extentPt / PT_PER_MM
   if (free) return { mm: Math.min(extentMm, Math.round(clampedPt / PT_PER_MM / FREE_STEP_MM) * FREE_STEP_MM), snapped: false }
   if (snapping) {
      const caught = nearestLine(clampedPt, lines, GUIDE_SNAP_PX / pxPerPt)
      if (caught !== null) return { mm: caught / PT_PER_MM, snapped: true }
   }
   const plan = tickPlan(unit, pxPerPt * PT_PER_MM)
   return { mm: Math.min(extentMm, Math.max(0, quantize(clampedPt / PT_PER_MM, plan))), snapped: false }
}

/** Which way an arrow key nudges a guide of `axis`: the left and right arrows a vertical guide, up and down a
 *  horizontal one; null for any other key. */
export function guideNudgeDirection(key: string, axis: GuideAxis): 1 | -1 | null {
   if (axis === 'vertical') return key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : null
   return key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : null
}

/** A guide at `mm` nudged `stepMm` in `direction`, held on the paper and kept to the thousandth. */
export function nudgedGuideMm(mm: number, direction: 1 | -1, stepMm: number, extentMm: number): number {
   return Math.min(extentMm, Math.max(0, Math.round((mm + direction * stepMm) * 1000) / 1000))
}

/** The nudge step: one minor tick of the ruler in the unit at the page's scale, ten with Shift. */
export function guideNudgeStepMm(unit: LengthUnit, pxPerPt: number, isLarge: boolean): number {
   return tickPlan(unit, pxPerPt * PT_PER_MM).minorMm * (isLarge ? 10 : 1)
}

// ###########
// # HELPERS #
// ###########

function nearestPage(pages: readonly GuidePageBox[], clientY: number): GuidePageBox | undefined {
   let nearest: { page: GuidePageBox; distance: number } | undefined
   for (const page of pages) {
      const distance = clientY < page.top ? page.top - clientY : clientY > page.top + page.height ? clientY - page.top - page.height : 0
      if (nearest === undefined || distance < nearest.distance) nearest = { page, distance }
   }
   return nearest?.page
}

function nearestLine(value: number, lines: readonly number[], threshold: number): number | null {
   let best: number | null = null
   for (const line of lines) {
      if (Math.abs(line - value) <= threshold && (best === null || Math.abs(line - value) < Math.abs(best - value))) best = line
   }
   return best
}
