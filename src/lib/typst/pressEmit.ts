/*
 * The data layer as Typst: the preamble that loads the data and defines the lookup and formatting helpers, and
 * the expressions a chip, a condition and a repeat are written as. Plain Typst and the standard library only,
 * so a stock compiler runs the exported source with the developer's data. Every helper is total: a missing
 * key, a wrong type or a value that does not read gives none, which prints nothing, so bad data never stops a
 * compile; only data that is not JSON at all does. A bound value is a call returning text, never content, so
 * its glyphs carry the span of the call and resolve to the chip. Only the helpers the document uses are
 * written.
 */

// -- Utils Imports --
import { arrayAncestors, fieldAt, rowNumberArray } from './model/dataPath'
import { pathUsages } from './model/pressCascade'
import { effectiveFormat } from './model/pressFields'
import { isPathInScope } from './model/pressScope'
import { typstStringLiteral } from './inlineTypst'

// -- Type Imports --
import type { DataFieldFormat, DataPath, PressLayer, TypstDocument, TypstStyles } from './model/types'

// #############
// # CONSTANTS #
// #############

/** The side file of the preview bundle holding the data binding and the helpers. */
export const PRESS_FILE = '/press.typ'

/** The side file of the preview bundle holding the active sample, the file the data binding reads. */
export const DATA_FILE = '/data.json'

/** The line importing the helpers into a file of the preview bundle that holds chips. */
export const PRESS_IMPORT = `#import ${typstStringLiteral(PRESS_FILE)}: *`

const DEFAULT_LOCALE = 'en'

const DEFAULT_CURRENCY = 'EUR'

// The names a repeat binds its item and the item's 1-based number to. Repeats never nest, so one pair serves.
const ITEM_NAME = 'row'
const ITEM_NUMBER_NAME = 'row-number'

// ==== Helper text ====
// Written as raw strings: the backslash escapes (`\u{202F}`) are Typst's, so the exported source stays ASCII
// and shows a reader which space goes where.

const VALUE_AT = String.raw`// The value at a dotted path ("client.name") in the given object, or none as soon as a step is missing.
#let value-at(path, from: data) = {
  let value = from
  for key in path.split(".") {
    value = if type(value) == dictionary { value.at(key, default: none) } else { none }
  }
  value
}`

const ROWS = String.raw`// The items of the array at a path, or none at all: a repeat over a missing array prints no row.
#let rows(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) == array { value } else { () }
}`

const PRESENT = String.raw`// Whether the value at a path is present: not missing, null, false, an empty string, array or object.
#let present(path, from: data) = value-at(path, from: from) not in (none, false, "", (), (:))`

const NUMBERS = String.raw`#let number-marks = (
  en: (decimal: ".", group: ",", minus: "\u{2212}", percent: "%"),
  fr: (decimal: ",", group: "\u{202F}", minus: "\u{2212}", percent: "\u{202F}%"),
)

// An exact decimal from a number or a decimal string ("1999.50"), or none. A float goes through its shortest
// decimal text, never through its binary value, and noise past twelve decimals is cut.
#let to-decimal(value) = {
  let text = if type(value) == int { str(value) } else if type(value) == float and calc.abs(value) < 1e15 { str(value) } else if type(value) == str { value } else { none }
  if text == none or text.match(regex("^[-\u{2212}]?[0-9]{1,15}([.][0-9]+)?$")) == none { return none }
  let parts = text.split(".")
  if parts.len() == 2 and parts.at(1).len() > 12 { text = parts.at(0) + "." + parts.at(1).slice(0, 12) }
  decimal(text)
}

// A number with the marks of the locale, grouped by thousands; digits: auto keeps the value's own decimals.
#let format-number(value, digits: auto) = {
  let amount = to-decimal(value)
  if amount == none { return none }
  let marks = number-marks.at(locale, default: number-marks.en)
  let negative = amount < decimal("0")
  let magnitude = if negative { -amount } else { amount }
  if digits != auto { magnitude = calc.round(magnitude, digits: digits) }
  let parts = str(magnitude).split(".")
  let whole = parts.at(0)
  let fraction = parts.at(1, default: "")
  if digits != auto { fraction = fraction + "0" * calc.max(0, digits - fraction.len()) }
  let grouped = ""
  for (index, digit) in whole.clusters().enumerate() {
    if index > 0 and calc.rem(whole.len() - index, 3) == 0 { grouped += marks.group }
    grouped += digit
  }
  let sign = if negative and (grouped != "0" or fraction.trim("0") != "") { marks.minus } else { "" }
  sign + grouped + (if fraction == "" { "" } else { marks.decimal + fraction })
}`

const MONEY = String.raw`#let currency-marks = (
  en: (EUR: (prefix: "\u{20AC}", suffix: ""), USD: (prefix: "$", suffix: ""), GBP: (prefix: "\u{A3}", suffix: "")),
  fr: (EUR: (prefix: "", suffix: "\u{A0}\u{20AC}"), USD: (prefix: "", suffix: "\u{A0}$"), GBP: (prefix: "", suffix: "\u{A0}\u{A3}")),
)

// An amount with the sign of its currency, two decimals unless digits says otherwise.
#let format-money(value, digits: auto, currency: "EUR") = {
  let number = format-number(value, digits: if digits == auto { 2 } else { digits })
  if number == none { return none }
  let marks = currency-marks.at(locale, default: currency-marks.en).at(currency, default: (prefix: "", suffix: "\u{A0}" + currency))
  let minus = number-marks.at(locale, default: number-marks.en).minus
  if number.starts-with(minus) { minus + marks.prefix + number.slice(minus.len()) + marks.suffix } else { marks.prefix + number + marks.suffix }
}`

const PERCENT = String.raw`// A percentage: 20 prints as 20%.
#let format-percent(value, digits: auto) = {
  let number = format-number(value, digits: digits)
  if number == none { none } else { number + number-marks.at(locale, default: number-marks.en).percent }
}`

const DATES = String.raw`#let month-names = (
  en: ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"),
  fr: ("janvier", "f\u{E9}vrier", "mars", "avril", "mai", "juin", "juillet", "ao\u{FB}t", "septembre", "octobre", "novembre", "d\u{E9}cembre"),
)

// A calendar date ("2026-10-01", a time part ignored) written out: "1 October 2026", "1er octobre 2026".
#let format-date(value) = {
  if type(value) != str { return none }
  let found = value.match(regex("^([0-9]{4})-([0-9]{2})-([0-9]{2})"))
  if found == none { return none }
  let (year, month, day) = found.captures.map(int)
  if month < 1 or month > 12 or day < 1 or day > 31 { return none }
  let day-text = if locale == "fr" and day == 1 { "1er" } else { str(day) }
  day-text + " " + month-names.at(locale, default: month-names.en).at(month - 1) + " " + str(year)
}`

const FIELD_OPEN = String.raw`// One bound value as text, or none, which prints nothing: a missing key, a wrong type or a value that does not
// read. Text, not content, so the printed value keeps the place of the call in the source.
#let field(path, from: data, format: auto, digits: auto, currency: "EUR") = {
  let value = value-at(path, from: from)
  if value == none { none }
  else if format == "number" { format-number(value, digits: digits) }
  else if format == "amount" { format-number(value, digits: if digits == auto { 2 } else { digits }) }`

const FIELD_MONEY = String.raw`  else if format == "money" { format-money(value, digits: digits, currency: currency) }`
const FIELD_PERCENT = String.raw`  else if format == "percent" { format-percent(value, digits: digits) }`
const FIELD_DATE = String.raw`  else if format == "date" { format-date(value) }`

const FIELD_CLOSE = String.raw`  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}`

// #########
// # TYPES #
// #########

/** Where the data comes from when no `--input data=<path>` is given: 'file' reads data.json beside the source
 *  (the preview bundle, the Folder); 'embedded' reads the active sample written inside the source (the Single
 *  .typ), so it compiles alone. */
export type PressDataForm = 'file' | 'embedded'

/** The repeat a table row is written in: the array it repeats over, and the names its item and the item's
 *  1-based number are bound to. */
export interface RepeatScope {
   array:  DataPath
   item:   string
   number: string
}

/** What a document's Press needs from the helpers. */
export interface PressUses {
   formats:    ReadonlySet<DataFieldFormat>
   conditions: boolean
   repeats:    boolean
}

/** How the writer turns the Press into expressions: a chip into the call printing it (null when it prints
 *  nothing where it sits), a path into the test of a condition. */
export interface PressEmitter {
   chip:      (path: DataPath, scope: RepeatScope | null) => string | null
   condition: (path: DataPath, scope: RepeatScope | null) => string
}

// ###########
// # HELPERS #
// ###########

/** The locale numbers and dates are written in: the primary subtag of the document language, English when
 *  the document names none. */
export function pressLocale(styles: TypstStyles): string {
   const primary = (styles.text?.lang ?? '').toLowerCase().split('-')[0]
   return /^[a-z]+$/.test(primary) ? primary : DEFAULT_LOCALE
}

/** The scope of a repeat over `array`. */
export function repeatScope(array: DataPath): RepeatScope {
   return { array, item: ITEM_NAME, number: ITEM_NUMBER_NAME }
}

/** The path a lookup reads, relative to the item when it reads one, and the `from:` argument that goes with it. */
function lookupArguments(path: DataPath, scope: RepeatScope | null): string[] {
   if (scope === null || arrayAncestors(path).length === 0) return [typstStringLiteral(path)]
   return [typstStringLiteral(path.slice(`${scope.array}[].`.length)), `from: ${scope.item}`]
}

/** The expression printing the chip at `path` where `scope` is the repeat in force: the lookup formatted by its
 *  field (a money field without a currency is in euros), the item's number for a row number, or null for a
 *  path that has no value to read there. */
export function chipExpression(press: PressLayer, path: DataPath, scope: RepeatScope | null): string | null {
   if (!isPathInScope(path, scope?.array ?? null)) return null
   const numbered = rowNumberArray(path)
   if (numbered !== null) return scope?.array === numbered ? `str(${scope.number})` : null
   const field = fieldAt(press.fields, path)
   const format = field === null ? null : effectiveFormat(field)
   const settings = lookupArguments(path, scope)
   if (format !== null && format !== 'text') settings.push(`format: ${typstStringLiteral(format)}`)
   if (field?.digits !== undefined) settings.push(`digits: ${field.digits}`)
   if (format === 'money') settings.push(`currency: ${typstStringLiteral(field?.currency ?? DEFAULT_CURRENCY)}`)
   return `field(${settings.join(', ')})`
}

/** The test of "shown when present" for `path`. A path whose item no repeat provides reads as missing. */
export function conditionExpression(path: DataPath, scope: RepeatScope | null): string {
   return `present(${lookupArguments(path, scope).join(', ')})`
}

export function pressEmitter(press: PressLayer): PressEmitter {
   return {
      chip:      (path, scope) => chipExpression(press, path, scope),
      condition: conditionExpression,
   }
}

/** What the document's chips, conditions and repeats need from the helpers. */
export function pressUses(document: TypstDocument): PressUses {
   const formats = new Set<DataFieldFormat>()
   let conditions = false
   let repeats = false
   for (const usage of pathUsages(document, () => true)) {
      if (usage.kind === 'showWhen' || usage.kind === 'rowShowWhen') conditions = true
      if (usage.kind === 'repeat') repeats = true
      if (usage.kind !== 'chip' || document.press === undefined) continue
      const field = fieldAt(document.press.fields, usage.path)
      const format = field === null ? null : effectiveFormat(field)
      if (format !== null) formats.add(format)
   }
   return { formats, conditions, repeats }
}

// ############
// # PREAMBLE #
// ############

export interface PressPreambleOptions {
   locale:     string
   /** 'embedded' writes `sampleJson` into the source as the default data. */
   data:       PressDataForm
   /** The active sample's JSON text. */
   sampleJson: string
   uses:       PressUses
}

/** The data binding, the locale and the helpers the document uses, each line ending with a newline. */
export function pressPreamble({ locale, data, sampleJson, uses }: PressPreambleOptions): string {
   const fallback = data === 'file' ? 'data.json beside it' : 'the sample written here'
   const source = data === 'file' ? typstStringLiteral('data.json') : `bytes(${typstStringLiteral(sampleJson)})`
   const parts = [
      `// Data: the JSON file named by \`--input data=<path>\` (relative to this file), else ${fallback}.\n`
         + `#let data = json(sys.inputs.at("data", default: ${source}))\n`
         + `// Numbers, amounts and dates are written the way this language writes them.\n`
         + `#let locale = ${typstStringLiteral(locale)}`,
      VALUE_AT,
      ...(uses.repeats ? [ROWS] : []),
      ...(uses.conditions ? [PRESENT] : []),
      NUMBERS,
      ...(uses.formats.has('money') ? [MONEY] : []),
      ...(uses.formats.has('percent') ? [PERCENT] : []),
      ...(uses.formats.has('date') ? [DATES] : []),
      [
         FIELD_OPEN,
         ...(uses.formats.has('money') ? [FIELD_MONEY] : []),
         ...(uses.formats.has('percent') ? [FIELD_PERCENT] : []),
         ...(uses.formats.has('date') ? [FIELD_DATE] : []),
         FIELD_CLOSE,
      ].join('\n'),
   ]
   return `${parts.join('\n\n')}\n`
}
