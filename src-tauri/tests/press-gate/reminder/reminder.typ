// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> reminder.typ
// Data: data.json beside this file, or another with typst compile --input data=<file.json> reminder.typ
// The data is described in data.schema.json and README.md; samples/ holds example files.

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Reminder")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else data.json beside it.
#let data = json(sys.inputs.at("data", default: "data.json"))
// Numbers, amounts and dates are written the way this language writes them.
#let locale = "en"

// The value at a dotted path ("client.name") in the given object, or none as soon as a step is missing.
#let value-at(path, from: data) = {
  let value = from
  for key in path.split(".") {
    value = if type(value) == dictionary { value.at(key, default: none) } else { none }
  }
  value
}

// Whether the value at a path is present: not missing, null, false, an empty string, array or object.
#let present(path, from: data) = value-at(path, from: from) not in (none, false, "", (), (:))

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

#let currency-marks = (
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

// One bound value as text, or none, which prints nothing: a missing key, a wrong type or a value that does not
// read. Text, not content, so the printed value keeps the place of the call in the source.
#let field(path, from: data, format: auto, digits: auto, currency: "EUR") = {
  let value = value-at(path, from: from)
  if value == none { none }
  else if format == "number" { format-number(value, digits: digits) }
  else if format == "amount" { format-number(value, digits: if digits == auto { 2 } else { digits }) }
  else if format == "money" { format-money(value, digits: digits, currency: currency) }
  else if format == "date" { format-date(value) }
  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}

// The value at a path when it is a JSON number, else none: "12" is text, not a number.
#let number-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) in (int, float) { value } else { none }
}

// Order tests: false when either side is missing, or the two are not both numbers or both dates.
#let comparable(a, b) = (type(a) in (int, float) and type(b) in (int, float)) or (type(a) == str and type(b) == str)
#let above(a, b) = comparable(a, b) and a > b
#let at-least(a, b) = comparable(a, b) and a >= b

// The body with these looks while the condition holds, else unchanged: fill (text color), background (a color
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
}

// Conditions over the data, each defined once. One that reads an item of an array takes the item, and its
// number when it reads the row number.
#let escalated = at-least(number-at("reminder.level"), 2)
#let no-invoice-number = not present("invoice.number")
#let collection-warning = at-least(number-at("reminder.level"), 3) or (at-least(number-at("reminder.level"), 2) and above(number-at("balanceDue"), 5000))
#let final-notice = at-least(number-at("reminder.level"), 3)
#set page(paper: "a4", margin: (top: 30mm, right: 25mm, bottom: 30mm, left: 25mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Payment reminder]]

The amount of #when(escalated, fill: rgb("#b3261e"), bold: true)[#field("balanceDue", format: "money", currency: "EUR")]#when(no-invoice-number, hide: true)[ on invoice ]#when(no-invoice-number, hide: true)[#field("invoice.number")] remains unpaid.

#if collection-warning [Without payment within #when(final-notice, bold: true)[8 days], we will refer the matter to our collection agency.]

Reminder of #field("reminder.date", format: "date")\.
