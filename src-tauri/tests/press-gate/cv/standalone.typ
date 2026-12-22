// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> cv-camille-martin.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> cv-camille-martin.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "fr")
#set par(justify: true)
#show heading: set par(justify: false)
#set document(title: "CV - Camille Martin")
#show heading.where(level: 1): set text(size: 24pt, fill: rgb("#1f2a44"))
#show heading.where(level: 1): set block(above: 0pt, below: 0pt)
#show heading.where(level: 2): set text(size: 12.5pt, weight: 400, fill: rgb("#44506b"))
#show heading.where(level: 2): set block(above: 0pt, below: 0pt)
#show heading.where(level: 3): set text(size: 13pt, fill: rgb("#1f2a44"))
#show heading.where(level: 3): set block(above: 11pt, below: 21.82pt)
#show heading.where(level: 3): it => block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#1f2a44")), it)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"full_name\": \"Camille Martin\",\n  \"job_title\": \"Designer graphique\",\n  \"email\": \"camille.martin@exemple.fr\",\n  \"phone\": \"06 98 76 54 32\",\n  \"city\": \"Nantes\"\n}\n")))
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
#set page(paper: "a4", margin: (top: 20mm, right: 25mm, bottom: 20mm, left: 25mm), fill: rgb("#ffffff"), footer: [#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))

#block(width: 100%, below: 0pt)[#align(center)[#set par(justify: false)
#text(fill: rgb("#6b7380"))[Curriculum vitae]]]], background: context if here().page() == 1 [#place(top + left, dx: 0mm, dy: 0mm)[#box[#rect(width: 210mm, height: 46mm, fill: rgb("#e9eff7"), stroke: none)]]

#place(top + left, dx: 0mm, dy: 46mm)[#box[#rect(width: 210mm, height: 1.4mm, fill: rgb("#1f2a44"), stroke: none)]]], foreground: context { [#place(bottom + right, dx: -25mm, dy: -7.2mm)[#box[#context { "Page " + str(counter(page).get().first()) + " sur " + str(counter(page).final().first()) }]]]; if here().page() == 1 [#place(top + left, dx: 25mm, dy: 12.5mm)[#box[#box(width: 160mm)[= #field("full_name")]]]

#place(top + left, dx: 25mm, dy: 26.5mm)[#box[#box(width: 160mm)[== #field("job_title")]]]

#place(top + left, dx: 25mm, dy: 34.5mm)[#box[#box(width: 160mm)[#text(fill: rgb("#44506b"))[#field("email")]#text(fill: rgb("#44506b"))[ · ]#text(fill: rgb("#44506b"))[#field("phone")]#text(fill: rgb("#44506b"))[ · ]#text(fill: rgb("#44506b"))[#field("city")]]]]] })
#v(58mm - 20mm)

=== Profil

#block(width: 100%, below: 19.84pt)[#hide[#block(width: 100%)[X]]]

=== Expérience

#block(width: 100%, below: 4.25pt)[#hide[#block(width: 100%)[X]]]

#block(width: 100%, below: 14.17pt)[#hide[#list(marker: [•], [#block(width: 100%)[X]])]]

#block(width: 100%, below: 4.25pt)[#hide[#block(width: 100%)[X]]]

#block(width: 100%, below: 19.84pt)[#hide[#list(marker: [•], [#block(width: 100%)[X]])]]

=== Formation

#block(width: 100%, below: 19.84pt)[#hide[#list(marker: [•], [#block(width: 100%)[X]])]]

=== Compétences

#block(width: 100%, below: 19.84pt)[#hide[#list(marker: [•], [#block(width: 100%)[X]])]]

=== Portfolio

#block(width: 100%, below: 0pt)[#hide[#block(width: 100%)[X]]]
