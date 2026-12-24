/*
 * The sentences of the Cases view, in the app's language.
 */

// -- Utils Imports --
import { fillCounted, fillShown } from '../../../lib/errors'
import { formatFieldValue } from '../../../lib/typst/model/pressFormat'
import { isEmptyValue } from '../../../lib/typst/schemas/caseTable'

// -- Type Imports --
import type { Lang, T } from '../../../lib/i18n'
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { DataField } from '../../../lib/typst/model/types'
import type { CaseCell, Presence } from '../../../lib/typst/schemas/caseTable'

/** A value as the page prints it; one the field cannot print is given back as typed. */
export function printedCase(field: DataField, value: JsonValue | undefined, lang: Lang): string {
   if (isEmptyValue(value)) return ''
   return formatFieldValue(field, value, lang) ?? (typeof value === 'object' ? JSON.stringify(value) : String(value))
}

export function cellText(cell: CaseCell, t: T): string {
   switch (cell.kind) {
      case 'none':   return ''
      case 'empty':  return t.schemaValueEmpty
      case 'wrong':  return typeof cell.value === 'object' ? JSON.stringify(cell.value) : String(cell.value)
      case 'items':  return fillCounted(cell.count, t.schemaCasesItemOne, t.schemaCasesItems)
      case 'within': return cell.count === 0 ? t.schemaCasesWithinNone : fillCounted(cell.count, t.schemaCasesWithinOne, t.schemaCasesWithin)
      case 'value':  return cell.end === null ? cell.text : fillShown(t.schemaCasesRange, { low: cell.text, high: cell.end })
   }
}

/** A text longer than this says its length under it. */
const LONG_TEXT = 34

/** The small line under a value. */
export function cellNote(cell: CaseCell, t: T): string | null {
   if (cell.kind !== 'value') return null
   const text = cellText(cell, t)
   if (text.length > LONG_TEXT) return fillShown(t.schemaCasesCharacters, { count: text.length })
   if (cell.partial !== null) return fillShown(t.schemaCasesFilledOf, { ...cell.partial })
   return cell.isLongest ? t.schemaCasesLongest : null
}

export function answerText({ gaps, misfits }: { gaps: number; misfits: number }, t: T): string {
   const words = [
      gaps === 0 ? '' : fillCounted(gaps, t.schemaCasesGapOne, t.schemaCasesGaps),
      misfits === 0 ? '' : fillCounted(misfits, t.schemaCasesMisfitOne, t.schemaCasesMisfits),
   ].filter(Boolean).join(', ')
   return words === '' ? t.schemaCasesAllFilled : `${words}.`
}

/** Whether a field is required, and what the samples say of it. `isRequired` is the field's own setting, absent where
 *  the samples decide; without it, empty while none asks for the field. */
export function presenceText({ asked, without }: Presence, isRequired: boolean | undefined, sampleNames: readonly string[], t: T): string {
   if (asked === 0) return isRequired === undefined ? '' : isRequired ? t.schemaCasesSetRequired : t.schemaCasesSetOptional
   if (without.length === 0) return isRequired === false ? t.schemaCasesOptionalFilled : t.schemaCasesRequired
   const names = without.map(index => sampleNames[index]).join(', ')
   if (isRequired === true) return fillCounted(without.length, t.schemaCasesRequiredGapOne, t.schemaCasesRequiredGap, { names })
   return fillCounted(without.length, t.schemaCasesOptionalOne, t.schemaCasesOptional, { names })
}
