/*
 * The words the views of a schema share for the settings of a field.
 */

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { RenameFieldProblem } from '../../lib/typst/model/pressFieldOperations'
import type { DataFieldFormat, DataFieldType } from '../../lib/typst/model/types'

export const FIELD_TYPES: readonly DataFieldType[] = ['string', 'number', 'boolean', 'date', 'color', 'image', 'array', 'object']

export function formatLabel(format: DataFieldFormat, t: T): string {
   switch (format) {
      case 'text':
      case 'number':    return t.typstDataFormatPlain
      case 'amount':    return t.schemaFormatAmount
      case 'money':     return t.typstDataFormatCurrency
      case 'percent':   return t.typstDataFormatPercent
      case 'date':      return t.typstDataDateLong
      case 'shortDate': return t.typstDataDateShort
      case 'isoDate':   return t.typstDataDateIso
   }
}

/** Why a field cannot take a name, in words; null when it can. */
export function nameProblemText(problem: RenameFieldProblem | null, t: T): string | null {
   if (problem === 'takenKey') return t.typstDataFieldNameTaken
   if (problem === 'sampleConflict') return t.typstDataFieldNameConflict
   return problem === null ? null : t.typstDataFieldNameHint
}

/** A name as typed, made one a field can have where that is plain to do. */
export function typedName(text: string): string {
   return text.trim().replace(/[^\w-]+/g, '_')
}
