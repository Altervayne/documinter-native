// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), lang: "fr")
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\"issued\": \"2026-10-01\", \"due\": \"2026-02-01\", \"later\": \"2026-12-24\", \"sent\": \"2026-08-14T09:30:00Z\"}")))
// Numbers, amounts and dates are written the way this language writes them.
#let locale = "fr"

// The value at a dotted path ("client.name") in the given object, or none as soon as a step is missing.
#let value-at(path, from: data) = {
  let value = from
  for key in path.split(".") {
    value = if type(value) == dictionary { value.at(key, default: none) } else { none }
  }
  value
}

#let number-marks = (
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
}

// The ISO date pattern, built once (see decimal-pattern).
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
}

#let month-names = (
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
}

#let short-month-names = (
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
}

// One bound value as text, or none, which prints nothing: a missing key, a wrong type or a value that does not
// read. Text, not content, so the printed value keeps the place of the call in the source.
#let field(path, from: data, format: auto, digits: auto, currency: "EUR") = {
  let value = value-at(path, from: from)
  if value == none { none }
  else if format == "number" { format-number(value, digits: digits) }
  else if format == "amount" { format-number(value, digits: if digits == auto { 2 } else { digits }) }
  else if format == "date" { format-date(value) }
  else if format == "shortDate" { format-short-date(value) }
  else if format == "isoDate" { date-of(value) }
  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

Long: #field("issued", format: "date")

Short: #field("due", format: "shortDate")

Short: #field("later", format: "shortDate")

ISO: #field("sent", format: "isoDate")
