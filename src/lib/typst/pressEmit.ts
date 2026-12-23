/*
 * The data layer as Typst: the preamble that loads the data and defines the lookup, formatting and rule helpers
 * and the named conditions, and the expressions a chip and a repeat are written as. Plain Typst and the standard
 * library only, so a stock compiler runs the exported source with the developer's data. Every helper is total:
 * a missing key, a wrong type or a value that does not read gives none, which prints nothing and matches no
 * test, so bad data never stops a compile; only data that is not JSON at all does. A bound value is a call
 * returning text, never content, so its glyphs carry the span of the call and resolve to the chip. A property bound
 * to the data (a frame's fill) reads its color through `color-at`, which gives the template's own color for any value
 * that is not a hex color (dataValues.ts holds the same rule), and an image through `data-image`, from the file the
 * value names or the data URI it is, which gives the template's own image for any other value. Only the helpers the document uses are written.
 */

// -- Utils Imports --
import { LEVEL_KEY, OUTLINE_KEY, itemPathOf, itemValueArray, reservedFieldOf } from './model/dataPath'
import { pathUsages } from './model/pressCascade'
import { effectiveFormat, printingFieldAt, valueTypeAt } from './model/pressFields'
import { isPathInScope } from './model/pressScope'
import { bindingPathProblem } from './model/propertyBindings'
import { typstStringLiteral } from './inlineTypst'
import { conditionsSection, ruleEmitter, shownTest } from './ruleEmit'
import { walkDocument, walkNodes } from './model/nodeIndex'
import { nestedChildKey, TREE_OPEN_DEPTH_CAP, TREE_RUN_CAP, treeKeepsOf } from './model/treeBinding'
import { DEFAULT_JOIN } from './model/treeNumbering'

// -- Type Imports --
import type { BoundProperty } from './model/propertyFrom'
import type { RuleSite } from './model/ruleSites'
import type { StyleRule, Visibility } from './model/ruleTypes'
import type {
   CounterStyle, DataFieldFormat, DataPath, FlowNode, NodeId, NumberingPreset, NumberingRules, PressLayer, TreeNumbering, TypstDocument, TypstStyles,
} from './model/types'
import type { VisibilityMode } from './model/ruleTypes'
import type { ConditionDefinition, RuleHelper, TestScope } from './ruleEmit'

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

// The same helper when the document reads the items of an array of plain values themselves.
const VALUE_AT_ITSELF = String.raw`// The value at a dotted path ("client.name") in the given object, or none as soon as a step is missing. A path
// of none is the object itself: an item of an array of plain values.
#let value-at(path, from: data) = {
  if path == none { return from }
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

const TREE_ROWS = String.raw`// The lines of a tree in reading order, each line followed by its sub-lines (held under key). Each entry: line
// (the item), depth (0 at the top), path (the item's index in its own array at every level, before the filter),
// number (its printed number at every level, after the filter) and children (how many of its sub-lines print).
// shown keeps a line, and its sub-lines with it, before the numbering. Iterative: the depth is limited only by the
// data. With open-depth, open tells a line with sub-lines above that depth (an open row, printed again above its
// sub-lines on the pages they continue on) and close the level of the empty header ending the open rows a line is
// not under, or none. With keep, chain is how many table rows (height per line) the kept run a line starts spans,
// 0 inside a run: each next line one level below the one before, never across a header row, at most run-cap lines;
// keep-last stretches the last run over the row after the tree.
#let tree-rows(items, key: "sub_lines", shown: (item, depth) => true, open-depth: 0, keep: false, run-cap: ${TREE_RUN_CAP}, height: 1, keep-last: false) = {
  let printed(list, depth) = list.enumerate().filter(pair => shown(pair.at(1), depth)).enumerate(start: 1)
  let result = ()
  let pending = printed(items, 0).rev().map(((number, (index, line))) => (line: line, depth: 0, path: (index,), number: (number,)))
  while pending.len() > 0 {
    // A batch of lines per turn: Typst stops a while loop after 10000 turns, and a tree may print more lines.
    for _ in range(1000) {
      if pending.len() == 0 { break }
      let entry = pending.pop()
      let children = printed(rows(key, from: entry.line), entry.depth + 1)
      entry.insert("children", children.len())
      result.push(entry)
      pending += children.rev().map(((number, (index, line))) => (line: line, depth: entry.depth + 1, path: entry.path + (index,), number: entry.number + (number,)))
    }
  }
  if open-depth > 0 {
    // A header repeats until one of its level or above comes, not until its subtree ends.
    let levels = ()
    for index in range(result.len()) {
      let entry = result.at(index)
      let level = entry.depth + 2
      let ended = levels.any(open => open >= level)
      levels = levels.filter(open => open < level)
      let open = entry.children > 0 and entry.depth < open-depth
      if open { levels.push(level) }
      result.at(index).insert("open", open)
      result.at(index).insert("close", if ended and not open { level } else { none })
    }
  }
  if keep {
    let start = none
    for index in range(result.len()) {
      let entry = result.at(index)
      let open = entry.at("open", default: false)
      if start != none and index - start < run-cap and not open and entry.at("close", default: none) == none and entry.depth == result.at(index - 1).depth + 1 {
        result.at(start).insert("chain", result.at(start).chain + height)
        result.at(index).insert("chain", 0)
      } else {
        result.at(index).insert("chain", height)
        start = if open { none } else { index }
      }
    }
    if keep-last and start != none { result.at(start).insert("chain", result.at(start).chain + 1) }
  }
  result
}`

const TREE_KEEP = String.raw`// The keep column's cell for a line of a tree: an empty cell spanning the kept run the line starts, unbreakable so
// the run moves to the next page whole, and unstroked so the column of no width draws no line; nothing inside a run.
#let tree-keep(entry) = if entry.chain == 0 { () } else if entry.chain == 1 { (table.cell(stroke: none)[],) } else { (table.cell(rowspan: entry.chain, breakable: false, stroke: none)[],) }`

const TREE_OPEN = String.raw`// The empty header of no height ending the open rows of a tree that a line is not under, or nothing.
#let tree-close(entry, columns) = if entry.close == none { () } else { (table.header(level: entry.close, table.cell(colspan: columns, inset: 0pt, stroke: none)[]),) }

// A cell of a line of a tree: as it is, unless the line is an open row; then in full where the row first prints,
// and in lighter ink (or as repeat) on the pages it is repeated on. The first print is told by order (no marker of
// its key before it), never by page: a table running into a second column repeats the row on the same page.
#let open-cell(entry, key, body, repeat: auto) = if not entry.open { body } else {
  context {
    let first = query(selector(label(key)).before(here())).len() == 0
    if first { body } else if repeat == auto { text(fill: text.fill.lighten(55%), body) } else { repeat }
  } + [#metadata(none)#label(key)]
}`

export const TREE_NUMBER = String.raw`// The number a line of a tree prints under rules per level. numbers: the line's number at every level, outermost
// first. levels: one rule per level, the last holding past the list unless deeper is false (no number there). A rule's
// style is a Typst counting symbol, or "" for no number; parents prints the counters of the levels above first, each
// in its own level's style, a level printing no number skipped; before and after belong to this level alone. A
// zero-width space after each join gives a deep number places to wrap.
#let tree-number(numbers, levels, join: ".", deeper: true) = {
  let depth = numbers.len() - 1
  let rule(at) = if at < levels.len() { levels.at(at) } else if deeper { levels.last() } else { (style: "", parents: false, before: "", after: "") }
  let own = rule(depth)
  if own.style == "" { return "" }
  let parts = ()
  if own.parents {
    for level in range(depth) {
      let above = rule(level)
      if above.style != "" { parts.push(numbering(above.style, numbers.at(level))) }
    }
  }
  parts.push(numbering(own.style, numbers.at(depth)))
  own.before + parts.join(join + "\u{200b}") + own.after
}`

const PRESENT = String.raw`// Whether the value at a path is present: not missing, null, false, an empty string, array or object.
#let present(path, from: data) = value-at(path, from: from) not in (none, false, "", (), (:))`

const NUMBERS = String.raw`#let number-marks = (
  en: (decimal: ".", group: ",", minus: "\u{2212}", percent: "%"),
  fr: (decimal: ",", group: "\u{202F}", minus: "\u{2212}", percent: "\u{202F}%"),
)

// The decimal pattern, built once: a regex built inside the helper is rebuilt on every call.
#let decimal-pattern = regex("^[-\u{2212}]?[0-9]{1,15}([.][0-9]+)?$")

// An exact decimal from a number or a decimal string ("1999.50"), or none. A float goes through its shortest
// decimal text, never through its binary value, and noise past twelve decimals is cut.
#let to-decimal(value) = {
  let text = if type(value) == int { str(value) } else if type(value) == float and calc.abs(value) < 1e15 { str(value) } else if type(value) == str { value } else { none }
  if text == none or text.match(decimal-pattern) == none { return none }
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

const DATE_OF = String.raw`// The ISO date pattern, built once (see decimal-pattern).
#let date-pattern = regex("^([0-9]{4})-([0-9]{2})-([0-9]{2})")

// A value as a calendar date, "2026-10-01" (a time part dropped), or none when it is not an ISO date that
// exists. Dates compare as text.
#let date-of(value) = {
  if type(value) != str { return none }
  let found = value.match(date-pattern)
  if found == none { return none }
  let (year, month, day) = found.captures.map(int)
  let leap = calc.rem(year, 4) == 0 and (calc.rem(year, 100) != 0 or calc.rem(year, 400) == 0)
  let days = (31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
  if month < 1 or month > 12 or day < 1 or day > days.at(month - 1) { none } else { found.text }
}`

const DATES = String.raw`#let month-names = (
  en: ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"),
  fr: ("janvier", "f\u{E9}vrier", "mars", "avril", "mai", "juin", "juillet", "ao\u{FB}t", "septembre", "octobre", "novembre", "d\u{E9}cembre"),
)

// A calendar date ("2026-10-01", a time part ignored) written out: "1 October 2026", "1er octobre 2026". A date
// that does not exist ("2026-02-30") prints nothing.
#let format-date(value) = {
  let date = date-of(value)
  if date == none { return none }
  let (year, month, day) = date.split("-").map(int)
  let day-text = if locale == "fr" and day == 1 { "1er" } else { str(day) }
  day-text + " " + month-names.at(locale, default: month-names.en).at(month - 1) + " " + str(year)
}`

const SHORT_DATES = String.raw`#let short-month-names = (
  en: ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"),
  fr: ("janv.", "f\u{E9}vr.", "mars", "avr.", "mai", "juin", "juil.", "ao\u{FB}t", "sept.", "oct.", "nov.", "d\u{E9}c."),
)

// A calendar date with its month shortened: "1 Oct 2026", "1er oct. 2026". A date that does not exist prints
// nothing.
#let format-short-date(value) = {
  let date = date-of(value)
  if date == none { return none }
  let (year, month, day) = date.split("-").map(int)
  let day-text = if locale == "fr" and day == 1 { "1er" } else { str(day) }
  day-text + " " + short-month-names.at(locale, default: short-month-names.en).at(month - 1) + " " + str(year)
}`

// ==== Rule helpers ====

const TEXT_AT = String.raw`// The value at a path when it is text, else none.
#let text-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) == str { value } else { none }
}`

const NUMBER_AT = String.raw`// The value at a path when it is a JSON number, else none: "12" is text, not a number.
#let number-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) in (int, float) { value } else { none }
}`

const DATE_AT = String.raw`// The value at a path as a calendar date, or none.
#let date-at(path, from: data) = date-of(value-at(path, from: from))`

const SAME = String.raw`// Whether two values are equal, the first present: two missing values are not equal.
#let same(a, b) = a != none and a == b`

const COMPARABLE = String.raw`// Order tests: false when either side is missing, or the two are not both numbers or both dates.
#let comparable(a, b) = (type(a) in (int, float) and type(b) in (int, float)) or (type(a) == str and type(b) == str)`

const ORDER_TESTS: Readonly<Record<'above' | 'below' | 'at-least' | 'at-most', string>> = {
   'above':    '#let above(a, b) = comparable(a, b) and a > b',
   'below':    '#let below(a, b) = comparable(a, b) and a < b',
   'at-least': '#let at-least(a, b) = comparable(a, b) and a >= b',
   'at-most':  '#let at-most(a, b) = comparable(a, b) and a <= b',
}

const INCLUDES = String.raw`// Whether a value is an array holding the part, each item read first; false for anything else.
#let includes(items, part, read: item => item) = type(items) == array and part != none and items.map(read).contains(part)`

const WHEN = String.raw`// The body with these looks while the condition holds, else unchanged: fill (text color), background (a color
// behind the text), bold, italic, underline, strike, hide (prints nothing). Nested, the inner one wins where
// both set the same look.
#let when(condition, fill: none, background: none, bold: false, italic: false, underline: false, strike: false, hide: false, body) = {
  if not condition { return body }
  if hide { return none }
  let looks = (:)
  if fill != none { looks.insert("fill", fill) }
  if bold { looks.insert("weight", "bold") }
  if italic { looks.insert("style", "italic") }
  let result = { set strong(delta: 0) if bold; text(..looks, body) }
  if underline { result = std.underline(result) }
  if strike { result = std.strike(result) }
  if background != none { result = std.highlight(fill: background, result) }
  result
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
const FIELD_SHORT_DATE = String.raw`  else if format == "shortDate" { format-short-date(value) }`
const FIELD_ISO_DATE = String.raw`  else if format == "isoDate" { date-of(value) }`

const FIELD_CLOSE = String.raw`  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}`

// ==== Property helpers ====

const COLOR_AT = String.raw`// The forms of a hex color, bound once: 3, 4, 6 or 8 digits, "#" optional.
#let hex-color = regex("^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$")

// The color at a path when it is a hex color ("#1a7f5a", "1a7f5a", "#abc", with opacity "#1a7f5a80", spaces around
// it ignored), else the fallback: the template's own color, or none where it has none.
#let color-at(path, from: data, fallback: none) = {
  let value = value-at(path, from: from)
  if type(value) != str { return fallback }
  let hex = value.trim()
  if hex.match(hex-color) == none { return fallback }
  rgb(if hex.starts-with("#") { hex } else { "#" + hex })
}`

/** The image path helper, written with `data-image` when a property reads an image; the parity probe holds it to
 *  dataValues.ts safeImagePath. */
export const IMAGE_PATH_AT = String.raw`// Characters no portable file name holds, and the device names Windows reserves. Bound once: a regex built inside
// a function is built again on every call.
#let unsafe-character = regex("[\\x00-\\x1F\\x7F<>:\"|?*\\\\]")
#let device-name = regex("(?i)^(con|prn|aux|nul|com[0-9\u{b9}\u{b2}\u{b3}]|lpt[0-9\u{b9}\u{b2}\u{b3}])([.].*)?$")
// A data URI of an image type Typst draws, its payload plain base64, so it can sit inside an SVG attribute.
#let image-data-uri = regex("^data:image/(?:png|jpeg|gif|webp|svg\\+xml);base64,[A-Za-z0-9+/]+={0,2}$")

// The value at a path when it is an image data URI ("data:image/png;base64,...") or names a file inside this folder
// in a form every system reads ("logos/acme.png"), else none: not text, empty, rooted, a drive or another scheme, a
// backslash, a control or reserved character, a "." or ".." step, a step ending in a dot or a space, or a device name.
#let image-path-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) != str or value == "" { return none }
  if value.match(image-data-uri) != none { return value }
  if value.len() > 1024 { return none }
  if value.starts-with("/") or value.match(unsafe-character) != none { return none }
  if value.split("/").any(step => step in ("", ".", "..") or step.ends-with(".") or step.ends-with(" ") or step.match(device-name) != none) { return none }
  value
}`

/** The helpers a probe of the value rules calls: the lookup, the color and the image path. */
export const VALUE_HELPERS: readonly string[] = [VALUE_AT_ITSELF, COLOR_AT, IMAGE_PATH_AT]

// Typst decodes no base64, its SVG reader does. `image-path-at` admits only base64 after the comma, so the URI never
// breaks out of the attribute it is written into.
const DATA_URI_IMAGE = String.raw`// An image the data carries as a data URI ("data:image/png;base64,..."), drawn through an SVG pointing at it. A
// payload that is not valid base64, or not of the type it names, draws a blank: check the data before compiling.
#let data-uri-image(uri, ..settings) = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\"><image href=\"" + uri + "\"/></svg>"), format: "svg", ..settings)`

// The image a property bound to an Image field prints. The `image()` call sits here, in the file at the root of the
// source, so a path resolves against that folder wherever the node calling it is written (a master's side file
// included); an error still lands on the calling node. The exported form reads a path it does not hold from the
// folder; the preview's prints the fallback for it, so one item's unknown path never hides every copy.
const DATA_IMAGE_EXPORT = String.raw`// An image read from the file the data names or carried as a data URI, sized like any image, or the fallback (none
// prints nothing) for an empty or unusable value. A path to a file that is missing stops the compile: Typst cannot
// test whether a file exists. Paths are relative to the folder this file sits in, never to the data file.
#let data-image(path, fallback: none, from: data, ..settings) = {
  let file = image-path-at(path, from: from)
  if file == none { return fallback }
  if file.starts-with("data:") { return data-uri-image(file, ..settings) }
  let held = image-files.at(file, default: none)
  if held == none { image(file, ..settings) }
  else if type(held) == bytes { image(held, format: "svg", ..settings) }
  else { image(held, ..settings) }
}`

// The Single .typ carrying its sample: the images that sample names are held, and while no data is given a path the
// table does not hold prints the fallback, as the preview does. With `--input data=` the table is empty and every path
// is read from the folder.
const DATA_IMAGE_EMBEDDED = String.raw`// An image read from the sample written in this file, from the file the data names with --input data=, or carried as
// a data URI, sized like any image, or the fallback (none prints nothing) for an empty or unusable value. With the
// written sample a path naming no image it holds prints the fallback. With --input data= a path to a file that is
// missing stops the compile. Paths are relative to the folder this file sits in, never to the data file.
#let data-image(path, fallback: none, from: data, ..settings) = {
  let file = image-path-at(path, from: from)
  if file == none { return fallback }
  if file.starts-with("data:") { return data-uri-image(file, ..settings) }
  let held = image-files.at(file, default: none)
  if held == none { if "data" in sys.inputs { image(file, ..settings) } else { fallback } }
  else if type(held) == bytes { image(held, format: "svg", ..settings) }
  else { image(held, ..settings) }
}`

const DATA_IMAGE_PREVIEW = String.raw`// An image the data names or carries as a data URI, sized like any image, or the fallback (none prints nothing) for
// an empty or unusable value and for a path naming no sample image of this document.
#let data-image(path, fallback: none, from: data, ..settings) = {
  let file = image-path-at(path, from: from)
  if file == none { return fallback }
  if file.starts-with("data:") { return data-uri-image(file, ..settings) }
  let held = image-files.at(file, default: none)
  if held == none { return fallback }
  if type(held) == bytes { image(held, format: "svg", ..settings) } else { image(held, ..settings) }
}`

// #########
// # TYPES #
// #########

/** Where the data comes from when no `--input data=<path>` is given: 'file' reads data.json beside the source
 *  (the preview bundle, the Folder); 'embedded' reads the active sample written inside the source (a Single
 *  .typ that carries it), so it compiles alone; 'input' has none and stops with a message naming the option (a
 *  Single .typ without its sample). */
export type PressDataForm = 'file' | 'embedded' | 'input'

/** The names a repeat's loop binds, one set per depth so a repeat inside a repeat never shadows the outer one. */
export interface LoopNames {
   /** The item. */
   item:       string
   /** Its 1-based number among the items that print. */
   number:     string
   /** Its index in the array, taken before the filter. */
   index:      string
   /** The item while the filter tests it. */
   filterItem: string
   /** The items that print, bound once so an empty array writes nothing at all. */
   printed:    string
   /** The copy label, bound once per item of a repeated grid row and set on each of its cells. */
   copy:       string
   /** In a tree: the entry `tree-rows` gives for one printed line. */
   entry:      string
   /** The item's level: 1 for an item of the array itself, 2 for its sub-lines in a tree. */
   level:      string
   /** In a tree: the item's outline number as it prints ('1.2.1', '1.b', 'Art. 1'). */
   outline:    string
   /** In a tree not numbered by the decimal path: that path ('1.2.1'), which a rule on the outline tests. */
   outlinePath: string
   /** In a tree: the depth of the item while the filter tests it (0 at the top). */
   filterDepth: string
   /** In a tree with open rows: the key of the line's open-row markers, unique to the printed table. */
   openKey:     string
   /** In a tree with open rows: the line's cells, bound once and printed as a header or as plain rows. */
   cells:       string
   /** In a tree with open rows: the stroke the line's cells fold in, dropping their top after a closing header. */
   topStroke:   string
}

/** A repeat that prints a tree: `child` the key its items hold their sub-lines under, `numbering` how the outline
 *  numbers the levels. */
export interface TreeLoop {
   child:     string
   numbering: TreeNumbering
   /** Kept runs: a line with its first sub-line, down a chain (`chain` on each entry). */
   keep?:     boolean
   /** Open rows printed again above the sub-lines they continue on (`open` and `close` on each entry). */
   open?:     boolean
   /** The table rows one line prints, when more than one. */
   height?:   number
   /** The run of the last line also keeps the row after the tree with it. */
   keepLast?: boolean
}

/** The repeat a template, or a table row range, is written in: the array it repeats over, its depth (0 outside
 *  every other repeat) and the names its loop binds. */
export interface RepeatScope extends LoopNames {
   array: DataPath
   depth: number
   /** Set for a table's tree range: its items are walked by `tree-rows`. */
   tree?: TreeLoop
}

/** The loop of a repeat over the items of its array that print: `printed`, the expression of those items
 *  (indexed first when the loop reads the index, then filtered); `binding`, what one of them binds; `numbering`,
 *  the call numbering them after the filter, or ''; `prelude`, for a tree, the lines binding the item and its
 *  numbers from the entry, written first in the loop's body. */
export interface RepeatLoopHead {
   printed:   string
   binding:   string
   numbering: string
   prelude?:  readonly string[]
   /** For a tree: whether it prints any line (one of its top-level items is shown). */
   anyPrinted?: string
}

/** What a document's Press needs from the helpers, and its named conditions. */
export interface PressUses {
   formats:     ReadonlySet<DataFieldFormat>
   repeats:     boolean
   /** Whether a chip or a property reads the item itself of an array of plain values. */
   itemItself:  boolean
   /** Whether a table prints a tree range, which `tree-rows` walks. */
   trees:       boolean
   /** Whether a tree keeps its runs, through the keep column's `tree-keep`. */
   treeKeeps:   boolean
   /** Whether a tree prints open rows again, through `tree-close` and `open-cell`. */
   openRows:    boolean
   /** Whether a tree is numbered by rules per level, through `tree-number`. */
   treeNumbers: boolean
   /** Whether a property reads its color from the data. */
   colors:      boolean
   /** Whether an image reads its file from the data. */
   images:      boolean
   helpers:     ReadonlySet<RuleHelper>
   conditions:  readonly ConditionDefinition[]
}

/** How the writer turns the Press into expressions: a chip into the call printing it (null when it prints
 *  nothing where it sits), a rule into its test (null for a style rule that is incomplete where it sits), a color
 *  property bound to `path` into the color it prints, `fallback` (a Typst color, or null for none) when the data
 *  gives no hex color, and an image bound to `path` into the image it prints, sized by `settings`, `fallback` (a
 *  Typst expression, `none` for nothing) when the data names no file (each null when the binding cannot read where
 *  it sits: the property prints its own value). */
export interface PressEmitter {
   chip:  (path: DataPath, scope: RepeatScope | null) => string | null
   test:  (rule: Visibility | StyleRule, scope: TestScope) => string | null
   color: (path: DataPath, scope: RepeatScope | null, fallback: string | null, property: BoundProperty) => string | null
   image: (path: DataPath, scope: RepeatScope | null, fallback: string, settings: readonly string[]) => string | null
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

/** The names the loop of a repeat at `depth` binds: `row`, `row-number`, `row-index` and the filter's `item` at
 *  depth 0, then `row-2`, `row-2-number`, ... one level in. */
export function loopNames(depth: number): LoopNames {
   const suffix = depth === 0 ? '' : `-${depth + 1}`
   return {
      item:        `row${suffix}`,
      number:      `row${suffix}-number`,
      index:       `row${suffix}-index`,
      filterItem:  `item${suffix}`,
      printed:     `printed-rows${suffix}`,
      copy:        `row${suffix}-copy`,
      entry:       `entry${suffix}`,
      level:       `row${suffix}-level`,
      outline:     `row${suffix}-outline`,
      outlinePath: `row${suffix}-outline-path`,
      filterDepth: `depth${suffix}`,
      openKey:     `row${suffix}-open`,
      cells:       `row${suffix}-cells`,
      topStroke:   `row${suffix}-top`,
   }
}

/** The scope of a repeat over `array` at `depth`, walked as a tree when `tree` is given. */
export function repeatScope(array: DataPath, depth = 0, tree?: TreeLoop): RepeatScope {
   return { array, depth, ...loopNames(depth), ...(tree === undefined ? {} : { tree }) }
}

/** The tree a table range prints, or undefined for a flat range: `nested` must name a field directly under the
 *  items of `repeat`. */
export function treeLoopOf(repeat: DataPath, nested: DataPath | undefined, numbering: TreeNumbering | undefined): TreeLoop | undefined {
   const child = nestedChildKey(repeat, nested)
   return child === null ? undefined : { child, numbering: numbering ?? 'numbers' }
}

/** The Typst numbering pattern a built-in form writes the outline in: '1.1.1', or '1.a.i' (a pattern shorter than the
 *  depth repeats its last symbol). */
export function outlinePattern(numbering: NumberingPreset): string {
   return numbering === 'letters' ? '1.a.i' : '1.1.1'
}

/** The Typst counting symbol of each style; '' prints no number. */
const COUNTING_SYMBOLS: Readonly<Record<CounterStyle, string>> = {
   decimal: '1', lowerAlpha: 'a', upperAlpha: 'A', lowerRoman: 'i', upperRoman: 'I', none: '',
}

/** The rules per level as the array of dictionaries `tree-number` reads, every key written. */
function rulesLiteral(rules: NumberingRules): string {
   const levels = rules.levels.map(level => [
      `style: ${typstStringLiteral(COUNTING_SYMBOLS[level.style])}`,
      `parents: ${level.parents === true}`,
      `before: ${typstStringLiteral(level.before ?? '')}`,
      `after: ${typstStringLiteral(level.after ?? '')}`,
   ].join(', '))
   return `(${levels.map(level => `(${level})`).join(', ')},)`
}

/** The `tree-number` call printing the outline of the numbers `numbers` (a Typst array) under `rules`. */
export function treeNumberCall(numbers: string, rules: NumberingRules): string {
   return `tree-number(${numbers}, ${rulesLiteral(rules)}, join: ${typstStringLiteral(rules.join ?? DEFAULT_JOIN)}, deeper: ${rules.deeper !== 'none'})`
}

// A printed outline of more parts than this is set in a box of the width below: an auto column takes its content's
// full width when that fits the page, which would leave the other columns of a deep tree none. Twelve parts of two
// digits stay under the box's width at 10 pt (about 48 mm), so no number left unboxed is wider than a boxed one; the
// deepest tree wraps onto three lines, and a run of kept rows still fits a page.
const OUTLINE_WRAP_PARTS = 12
const OUTLINE_WRAP_MM = 60

/** The outline written where it prints, `level` being the Typst name of its number of parts: a zero-width space after
 *  each dot gives a deep number places to wrap, and a number of more than `OUTLINE_WRAP_PARTS` parts is set in a box
 *  of `OUTLINE_WRAP_MM`. Conditions compare the outline as the plain string. */
export function breakableOutline(outline: string, level: string): string {
   const text = 'outline-text'
   return `{ let ${text} = ${outline}.replace(".", ".\\u{200b}"); if ${level} > ${OUTLINE_WRAP_PARTS} { box(width: ${OUTLINE_WRAP_MM}mm, ${text}) } else { ${text} } }`
}

// An outline printed by rules of more characters than this is set in the same box: twelve parts of two digits and their
// joins. The zero-width spaces `tree-number` writes after each join are not counted.
const OUTLINE_WRAP_CHARS = 36

/** The outline printed by rules where it prints: its places to wrap are already in the text (after each join, whatever
 *  the join is), and an outline of more than `OUTLINE_WRAP_CHARS` characters is set in a box of `OUTLINE_WRAP_MM`. */
export function breakableShown(outline: string): string {
   return `{ if ${outline}.replace("\\u{200b}", "").clusters().len() > ${OUTLINE_WRAP_CHARS} { box(width: ${OUTLINE_WRAP_MM}mm, ${outline}) } else { ${outline} } }`
}

/** The argument of `filter` keeping the items a visibility shows, its test written on `item`: a condition's own
 *  name when it is shown by it and the items are not indexed, else a function of the item (of the index and the
 *  item when they are). */
function itemFilter(test: string, mode: VisibilityMode, item: string, indexed: boolean): string {
   if (!indexed && mode === 'showWhen' && test.endsWith(`(${item})`) && !test.slice(0, -item.length - 2).includes('(')) return test.slice(0, -item.length - 2)
   return `${indexed ? `((_, ${item}))` : item} => ${shownTest(test, mode)}`
}

/** The loop over the items of `scope`'s array that print, `filter` the item filter's test and mode (null keeps
 *  every item). `numbered` binds each item's number among the printed items; `indexed` its index in the array,
 *  taken before the filter, which a copy label reads. A table's row range is never indexed. */
export function repeatLoopHead(
   scope:   RepeatScope,
   filter:  { test: string; mode: VisibilityMode } | null,
   options: { numbered: boolean; indexed: boolean },
): RepeatLoopHead {
   if (scope.tree !== undefined) return treeLoopHead(scope, scope.tree, filter)
   const { numbered, indexed } = options
   const item = indexed ? `(${scope.index}, ${scope.item})` : scope.item
   return {
      printed:   `rows(${typstStringLiteral(scope.array)})${indexed ? '.enumerate()' : ''}${filter === null ? '' : `.filter(${itemFilter(filter.test, filter.mode, scope.filterItem, indexed)})`}`,
      binding:   numbered ? `(${scope.number}, ${item})` : item,
      numbering: numbered ? '.enumerate(start: 1)' : '',
   }
}

/** The loop of a tree range: the entries `tree-rows` gives, the filter's test written on the item and its depth, and
 *  the prelude binding the item, its number among its printed siblings, its level, its outline as it prints and, when
 *  that is not the decimal path, the path. Always numbered. The keeps the range applies are named in the call
 *  (`open-depth`, `keep`, `height`, `keep-last`). */
function treeLoopHead(scope: RepeatScope, tree: TreeLoop, filter: { test: string; mode: VisibilityMode } | null): RepeatLoopHead {
   const items = `rows(${typstStringLiteral(scope.array)})`
   const shown = filter === null ? null : `(${scope.filterItem}, ${scope.filterDepth}) => ${shownTest(filter.test, filter.mode)}`
   const settings = [items, `key: ${typstStringLiteral(tree.child)}`, ...(shown === null ? [] : [`shown: ${shown}`])]
   if (tree.open === true) settings.push(`open-depth: ${TREE_OPEN_DEPTH_CAP}`)
   if (tree.keep === true) {
      settings.push('keep: true')
      if (tree.height !== undefined && tree.height > 1) settings.push(`height: ${tree.height}`)
      if (tree.keepLast === true) settings.push('keep-last: true')
   }
   const numbers = `${scope.entry}.number`
   const path = `numbering(${typstStringLiteral(outlinePattern('numbers'))}, ..${numbers})`
   const outline = typeof tree.numbering === 'string' ? `numbering(${typstStringLiteral(outlinePattern(tree.numbering))}, ..${numbers})` : treeNumberCall(numbers, tree.numbering)
   return {
      printed:    `tree-rows(${settings.join(', ')})`,
      binding:    scope.entry,
      numbering:  '',
      prelude:    [
         `let ${scope.item} = ${scope.entry}.line`,
         `let ${scope.number} = ${numbers}.last()`,
         `let ${scope.level} = ${scope.entry}.depth + 1`,
         `let ${scope.outline} = ${outline}`,
         ...(tree.numbering === 'numbers' ? [] : [`let ${scope.outlinePath} = ${path}`]),
      ],
      anyPrinted: shown === null ? `${items}.len() > 0` : `${items}.any(${scope.filterItem} => (${shown})(${scope.filterItem}, 0))`,
   }
}

/** The label of the copy of the Repeat or repeated grid `nodeId` written for the current item: `rep-<id>-` and
 *  the item's index in its array, preceded at depth > 0 by the indices of the items around it, joined with dots
 *  (`rep-<id>-0.2`). The preview only: an exported source carries no copy label. */
export function copyLabel(nodeId: NodeId, depth: number): string {
   const trail = Array.from({ length: depth + 1 }, (_unused, level) => `str(${loopNames(level).index})`).join(' + "." + ')
   return `label(${typstStringLiteral(`rep-${nodeId}-`)} + ${trail})`
}

/** The label of the copy of a tree range's line in the table `nodeId`: `rep-<id>-` and the line's path (its index in
 *  its own array at every level, before the filter), joined with dots, preceded at depth > 0 by the indices of the
 *  items around the table (`rep-<id>-0.2.1`). The preview only. */
export function treeCopyLabel(nodeId: NodeId, depth: number): string {
   const around = Array.from({ length: depth }, (_unused, level) => `str(${loopNames(level).index}) + "."`)
   const trail = [...around, `${loopNames(depth).entry}.path.map(str).join(".")`].join(' + ')
   return `label(${typstStringLiteral(`rep-${nodeId}-`)} + ${trail})`
}

/** The key of the open-row markers of a tree range's line in the table `nodeId`: `tree-open-<id>-` and the line's
 *  path, preceded at depth > 0 by the indices of the items around the table, so two prints of one table never share
 *  a key (the second would take its open rows for repeats). Written in the export too: the markers decide what an
 *  open row prints. */
export function treeOpenKey(nodeId: NodeId, depth: number): string {
   const around = Array.from({ length: depth }, (_unused, level) => `str(${loopNames(level).index}) + "."`)
   return [typstStringLiteral(`tree-open-${nodeId}-`), ...around, `${loopNames(depth).entry}.path.map(str).join(".")`].join(' + ')
}

/** Whether a node, or one inside it, is a table whose tree prints open rows: a repeat around it binds its items'
 *  indices, which the open-row keys read, in the export too. */
export function holdsOpenTree(node: FlowNode): boolean {
   let found = false
   walkNodes([node], { kind: 'flow' }, [], 'flow', ({ node: inner }) => {
      if (treeRangeUses(inner).opens) found = true
   })
   return found
}

/** What a node's tree table ranges need from the helpers: whether any keeps its runs, whether any prints open rows, and
 *  whether any is numbered by rules per level. */
function treeRangeUses(node: FlowNode): { keeps: boolean; opens: boolean; numbers: boolean } {
   let keeps = false
   let opens = false
   let numbers = false
   if (node.kind === 'block' && node.type === 'table') {
      for (const binding of node.rowBindings ?? []) {
         if (nestedChildKey(binding.repeat, binding.nested) === null) continue
         const settings = treeKeepsOf(binding)
         if (settings.withFirstChild) keeps = true
         if (settings.repeatOpen) opens = true
         if (typeof binding.numbering === 'object') numbers = true
      }
   }
   return { keeps, opens, numbers }
}

/** The path a lookup reads, relative to the item when it reads one (none for the item itself), and the `from:`
 *  argument that goes with it. */
function lookupArguments(path: DataPath, scope: RepeatScope | null): string[] {
   const item = itemPathOf(path)
   if (scope === null || item === null) return [typstStringLiteral(path)]
   return [item.inItem === null ? 'none' : typstStringLiteral(item.inItem), `from: ${scope.item}`]
}

/** Where a test is written inside a repeat bound as `scope`, or outside every repeat (null). `filtering` is
 *  the test that picks the items that print, which binds the item as `item` and has no number yet. */
export function testScope(scope: RepeatScope | null, filtering = false): TestScope {
   if (scope === null) {
      const names = loopNames(0)
      return { array: null, item: names.item, number: names.number, level: null, outline: null }
   }
   // Outside a tree an item's level is 1 and its outline its number. In a tree a rule tests the decimal path, whatever
   // the outline prints.
   const tree = scope.tree !== undefined
   if (filtering) return { array: scope.array, item: scope.filterItem, number: null, level: tree ? `${scope.filterDepth} + 1` : '1', outline: null }
   const outline = scope.tree === undefined ? `str(${scope.number})` : scope.tree.numbering === 'numbers' ? scope.outline : scope.outlinePath
   return { array: scope.array, item: scope.item, number: scope.number, level: tree ? scope.level : '1', outline }
}

/** The expression printing the chip at `path` where `scope` is the repeat in force: the lookup formatted by its
 *  field (a money field without a currency is in euros), the item's number, level or outline for a built-in field
 *  (outside a tree the level is 1 and the outline the number), or null for a path that has no value to read there. */
export function chipExpression(press: PressLayer, path: DataPath, scope: RepeatScope | null): string | null {
   if (!isPathInScope(path, scope?.array ?? null)) return null
   const reserved = reservedFieldOf(path)
   if (reserved !== null) {
      if (scope?.array !== reserved.array) return null
      if (reserved.key === LEVEL_KEY) return scope.tree === undefined ? '"1"' : `str(${scope.level})`
      if (reserved.key === OUTLINE_KEY) {
         if (scope.tree === undefined) return `str(${scope.number})`
         return typeof scope.tree.numbering === 'string' ? breakableOutline(scope.outline, scope.level) : breakableShown(scope.outline)
      }
      return `str(${scope.number})`
   }
   const field = printingFieldAt(press.fields, path)
   const format = field === null ? null : effectiveFormat(field)
   const settings = lookupArguments(path, scope)
   if (format !== null && format !== 'text') settings.push(`format: ${typstStringLiteral(format)}`)
   if (field?.digits !== undefined) settings.push(`digits: ${field.digits}`)
   if (format === 'money') settings.push(`currency: ${typstStringLiteral(field?.currency ?? DEFAULT_CURRENCY)}`)
   return `field(${settings.join(', ')})`
}

/** The color a property bound to `path` prints where `scope` is the repeat in force, `fallback` (a Typst color, or
 *  null for none) when the data gives none: a `color-at` call. Null when the binding cannot read there (no Color
 *  field at the path, or an item of an array not in scope): the property then prints its own value. */
export function colorExpression(press: PressLayer, path: DataPath, scope: RepeatScope | null, fallback: string | null, property: BoundProperty): string | null {
   if (bindingPathProblem(press.fields, path, property, [scope?.array ?? null]) !== null) return null
   const settings = lookupArguments(path, scope)
   if (fallback !== null) settings.push(`fallback: ${fallback}`)
   return `color-at(${settings.join(', ')})`
}

/** The opening printing a text in the color bound to `path`, in force where `scope` is, closed by one bracket. A value
 *  that is not a hex color sets nothing, so the text keeps the color around it. Null when the binding cannot read
 *  there. */
export function dataColorOpening(press: PressEmitter | undefined, path: DataPath | undefined, scope: RepeatScope | null): string | null {
   const color = path === undefined ? null : press?.color(path, scope, null, 'color') ?? null
   return color === null ? null : `#text(..{ let paint = ${color}; if paint != none { (fill: paint) } })[`
}

/** The image an image leaf bound to `path` prints where `scope` is the repeat in force: a `data-image` call with
 *  `fallback` (a Typst expression) for a value naming no file, sized by `settings` like the stored image. Null when
 *  the binding cannot read there (no Image field at the path, or an item of an array not in scope): the leaf then
 *  prints its own image. */
export function imageExpression(press: PressLayer, path: DataPath, scope: RepeatScope | null, fallback: string, settings: readonly string[]): string | null {
   if (bindingPathProblem(press.fields, path, 'image', [scope?.array ?? null]) !== null) return null
   return `data-image(${[...lookupArguments(path, scope), `fallback: ${fallback}`, ...settings].join(', ')})`
}

/** The emitter of a document's Press and what it needs from the helpers, for the rules at `sites` (the
 *  document's, and those of any stand-in written in place of a node). `standIns` are the trees written in place of
 *  the document's own nodes (the last good versions of quarantined nodes): what they read from the data needs its
 *  helpers defined too, or the page calls a helper that does not exist. `names` keys the condition names the
 *  emitter's tests write. */
export function pressEmission(
   document: TypstDocument,
   press:    PressLayer,
   sites:    readonly RuleSite[],
   standIns: readonly FlowNode[] = [],
): { emitter: PressEmitter; uses: PressUses; names: string } {
   const rules = ruleEmitter(press.fields, sites)
   const formats = new Set<DataFieldFormat>()
   let repeats = false
   let trees = false
   let itemItself = false
   let colors = false
   let images = false
   for (const usage of pathUsages(document, () => true, standIns)) {
      if (usage.kind === 'repeat') repeats = true
      if (usage.kind === 'nested' && nestedChildKey(itemPathOf(usage.path)?.array, usage.path) !== null) trees = true
      if (usage.kind === 'property' && valueTypeAt(press.fields, usage.path) === 'color' && usage.property !== 'image') {
         colors = true
         if (itemValueArray(usage.path) !== null) itemItself = true
      }
      if (usage.kind === 'property' && valueTypeAt(press.fields, usage.path) === 'image' && usage.property === 'image') {
         images = true
         if (itemValueArray(usage.path) !== null) itemItself = true
      }
      if (usage.kind !== 'chip') continue
      if (itemValueArray(usage.path) !== null) itemItself = true
      const field = printingFieldAt(press.fields, usage.path)
      const format = field === null ? null : effectiveFormat(field)
      if (format !== null) formats.add(format)
   }
   let treeKeeps = false
   let openRows = false
   let treeNumbers = false
   const collectKeeps = ({ node }: { node: FlowNode }): void => {
      const uses = treeRangeUses(node)
      if (uses.keeps) treeKeeps = true
      if (uses.opens) openRows = true
      if (uses.numbers) treeNumbers = true
   }
   if (trees) {
      walkDocument(document, collectKeeps)
      for (const root of standIns) walkNodes([root], { kind: 'flow' }, [], 'flow', collectKeeps)
   }
   return {
      emitter: {
         chip:  (path, scope) => chipExpression(press, path, scope),
         test:  rules.test,
         color: (path, scope, fallback, property) => colorExpression(press, path, scope, fallback, property),
         image: (path, scope, fallback, settings) => imageExpression(press, path, scope, fallback, settings),
      },
      uses: { formats, repeats, trees, treeKeeps, openRows, treeNumbers, itemItself, colors, images, helpers: rules.helpers, conditions: rules.definitions },
      names: rules.names,
   }
}

// ############
// # PREAMBLE #
// ############

/** Where `data-image` reads a path its table does not hold: 'preview' prints the fallback, 'folder' reads the file,
 *  'embedded' prints the fallback while the written sample is the data and reads the file with `--input data=`. */
export type ImageReading = 'preview' | 'folder' | 'embedded'

const DATA_IMAGE_HELPERS: Readonly<Record<ImageReading, string>> = { preview: DATA_IMAGE_PREVIEW, folder: DATA_IMAGE_EXPORT, embedded: DATA_IMAGE_EMBEDDED }

export interface PressPreambleOptions {
   locale:     string
   /** 'embedded' writes `sampleJson` into the source as the default data. */
   data:       PressDataForm
   /** The active sample's JSON text. */
   sampleJson: string
   uses:       PressUses
   /** Written when an image reads the data: the comment and binding of `image-files` (sampleImageEmit.ts), and
    *  whether `data-image` prints the fallback for a path it does not hold (the preview) or reads it from the
    *  folder (an export). */
   images?:    { files: string; reading: ImageReading }
}

/** The rule helpers the document calls, in the order they are written. */
function ruleHelperParts(helpers: ReadonlySet<RuleHelper>, datesWritten: boolean): string[] {
   const orders = (['above', 'below', 'at-least', 'at-most'] as const).filter(helper => helpers.has(helper))
   return [
      ...(helpers.has('date-of') && !datesWritten ? [DATE_OF] : []),
      ...(helpers.has('text-at') ? [TEXT_AT] : []),
      ...(helpers.has('number-at') ? [NUMBER_AT] : []),
      ...(helpers.has('date-at') ? [DATE_AT] : []),
      ...(helpers.has('same') ? [SAME] : []),
      ...(orders.length > 0 ? [[COMPARABLE, ...orders.map(helper => ORDER_TESTS[helper])].join('\n')] : []),
      ...(helpers.has('includes') ? [INCLUDES] : []),
      ...(helpers.has('when') ? [WHEN] : []),
   ]
}

/** What a source with no data of its own says when compiled without `--input data=`. */
const NO_DATA_MESSAGE = 'No data: compile with --input data=<file.json>'

/** The comment and the `data` binding, each line ending with a newline. */
function dataBinding(data: PressDataForm, sampleJson: string): string {
   if (data === 'input') {
      return `// Data: the JSON file named by \`--input data=<path>\` (relative to this file). Compiling without it stops.\n`
         + `#let data = if "data" in sys.inputs { json(sys.inputs.data) } else { panic(${typstStringLiteral(NO_DATA_MESSAGE)}) }\n`
   }
   const fallback = data === 'file' ? 'data.json beside it' : 'the sample written here'
   const source = data === 'file' ? typstStringLiteral('data.json') : `bytes(${typstStringLiteral(sampleJson)})`
   return `// Data: the JSON file named by \`--input data=<path>\` (relative to this file), else ${fallback}.\n`
      + `#let data = json(sys.inputs.at("data", default: ${source}))\n`
}

/** The data binding, the locale, the helpers the document uses and its named conditions, each line ending with
 *  a newline. */
export function pressPreamble({ locale, data, sampleJson, uses, images }: PressPreambleOptions): string {
   const writesLongDates = uses.formats.has('date')
   const writesShortDates = uses.formats.has('shortDate')
   const writesIsoDates = uses.formats.has('isoDate')
   const writesDates = writesLongDates || writesShortDates || writesIsoDates
   const conditions = conditionsSection(uses.conditions)
   const parts = [
      dataBinding(data, sampleJson)
         + `// Numbers, amounts and dates are written the way this language writes them.\n`
         + `#let locale = ${typstStringLiteral(locale)}`,
      uses.itemItself || uses.helpers.has('item-itself') ? VALUE_AT_ITSELF : VALUE_AT,
      ...(uses.repeats ? [ROWS] : []),
      ...(uses.trees ? [TREE_ROWS] : []),
      ...(uses.treeNumbers ? [TREE_NUMBER] : []),
      ...(uses.treeKeeps ? [TREE_KEEP] : []),
      ...(uses.openRows ? [TREE_OPEN] : []),
      ...(uses.helpers.has('present') ? [PRESENT] : []),
      NUMBERS,
      ...(uses.formats.has('money') ? [MONEY] : []),
      ...(uses.formats.has('percent') ? [PERCENT] : []),
      ...(writesDates ? [DATE_OF] : []),
      ...(writesLongDates ? [DATES] : []),
      ...(writesShortDates ? [SHORT_DATES] : []),
      [
         FIELD_OPEN,
         ...(uses.formats.has('money') ? [FIELD_MONEY] : []),
         ...(uses.formats.has('percent') ? [FIELD_PERCENT] : []),
         ...(writesLongDates ? [FIELD_DATE] : []),
         ...(writesShortDates ? [FIELD_SHORT_DATE] : []),
         ...(writesIsoDates ? [FIELD_ISO_DATE] : []),
         FIELD_CLOSE,
      ].join('\n'),
      ...(uses.colors ? [COLOR_AT] : []),
      ...(uses.images && images !== undefined ? [IMAGE_PATH_AT, images.files, DATA_URI_IMAGE, DATA_IMAGE_HELPERS[images.reading]] : []),
      ...ruleHelperParts(uses.helpers, writesDates),
      ...(conditions === '' ? [] : [conditions]),
   ]
   return `${parts.join('\n\n')}\n`
}
