/*
 * The lengths the Block panel shows and sets in millimetres: a stored length read in millimetres, and a typed
 * value stored as one, to a tenth.
 */

// -- Lib Imports --
import { lengthToPt, ptToMm } from './pageContentArea'

// -- Type Imports --
import type { Length } from './model/types'

export function millimetresOf(length: Length | undefined): number | null {
   return length === undefined ? null : ptToMm(lengthToPt(length))
}

export function millimetreLength(value: number): Length {
   return { unit: 'mm', value: Math.round(value * 10) / 10 }
}
