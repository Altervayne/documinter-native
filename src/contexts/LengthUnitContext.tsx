/*
 * The unit lengths show in, app-wide: App holds it (stored in the app settings) and provides it here, so the
 * Block panel, the page setup, the paper cards and the canvas readouts read one value. Outside App it is
 * millimetres and cannot be changed.
 */

// -- React Imports --
import { createContext, useContext } from 'react'

// -- Type Imports --
import type { LengthUnit } from '../lib/lengthUnits'

export interface LengthUnitControls {
   unit:    LengthUnit
   setUnit: (unit: LengthUnit) => void
}

const FIXED_MILLIMETRES: LengthUnitControls = { unit: 'mm', setUnit: () => {} }

export const LengthUnitContext = createContext<LengthUnitControls>(FIXED_MILLIMETRES)

export function useLengthUnit(): LengthUnitControls {
   return useContext(LengthUnitContext)
}
