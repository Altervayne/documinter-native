/*
 * How lengths print right now: the app's unit with the interface language's decimal mark and inch symbol.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useLengthUnit } from '../contexts/LengthUnitContext'

// -- Utils Imports --
import { lengthFormat, type LengthFormat } from '../lib/lengthUnits'

export function useLengthFormat(): LengthFormat {
   const { t } = useLang()
   return lengthFormat(useLengthUnit().unit, t)
}
