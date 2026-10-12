/*
 * The model lengths the Block panel's length fields show: a millimetre or point length as it is stored, an em as
 * the millimetres it prints at.
 */

// -- Lib Imports --
import { lengthToPt, ptToMm } from './pageContentArea'

// -- Type Imports --
import type { Length } from './model/types'
import type { StoredLength } from '../lengthUnits'

export function storedLengthOf(length: Length | undefined): StoredLength | null {
   if (length === undefined) return null
   return length.unit === 'em' ? { unit: 'mm', value: ptToMm(lengthToPt(length)) } : length
}
