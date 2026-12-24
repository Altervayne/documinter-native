/*
 * The sentences and names the Written view says, in the app's language. The words of a line itself are the same in
 * every language.
 */

// -- Utils Imports --
import { fillCounted, fillShown } from '../../../lib/errors'
import { formatFieldValue } from '../../../lib/typst/model/pressFormat'
import { dataTypeLabel } from '../../../lib/typst/press/dataLabels'

// -- Type Imports --
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { SampleProblem } from '../../../lib/typst/model/pressData'
import type { DataFieldType } from '../../../lib/typst/model/types'
import type { LineProblem, SuggestedWord } from '../../../lib/typst/schemas/writtenNotation'
import type { Lang, T } from '../../../lib/i18n'

export type SampleMisfit = Extract<SampleProblem, { kind: 'type' }>

export function lineProblemText(problem: LineProblem, t: T): string {
   switch (problem.code) {
      case 'name':   return t.schemaLineName
      case 'taken':  return fillShown(t.schemaLineTaken, { name: problem.name })
      case 'sameAs': return t.schemaLineSameAs
      case 'type':   return fillShown(t.schemaLineType, { word: problem.word })
      case 'format': return fillShown(t.schemaLineFormat, { word: problem.word, type: problem.type })
   }
}

function wantedText(type: DataFieldType, t: T): string {
   switch (type) {
      case 'date':    return t.schemaWantedDate
      case 'number':  return t.schemaWantedNumber
      case 'boolean': return t.schemaWantedBoolean
      case 'color':   return t.schemaWantedColor
      case 'image':   return t.schemaWantedImage
      case 'array':   return t.schemaWantedList
      case 'object':  return t.schemaWantedObject
      case 'string':  return t.schemaWantedString
   }
}

export function misfitText({ expected, value }: SampleMisfit, t: T): string {
   const wanted = wantedText(expected, t)
   return value === undefined ? fillShown(t.schemaMisfitUnnamed, { wanted }) : fillShown(t.schemaMisfit, { value: String(value), wanted })
}

export function usesText(uses: FieldUses | undefined, t: T): string {
   return uses === undefined ? t.schemaPrintedNowhere : fillCounted(uses.count, t.schemaPrintedOne, t.schemaPrintedMany, { title: uses.title })
}

export function suggestionLabel(option: SuggestedWord, t: T): string {
   if (option.kind === 'same') return t.schemaSuggestSame
   if (option.kind === 'type') {
      const type = dataTypeLabel(option.type, t)
      return option.isList ? fillShown(t.schemaSuggestList, { type }) : type
   }
   const { format, currency, digits } = option.settings
   if (format === 'money') return fillShown(t.schemaFormatCurrency, { code: currency ?? option.word })
   if (format === 'percent') return t.typstDataFormatPercent
   if (format === 'amount') return t.schemaFormatAmount
   if (format === 'shortDate') return t.typstDataDateShort
   if (format === 'isoDate') return t.typstDataDateIso
   if (option.type === 'date') return t.typstDataDateLong
   return digits === undefined ? t.typstDataFormatPlain : fillCounted(digits, t.schemaFormatDecimalsOne, t.schemaFormatDecimals)
}

/** What the value of the sample would print with the word, or that it would not. Empty without a value. */
export function suggestionPreview(option: SuggestedWord, value: JsonValue | undefined, lang: Lang, t: T): string {
   if (value === undefined || value === null || value === '' || typeof value === 'object') return ''
   if (option.kind === 'same' || (option.kind === 'type' && option.isList)) return ''
   const settings = option.kind === 'format' ? option.settings : {}
   return formatFieldValue({ key: 'value', type: option.type, ...settings }, value, lang) ?? t.schemaSuggestMisfit
}

/** The element id of an option, for the field that points at it. */
export function suggestionId(listId: string, index: number): string {
   return `${listId}-${index}`
}
