// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> exhibitor-guide.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> exhibitor-guide.typ

#let accent = rgb("#2dcea8")
// Typst paints in the order it lays out, so an item placed in the flow lies under the text after it. A flow item
// leaves only a marker at its anchor, sticky and of no height: the item, the width and alignment of the container
// it sits in, and its layer. The page draws it on that layer from the marker's position.
#let flow-item-marker(side, dx: 0pt, dy: 0pt, layer: "front", body) = block(sticky: true, below: 0pt, layout(size => [#metadata((layer: layer, width: size.width, align: align.alignment, side: side, dx: dx, dy: dy, body: body)) <flow-item>]))
// The flow items of this page on one layer, each in a block as wide as its container at its marker. A page region
// is laid out centered, so the container's alignment is set again.
#let flow-items(layer) = context {
  let page = here().page()
  for marker in query(<flow-item>) {
    let at = marker.location().position()
    let item = marker.value
    if at.page == page and item.layer == layer {
      place(top + left, dx: at.x, dy: at.y, block(width: item.width, { set align(item.align); place(item.side, dx: item.dx, dy: item.dy, item.body) }))
    }
  }
}
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Exhibitor guide")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"fair\": {\n    \"name\": \"Paper & Print Fair 2026\",\n    \"city\": \"Lyon\",\n    \"dates\": \"12-14 March 2026\"\n  },\n  \"exhibitors\": [\n    {\n      \"name\": \"Atelier Pli\",\n      \"stand\": \"12\",\n      \"hall\": \"A\",\n      \"description\": \"Folded books and pop-up cards, made by hand in Lyon.\",\n      \"offer\": \"10% off every pop-up card\",\n      \"featured\": true\n    },\n    {\n      \"name\": \"Encres Delorme\",\n      \"stand\": \"7\",\n      \"hall\": \"B\",\n      \"description\": \"Inks ground from mineral pigments, sold by the gram.\",\n      \"featured\": false\n    },\n    {\n      \"name\": \"Reliure Ferrand\",\n      \"stand\": \"21\",\n      \"hall\": \"A\",\n      \"description\": \"Leather and cloth bindings, restored or new.\",\n      \"offer\": \"Initials gilded for free\",\n      \"featured\": false\n    },\n    {\n      \"name\": \"Papeterie du Rhône\",\n      \"stand\": \"3\",\n      \"hall\": \"B\",\n      \"description\": \"Paper made from cotton rag, in forty colors.\",\n      \"featured\": true\n    },\n    {\n      \"name\": \"Studio Grain\",\n      \"stand\": \"15\",\n      \"hall\": \"A\",\n      \"description\": \"Letterpress posters printed on a Heidelberg platen.\",\n      \"offer\": \"\"\n    },\n    {\n      \"name\": \"Les Cahiers Bleus\",\n      \"stand\": \"9\",\n      \"hall\": \"C\",\n      \"description\": \"Notebooks sewn by hand, every one numbered.\"\n    }\n  ],\n  \"papers\": [\n    {\n      \"name\": \"Rives BFK\",\n      \"maker\": \"Arches\",\n      \"weights\": \"250 g, 280 g\",\n      \"price\": 4.8\n    },\n    {\n      \"name\": \"Munken Pure\",\n      \"maker\": \"Arctic Paper\",\n      \"weights\": \"120 g, 150 g, 300 g\",\n      \"price\": 1.2\n    },\n    {\n      \"name\": \"Tintoretto Gesso\",\n      \"maker\": \"Fedrigoni\",\n      \"weights\": \"250 g\",\n      \"price\": 3.4\n    },\n    {\n      \"name\": \"Somerset Velvet\",\n      \"maker\": \"St Cuthberts Mill\",\n      \"weights\": \"250 g, 300 g\",\n      \"price\": 6.5\n    },\n    {\n      \"name\": \"Pop’Set\",\n      \"maker\": \"Arjowiggins\",\n      \"weights\": \"170 g, 240 g\",\n      \"price\": 2.1\n    },\n    {\n      \"name\": \"Washi Kozo\",\n      \"maker\": \"Awagami\",\n      \"weights\": \"45 g\",\n      \"price\": 7.9\n    },\n    {\n      \"name\": \"Conqueror Laid\",\n      \"maker\": \"Antalis\",\n      \"weights\": \"100 g, 120 g\",\n      \"price\": 1.6\n    },\n    {\n      \"name\": \"Keaykolour\",\n      \"maker\": \"Arjowiggins\",\n      \"weights\": \"120 g, 300 g\",\n      \"price\": 2.9\n    }\n  ]\n}\n")))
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

// One bound value as text, or none, which prints nothing: a missing key, a wrong type or a value that does not
// read. Text, not content, so the printed value keeps the place of the call in the source.
#let field(path, from: data, format: auto, digits: auto, currency: "EUR") = {
  let value = value-at(path, from: from)
  if value == none { none }
  else if format == "number" { format-number(value, digits: digits) }
  else if format == "amount" { format-number(value, digits: if digits == auto { 2 } else { digits }) }
  else if format == "money" { format-money(value, digits: digits, currency: currency) }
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

// Conditions over the data, each defined once. One that reads an item of an array takes the item, and its
// number when it reads the row number.
#let featured(item) = value-at("featured", from: item) == true
#let rule-1(item) = present("offer", from: item)
#let premium(item) = above(number-at("price", from: item), 5)
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 22mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Exhibitor guide]]

#field("fair.name"), #field("fair.city"), #field("fair.dates")\.

= Exhibitors

#{
  let printed-rows = rows("exhibitors")
  if printed-rows.len() > 0 [#block(width: 100%, above: 10pt)[#grid(
  columns: (1fr,) * 2,
  gutter: 4mm,
  ..for (row-number, row) in printed-rows.enumerate(start: 1) {(
    [#block(breakable: false, width: 100%, inset: 2.5mm, radius: 2pt, ..if featured(row) { (fill: rgb("#f6f1e4")) })[#flow-item-marker(left, dx: 56mm, dy: 0.5mm)[#box[#box(width: 20mm, height: 7mm, stroke: 0.75pt + rgb("#2f6b4f"), radius: 1.5mm, inset: 1mm)[#align(center + horizon)[Hall #field("hall", from: row)]]]]

=== #str(row-number)\. #field("name", from: row)

Stand #field("stand", from: row), Hall #field("hall", from: row)

#field("description", from: row)

#if rule-1(row) [#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Fair offer: #field("offer", from: row)]]]],
  )},
)]]
}

#pagebreak()

= Featured papers

#{
  let printed-rows = rows("papers")
  if printed-rows.len() > 0 [#pad(x: -2mm, y: -2mm / 2)[#grid(
  columns: (2mm, auto, auto, 1fr, auto, 2mm),
  column-gutter: 0pt,
  inset: (x: 4mm / 2, y: 2mm / 2),
  row-gutter: 0pt,
  ..for (row-number, row) in printed-rows.enumerate(start: 1) {
    (
      grid.cell(inset: 0pt, ..if premium(row) { (fill: rgb("#eef1f0")) })[],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#str(row-number)]],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#field("name", from: row)

#field("maker", from: row)]],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#field("weights", from: row)]],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) }, align: right)[#block(breakable: false)[#field("price", from: row, format: "money", currency: "EUR")]],
      grid.cell(inset: 0pt, ..if premium(row) { (fill: rgb("#eef1f0")) })[],
    )
  },
)]]
}
