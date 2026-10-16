/*
 * A data value written the way the page prints it, for the app's own chrome: the Data panel's values, a field's
 * example line, the field picker, the formatted echo beside a sample input. It follows the Typst helpers the
 * writer emits (number marks per locale, money signs, dates with "1er" in French), so what the chrome
 * shows is what the page prints. Nothing here reaches the page: the compiled document is the truth.
 */

// -- Utils Imports --
import { effectiveFormat, plainItemType } from './pressFields'
import { isIsoDate } from './pressData'

// -- Type Imports --
import type { JsonValue } from './jsonText'
import type { DataField, TypstStyles } from './types'

// #############
// # CONSTANTS #
// #############

/** The locales the helpers carry marks and month names for; any other prints as English. */
export type PressLocale = 'en' | 'fr'

const MINUS = '\u2212'
const NARROW_SPACE = '\u202F'
const NO_BREAK_SPACE = '\u00A0'

const NUMBER_MARKS: Record<PressLocale, { decimal: string; group: string; percent: string }> = {
   en: { decimal: '.', group: ',', percent: '%' },
   fr: { decimal: ',', group: NARROW_SPACE, percent: `${NARROW_SPACE}%` },
}

const CURRENCY_MARKS: Record<PressLocale, Record<string, { prefix: string; suffix: string }>> = {
   en: { EUR: { prefix: '\u20AC', suffix: '' }, USD: { prefix: '$', suffix: '' }, GBP: { prefix: '\u00A3', suffix: '' } },
   fr: {
      EUR: { prefix: '', suffix: `${NO_BREAK_SPACE}\u20AC` },
      USD: { prefix: '', suffix: `${NO_BREAK_SPACE}$` },
      GBP: { prefix: '', suffix: `${NO_BREAK_SPACE}\u00A3` },
   },
}

const MONTH_NAMES: Record<PressLocale, readonly string[]> = {
   en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
   fr: ['janvier', 'f\u00E9vrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'ao\u00FBt', 'septembre', 'octobre', 'novembre', 'd\u00E9cembre'],
}

const SHORT_MONTH_NAMES: Record<PressLocale, readonly string[]> = {
   en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
   fr: ['janv.', 'f\u00E9vr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'ao\u00FBt', 'sept.', 'oct.', 'nov.', 'd\u00E9c.'],
}

const DEFAULT_CURRENCY = 'EUR'
const DECIMAL_TEXT = /^[-\u2212]?[0-9]{1,15}([.][0-9]+)?$/
const MAX_EXACT_MAGNITUDE = 1e15

// ##########
// # LOCALE #
// ##########

/** The locale a document's values print in: French for a French document, English otherwise. */
export function pressLocaleOf(styles: TypstStyles): PressLocale {
   const primary = (styles.text?.lang ?? '').toLowerCase().split('-')[0]
   return primary === 'fr' ? 'fr' : 'en'
}

// ###########
// # NUMBERS #
// ###########

/** The decimal text of a number or a decimal string, or null: the helpers read these two and nothing else. */
function decimalText(value: JsonValue | undefined): string | null {
   let text: string | null = null
   if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < MAX_EXACT_MAGNITUDE) text = String(value)
   else if (typeof value === 'string') text = value
   if (text === null || !DECIMAL_TEXT.test(text)) return null
   return text.replace(MINUS, '-')
}

/** Rounds a decimal text to `digits` places, half away from zero, without going through binary floats. */
function roundDecimal(whole: string, fraction: string, digits: number): { whole: string; fraction: string } {
   if (fraction.length <= digits) return { whole, fraction: fraction.padEnd(digits, '0') }
   const kept = whole + fraction.slice(0, digits)
   const roundsUp = Number(fraction[digits]) >= 5
   const digitsOf = roundsUp ? (BigInt(kept) + 1n).toString().padStart(kept.length, '0') : kept
   const splitAt = digitsOf.length - digits
   return { whole: digitsOf.slice(0, splitAt) || '0', fraction: digitsOf.slice(splitAt) }
}

/** A number or a decimal string as a whole count of 10^-digits, rounded as it prints (half away from zero), so
 *  amounts add up and compare exactly, never through binary floats. Null for anything else. */
export function scaledDecimal(value: JsonValue | undefined, digits: number): bigint | null {
   const text = decimalText(value)
   if (text === null) return null
   const negative = text.startsWith('-')
   const [whole, fraction = ''] = (negative ? text.slice(1) : text).split('.')
   const rounded = roundDecimal(whole, fraction, digits)
   const magnitude = BigInt(rounded.whole + rounded.fraction)
   return negative ? -magnitude : magnitude
}

/** The decimal text of a scaled amount: 1250n at 2 digits gives '12.50'. */
export function scaledDecimalText(scaled: bigint, digits: number): string {
   const negative = scaled < 0n
   const allDigits = (negative ? -scaled : scaled).toString().padStart(digits + 1, '0')
   const splitAt = allDigits.length - digits
   return (negative ? '-' : '') + allDigits.slice(0, splitAt) + (digits > 0 ? `.${allDigits.slice(splitAt)}` : '')
}

function groupThousands(whole: string, separator: string): string {
   let grouped = ''
   for (let index = 0; index < whole.length; index += 1) {
      if (index > 0 && (whole.length - index) % 3 === 0) grouped += separator
      grouped += whole[index]
   }
   return grouped
}

/** A number with the locale's marks, grouped by thousands; no `digits` keeps the value's own decimals. Null for
 *  anything that is not a number or a decimal string. */
export function formatPressNumber(value: JsonValue | undefined, locale: PressLocale, digits?: number): string | null {
   const text = decimalText(value)
   if (text === null) return null
   const negative = text.startsWith('-')
   const [rawWhole, rawFraction = ''] = (negative ? text.slice(1) : text).split('.')
   const trimmedWhole = rawWhole.replace(/^0+(?=\d)/, '')
   const rounded = digits === undefined ? { whole: trimmedWhole, fraction: rawFraction } : roundDecimal(trimmedWhole, rawFraction, digits)
   const marks = NUMBER_MARKS[locale]
   const grouped = groupThousands(rounded.whole, marks.group)
   const isZero = /^0*$/.test(rounded.whole) && /^0*$/.test(rounded.fraction)
   const sign = negative && !isZero ? MINUS : ''
   return sign + grouped + (rounded.fraction === '' ? '' : marks.decimal + rounded.fraction)
}

function formatMoney(value: JsonValue | undefined, locale: PressLocale, digits: number | undefined, currency: string): string | null {
   const number = formatPressNumber(value, locale, digits ?? 2)
   if (number === null) return null
   const marks = CURRENCY_MARKS[locale][currency] ?? { prefix: '', suffix: `${NO_BREAK_SPACE}${currency}` }
   return number.startsWith(MINUS)
      ? MINUS + marks.prefix + number.slice(MINUS.length) + marks.suffix
      : marks.prefix + number + marks.suffix
}

// #########
// # DATES #
// #########

/** How a date prints: written out, with its month shortened, or as its ISO text. */
export type DateStyle = 'long' | 'short' | 'iso'

/** A calendar date as it prints: written out ("1 October 2026", "1er octobre 2026"), shortened ("1 Oct 2026",
 *  "1er oct. 2026") or as its ISO text ("2026-10-01"); null for anything but an ISO date that exists (a time
 *  part is ignored). */
export function formatPressDate(value: JsonValue | undefined, locale: PressLocale, style: DateStyle = 'long'): string | null {
   if (typeof value !== 'string') return null
   const date = value.slice(0, 10)
   if (!isIsoDate(date)) return null
   if (style === 'iso') return date
   const [year, month, day] = date.split('-').map(Number)
   const dayText = locale === 'fr' && day === 1 ? '1er' : String(day)
   const months = style === 'short' ? SHORT_MONTH_NAMES : MONTH_NAMES
   return `${dayText} ${months[locale][month - 1]} ${year}`
}

// ##########
// # VALUES #
// ##########

/** One value as the field prints it. An array of plain values prints its items joined by commas; a boolean
 *  prints as `true` or `false` here (the page prints nothing for it); an object or array of objects, or a value
 *  of the wrong type, prints null. */
export function formatFieldValue(field: DataField, value: JsonValue | undefined, locale: PressLocale): string | null {
   if (value === undefined || value === null) return null
   const itemType = plainItemType(field)
   if (itemType !== null) {
      if (!Array.isArray(value)) return null
      const itemField: DataField = { ...field, type: itemType }
      delete itemField.itemType
      const items = value.map(item => formatFieldValue(itemField, item, locale)).filter((item): item is string => item !== null)
      return items.join(', ')
   }
   if (field.type === 'boolean') return typeof value === 'boolean' ? String(value) : null
   if (field.type === 'object' || field.type === 'array') return null
   switch (effectiveFormat(field)) {
      case 'number':  return formatPressNumber(value, locale, field.digits)
      case 'amount':  return formatPressNumber(value, locale, field.digits ?? 2)
      case 'money':   return formatMoney(value, locale, field.digits, field.currency ?? DEFAULT_CURRENCY)
      case 'percent': {
         const number = formatPressNumber(value, locale, field.digits)
         return number === null ? null : number + NUMBER_MARKS[locale].percent
      }
      case 'date':      return formatPressDate(value, locale)
      case 'shortDate': return formatPressDate(value, locale, 'short')
      case 'isoDate':   return formatPressDate(value, locale, 'iso')
      default:        return typeof value === 'string' ? value : typeof value === 'number' ? formatPressNumber(value, locale) : null
   }
}
