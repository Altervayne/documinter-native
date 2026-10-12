/*
 * Margins against the paper they print on. A new page gets Typst's own automatic ratio (2.5 / 21 of the shorter
 * side) rounded to 0.5 mm and capped at the 20 mm default, so A4, US Letter and the slides keep 20 mm while a
 * business card gets 6.5 mm. A new document made while lengths show in another unit lands on that unit's round
 * values (20 mm reads 0.75 in, not 0.79 in). Kept margins that leave less than SMALL_TEXT_ROOM_MM of text across or
 * down are worth a warning.
 */

// -- Utils Imports --
import { roundedMarginMm } from '../lengthUnits'

// -- Type Imports --
import type { PageMargins } from '../format'
import type { LengthUnit } from '../lengthUnits'
import type { PaperDimensions } from './paperCatalog'

// #############
// # CONSTANTS #
// #############

const DEFAULT_MARGIN_MM = 20

export const SMALL_TEXT_ROOM_MM = 30

// ##############
// # PUBLIC API #
// ##############

/** The margin every side of a new page on paper of `size` gets, in millimetres. */
export function scaledMarginMm(size: PaperDimensions): number {
   const automatic = Math.min(size.width, size.height) * 2.5 / 21
   return Math.min(DEFAULT_MARGIN_MM, Math.round(automatic * 2) / 2)
}

/** The same scaled margin on all four sides. */
export function scaledMargins(size: PaperDimensions): PageMargins {
   return sameMargins(scaledMarginMm(size))
}

/** The margin every side of a new document gets: the scaled margin on the unit's round values. */
export function newDocumentMarginMm(size: PaperDimensions, unit: LengthUnit): number {
   return roundedMarginMm(scaledMarginMm(size), unit)
}

export function newDocumentMargins(size: PaperDimensions, unit: LengthUnit): PageMargins {
   return sameMargins(newDocumentMarginMm(size, unit))
}

function sameMargins(margin: number): PageMargins {
   return { top: margin, right: margin, bottom: margin, left: margin }
}

/** The room `margins` leave for text on paper of `size`, in millimetres; negative when they overlap. */
export function textRoomMm(size: PaperDimensions, margins: PageMargins): PaperDimensions {
   return { width: size.width - margins.left - margins.right, height: size.height - margins.top - margins.bottom }
}

export function isTextRoomSmall(room: PaperDimensions): boolean {
   return room.width < SMALL_TEXT_ROOM_MM || room.height < SMALL_TEXT_ROOM_MM
}
