/*
 * The model lengths the Block panel's length fields show: a millimetre or point length as it is stored, an em as
 * the millimetres it prints at. Also the sides a placed frame's size fields take, here and in the position footer.
 */

// -- Lib Imports --
import { lengthToPt, ptToMm } from './pageContentArea'
import { CUSTOM_PAPER_MAX_MM } from './paperCatalog'

// -- Type Imports --
import type { Length } from './model/types'
import type { StoredLength } from '../lengthUnits'

// A frame side the size fields take; the resize handles keep the same floor.
export const FRAME_SIZE_RANGE = { minMm: 5, maxMm: CUSTOM_PAPER_MAX_MM }

export function storedLengthOf(length: Length | undefined): StoredLength | null {
   if (length === undefined) return null
   return length.unit === 'em' ? { unit: 'mm', value: ptToMm(lengthToPt(length)) } : length
}
