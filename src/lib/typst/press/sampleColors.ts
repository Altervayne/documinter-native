/*
 * How the Sample data window reads and writes a Color value: the 8 digit form its color picker works in, the form a
 * pick is written back as, and the colors a sample holds (the picker's "In this sample" swatches).
 */

// -- Utils Imports --
import { hexColorOf } from '../model/dataValues'
import { readJsonObject } from '../model/jsonText'
import { typedValues } from '../model/sampleTypedValues'

// -- Type Imports --
import type { JsonValue } from '../model/jsonText'
import type { PressLayer } from '../model/types'

/** The color a picker opens on for a value that is not one. */
const OPAQUE_BLACK = '#000000ff'

const OPAQUE_ALPHA = 'ff'

/** A value's color as the picker takes it: `#rrggbbaa` in lower case, opaque black for a value that is no color. */
export function pickerHexOf(value: JsonValue | undefined): string {
   const hex = hexColorOf(value)
   if (hex === null) return OPAQUE_BLACK
   return hex.length === 7 ? `${hex}${OPAQUE_ALPHA}` : hex
}

/** What a pick is written as: `#rrggbb` when opaque, `#rrggbbaa` otherwise, in lower case. */
export function writtenColor(pickerHex: string): string {
   const hex = pickerHex.toLowerCase()
   return hex.length === 9 && hex.endsWith(OPAQUE_ALPHA) ? hex.slice(0, 7) : hex
}

/** The colors a sample's Color values hold, each once, in order (`#rrggbb`, or `#rrggbbaa` when not opaque). */
export function sampleColorsOf(press: PressLayer, json: string): string[] {
   const read = readJsonObject(json)
   if (read === null) return []
   const colors = new Set<string>()
   for (const { value } of typedValues('color', press.fields, read.value)) {
      const hex = hexColorOf(value)
      if (hex !== null) colors.add(hex)
   }
   return [...colors]
}
