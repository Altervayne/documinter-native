/*
 * Lengths as a person reads and types them, in the unit they picked (mm, cm, in or pt). The unit is a view: the
 * model keeps every length as it was set, in millimetres or in points, and nothing here is ever written back except
 * what a person typed. Display rounds (mm and pt to 0.1, cm and in to 0.01, the paper cards harder); typing accepts
 * any unit word, a decimal point or comma, and a bare number in the chosen unit.
 */

// -- Type Imports --
import type { T } from './i18n'

// #########
// # TYPES #
// #########

export type LengthUnit = 'mm' | 'cm' | 'in' | 'pt'

/** How lengths print: the unit, the language's decimal mark, and its inch symbol ("in", or "po" in French). */
export interface LengthFormat {
   unit:             LengthUnit
   decimalSeparator: string
   inchSymbol:       string
}

/** A field and a readout round alike; a paper card rounds harder for room. */
export type LengthPurpose = 'field' | 'readout' | 'card'

/** A length as the model stores it: millimetres, or points where it was set in points. */
export type StoredLength = { unit: 'mm'; value: number } | { unit: 'pt'; value: number }

/** A length a person entered: its millimetres, the unit it was entered in and the number they typed. */
export interface EnteredLength {
   mm:     number
   unit:   LengthUnit
   number: number
}

/** What a typed text holds: nothing, a length (its unit typed, or null for the chosen unit), a unit word this does
 *  not know ("12px"), or text that is not a length at all. */
export type LengthReading =
   | { kind: 'empty' }
   | { kind: 'length'; mm: number; unit: LengthUnit; number: number; typedUnit: LengthUnit | null }
   | { kind: 'unknownUnit' }
   | { kind: 'invalid' }

// #############
// # CONSTANTS #
// #############

export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'cm', 'in', 'pt']

export const MM_PER_UNIT: Readonly<Record<LengthUnit, number>> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72 }

const DECIMALS: Readonly<Record<LengthPurpose, Readonly<Record<LengthUnit, number>>>> = {
   field:   { mm: 1, cm: 2, in: 2, pt: 1 },
   readout: { mm: 1, cm: 2, in: 2, pt: 1 },
   card:    { mm: 0, cm: 1, in: 2, pt: 0 },
}

/** One arrow press in each unit: a millimetre, a millimetre in cm, a sixteenth of an inch, a point. */
export const UNIT_STEPS: Readonly<Record<LengthUnit, number>> = { mm: 1, cm: 0.1, in: 0.0625, pt: 1 }

/** The round values a new document's margins land on in each unit: none in mm, half a centimetre, a quarter inch,
 *  six points. */
const MARGIN_STEP_MM: Readonly<Record<LengthUnit, number | null>> = { mm: null, cm: 5, in: 6.35, pt: 6 * 25.4 / 72 }

const UNIT_WORDS: Readonly<Record<string, LengthUnit>> = {
   'mm': 'mm', 'cm': 'cm', 'in': 'in', 'inch': 'in', 'inches': 'in', '"': 'in', 'po': 'in', 'pouce': 'in', 'pouces': 'in',
   'pt': 'pt',
}

const LENGTH_PATTERN = /^([+-]?)(\d+(?:[.,]\d*)?|[.,]\d+)\s*(.*)$/
const UNIT_WORD_PATTERN = /^[a-z"']+$/

// ##############
// # FORMATTING #
// ##############

export function lengthFormat(unit: LengthUnit, words: { decimalSeparator: string; typstUnitSymbolIn: string }): LengthFormat {
   return { unit, decimalSeparator: words.decimalSeparator, inchSymbol: words.typstUnitSymbolIn }
}

export function unitSymbol(unit: LengthUnit, format: LengthFormat): string {
   return unit === 'in' ? format.inchSymbol : unit
}

/** The unit's name in the interface language ("Inches", "Pouces"). */
export function unitName(unit: LengthUnit, t: Pick<T, 'typstUnitMm' | 'typstUnitCm' | 'typstUnitIn' | 'typstUnitPt'>): string {
   switch (unit) {
      case 'mm': return t.typstUnitMm
      case 'cm': return t.typstUnitCm
      case 'in': return t.typstUnitIn
      case 'pt': return t.typstUnitPt
   }
}

/** `value` to `decimals` places, trailing zeros dropped, -0 read as 0, with the language's decimal mark. */
export function decimalText(value: number, decimals: number, decimalSeparator: string): string {
   const factor = 10 ** decimals
   const rounded = Math.round(value * factor) / factor
   let text = (rounded === 0 ? 0 : rounded).toFixed(decimals)
   if (decimals > 0) text = text.replace(/0+$/, '').replace(/\.$/, '')
   return text.replace('.', decimalSeparator)
}

/** The number of `mm` in the format's unit ("0,98"), rounded for `purpose`. */
export function lengthNumber(mm: number, format: LengthFormat, purpose: LengthPurpose = 'field'): string {
   return decimalText(mm / MM_PER_UNIT[format.unit], DECIMALS[purpose][format.unit], format.decimalSeparator)
}

/** "25.4 mm", "0,98 po". */
export function formatLength(mm: number, format: LengthFormat, purpose: LengthPurpose = 'readout'): string {
   return `${lengthNumber(mm, format, purpose)} ${unitSymbol(format.unit, format)}`
}

/** A length the canvas measures in points, in the format. */
export function formatLengthPt(points: number, format: LengthFormat, purpose: LengthPurpose = 'readout'): string {
   return formatLength(points * MM_PER_UNIT.pt, format, purpose)
}

/** "8.5 x 11", for a list whose unit is said once (the paper cards). */
export function sizeNumbers(widthMm: number, heightMm: number, format: LengthFormat, purpose: LengthPurpose = 'readout'): string {
   return `${lengthNumber(widthMm, format, purpose)} x ${lengthNumber(heightMm, format, purpose)}`
}

/** "210 x 297 mm", "8.5 x 11 in". */
export function formatSize(widthMm: number, heightMm: number, format: LengthFormat, purpose: LengthPurpose = 'readout'): string {
   return `${sizeNumbers(widthMm, heightMm, format, purpose)} ${unitSymbol(format.unit, format)}`
}

/** A stored length in its own unit to the thousandth, for "Exactly 22.345 mm". */
export function formatStored(length: StoredLength, format: LengthFormat): string {
   return `${decimalText(length.value, 3, format.decimalSeparator)} ${length.unit}`
}

// ###########
// # PARSING #
// ###########

/** Reads a typed length. A bare number is in `preferenceUnit`; spaces may sit around the unit word but never inside
 *  the number ("2 5cm" is not a length). */
export function parseLength(text: string, preferenceUnit: LengthUnit): LengthReading {
   const compact = text.trim().replace('\u2212', '-')
   if (compact === '') return { kind: 'empty' }
   const match = LENGTH_PATTERN.exec(compact)
   if (match === null) return { kind: 'invalid' }
   const word = match[3].trim().toLowerCase()
   const typedUnit = word === '' ? null : UNIT_WORDS[word] ?? null
   if (word !== '' && typedUnit === null) return { kind: UNIT_WORD_PATTERN.test(word) ? 'unknownUnit' : 'invalid' }
   const number = Number(`${match[1]}${match[2].replace(',', '.')}`)
   if (!Number.isFinite(number)) return { kind: 'invalid' }
   const unit = typedUnit ?? preferenceUnit
   return { kind: 'length', mm: number * MM_PER_UNIT[unit], unit, number, typedUnit }
}

// ##########
// # WRITES #
// ##########

/** A plain millimetre value of the model (paper, margins) as a stored length. */
export function storedMillimetres(value: number): StoredLength {
   return { unit: 'mm', value }
}

/** Millimetres to the thousandth: sheds float noise and keeps a sixteenth of an inch (1.5875 mm) exact. */
export function roundMillimetres(mm: number): number {
   return Math.round(mm * 1000) / 1000
}

/** An entered length as plain millimetres, for the values the model keeps in millimetres (paper, margins). */
export function enteredMillimetres(entered: EnteredLength): number {
   return roundMillimetres(entered.mm)
}

/** An entered length as points: typed in points, exactly as typed. */
export function enteredPoints(entered: EnteredLength): number {
   return entered.unit === 'pt' ? entered.number : roundMillimetres(entered.mm / MM_PER_UNIT.pt)
}

/** An entered length as a model length: typed in points it stays in points, any other unit is millimetres. */
export function enteredLength(entered: EnteredLength): StoredLength {
   return entered.unit === 'pt' ? { unit: 'pt', value: entered.number } : { unit: 'mm', value: roundMillimetres(entered.mm) }
}

/** The number one or more arrow presses away in steps of `step`: the first press lands on the next multiple of the
 *  step, so 0.98 in goes up to 1 in, and the presses after it add whole steps. */
export function steppedNumber(current: number, step: number, direction: 1 | -1, presses: number): number {
   const position = current / step
   const landed = direction === 1 ? Math.floor(position + 1e-9) + 1 : Math.ceil(position - 1e-9) - 1
   return Math.round((landed + direction * (presses - 1)) * step * 1e9) / 1e9
}

// ###########
// # MARGINS #
// ###########

/** A new document's margin in the unit's round values (a quarter inch, half a centimetre, six points), never under
 *  one of them; unchanged in millimetres. */
export function roundedMarginMm(mm: number, unit: LengthUnit): number {
   const step = MARGIN_STEP_MM[unit]
   if (step === null) return mm
   return roundMillimetres(Math.max(1, Math.round(mm / step)) * step)
}
