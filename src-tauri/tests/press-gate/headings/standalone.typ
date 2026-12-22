// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\"items\": [{}, {}, {}]}")))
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

// The items of the array at a path, or none at all: a repeat over a missing array prints no row.
#let rows(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) == array { value } else { () }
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

// One bound value as text, or none, which prints nothing: a missing key, a wrong type or a value that does not
// read. Text, not content, so the printed value keeps the place of the call in the source.
#let field(path, from: data, format: auto, digits: auto, currency: "EUR") = {
  let value = value-at(path, from: from)
  if value == none { none }
  else if format == "number" { format-number(value, digits: digits) }
  else if format == "amount" { format-number(value, digits: if digits == auto { 2 } else { digits }) }
  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}

// The names a raw Typst block reads.
#let raw-scope = (
  data: data,
  locale: locale,
  value-at: value-at,
  rows: rows,
  number-marks: number-marks,
  decimal-pattern: decimal-pattern,
  to-decimal: to-decimal,
  format-number: format-number,
  field: field,
)
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

#block(eval("#block(height: 242mm)[Top 1]", mode: "markup", scope: raw-scope))

= Head 1

Body 1

#pagebreak()

#block(eval("#block(height: 245mm)[Top 2]", mode: "markup", scope: raw-scope))

== Head 2

Body 2

#pagebreak()

#block(eval("#block(height: 248mm)[Top 3]", mode: "markup", scope: raw-scope))

=== Head 3

Body 3

#pagebreak()

#block(eval("#block(height: 244mm)[Top 4]", mode: "markup", scope: raw-scope))

#block(sticky: true, width: 100%, above: 11pt)[= Head 4]

Body 4

#pagebreak()

#block(eval("#block(height: 246mm)[Top 5]", mode: "markup", scope: raw-scope))

#block(sticky: true, width: 50%)[== Head 5]

Body 5

#pagebreak()

#block(eval("#block(height: 247mm)[Top 6]", mode: "markup", scope: raw-scope))

#block(sticky: true, width: 100%, below: 11pt)[#align(center)[#block(width: 60%)[=== Head 6]]]

Body 6

#pagebreak()

#block(eval("#block(height: 244mm)[Grid top]", mode: "markup", scope: raw-scope))

#grid(
  columns: (1fr, 1fr),
  [#block(sticky: true, width: 100%, above: 11pt)[= Cell head]

Cell body],
  [Beside],
)

#pagebreak()

#block(eval("#block(height: 244mm)[Repeat top]", mode: "markup", scope: raw-scope))

#{
  let printed-rows = rows("items")
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for row in printed-rows {(
    [#block(breakable: false, width: 100%)[#block(sticky: true, width: 100%, above: 11pt)[== Item head]

Item body]],
  )},
)]
}

#pagebreak()

#block(eval("#block(height: 244mm)[Table top]", mode: "markup", scope: raw-scope))

#block(sticky: true, width: 100%, above: 11pt)[= Table head]

#table(
  columns: (1fr,),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Table cell], table.hline(stroke: 1pt + table-ink)),
  [Table row],
)

#pagebreak()

#block(eval("#block(height: 244mm)[Image top]", mode: "markup", scope: raw-scope))

#block(sticky: true, width: 100%, above: 11pt)[= Image head]

#block(eval("#block(height: 60mm)[Image body]", mode: "markup", scope: raw-scope))
