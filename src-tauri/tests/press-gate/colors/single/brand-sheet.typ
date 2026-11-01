// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> brand-sheet.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> brand-sheet.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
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
#set document(title: "Brand sheet")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"sheet\": {\n    \"title\": \"Brand sheet\",\n    \"accent\": \"#1c71d8\"\n  },\n  \"brands\": [\n    {\n      \"name\": \"Moulin Vallis\",\n      \"brand\": \"#2f6b4f\",\n      \"tint\": \"#2f6b4f1f\"\n    },\n    {\n      \"name\": \"Encres Delorme\",\n      \"brand\": \"1a5fb4\",\n      \"tint\": \"abc\"\n    },\n    {\n      \"name\": \"Reliure Ferrand\",\n      \"brand\": \"red\"\n    },\n    {\n      \"name\": \"Studio Pli\",\n      \"brand\": \" #e66100 \",\n      \"tint\": \"#fc0a\"\n    },\n    {\n      \"name\": \"Atelier Grain\",\n      \"brand\": \"#613583ff\",\n      \"tint\": \"#ffffff\"\n    }\n  ],\n  \"papers\": [\n    {\n      \"name\": \"Rives BFK\",\n      \"color\": \"#ffd8a8\"\n    },\n    {\n      \"name\": \"Munken Pure\",\n      \"color\": \"a0c4ff\"\n    },\n    {\n      \"name\": \"Washi Kozo\",\n      \"color\": \"nope\"\n    },\n    {\n      \"name\": \"Somerset Velvet\"\n    }\n  ],\n  \"tiles\": [\n    \"#c01c28\",\n    \"26a269\",\n    \"#fff\",\n    \"blue\",\n    null\n  ]\n}\n")))
// Numbers, amounts and dates are written the way this language writes them.
#let locale = "en"

// The value at a dotted path ("client.name") in the given object, or none as soon as a step is missing. A path
// of none is the object itself: an item of an array of plain values.
#let value-at(path, from: data) = {
  if path == none { return from }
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

// The forms of a hex color, bound once: 3, 4, 6 or 8 digits, "#" optional.
#let hex-color = regex("^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$")

// The color at a path when it is a hex color ("#1a7f5a", "1a7f5a", "#abc", with opacity "#1a7f5a80", spaces around
// it ignored), else the fallback: the template's own color, or none where it has none.
#let color-at(path, from: data, fallback: none) = {
  let value = value-at(path, from: from)
  if type(value) != str { return fallback }
  let hex = value.trim()
  if hex.match(hex-color) == none { return fallback }
  rgb(if hex.starts-with("#") { hex } else { "#" + hex })
}
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[#field("sheet.title")]]

#{
  let printed-rows = rows("brands")
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,) * 2,
  gutter: 4mm,
  ..for row in printed-rows {(
    [#block(breakable: false, width: 100%)[#flow-item-marker(left, dx: 50mm, dy: 0mm)[#box[#box(width: 14mm, height: 8mm, stroke: 2pt + color-at("brand", from: row, fallback: rgb("#000000")), fill: color-at("tint", from: row, fallback: rgb("#eeeeee")))[#hide[#block(width: 100%)[X]]]]]

#flow-item-marker(left, dx: 66mm, dy: 0mm)[#box[#box(width: 8mm, height: 8mm, stroke: { let paint = color-at("brand", from: row); if paint == none { none } else { 1pt + paint } })[#hide[#block(width: 100%)[X]]]]]

=== #field("name", from: row)

#block(fill: { let paint = color-at("brand", from: row); if paint == none { rgb("#fffbeb") } else { color.mix((paint, 12%), (rgb("#ffffff"), 88%), space: rgb) } }, stroke: (left: 3pt + color-at("brand", from: row, fallback: rgb("#d97706"))), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Brand color]]],
  )},
)]
}

#{
  let printed-rows = rows("papers")
  if printed-rows.len() > 0 [#grid(
  columns: (12mm, 1fr, 12mm),
  column-gutter: 3mm,
  row-gutter: 1.2em,
  ..for row in printed-rows {
    (
      grid.cell(fill: color-at("color", from: row))[#block(breakable: false)[#hide[#block(width: 100%)[X]]]],
      grid.cell(fill: rgb("#fafafa"))[#block(breakable: false)[#field("name", from: row)]],
      grid.cell(fill: color-at("sheet.accent", fallback: rgb("#f4f4f4")))[#block(breakable: false)[#hide[#block(width: 100%)[X]]]],
    )
  },
)]
}

#{
  let printed-rows = rows("tiles")
  if printed-rows.len() > 0 [#grid(
  columns: (10mm, 1fr),
  row-gutter: 1.2em,
  ..for row in printed-rows {
    (
      grid.cell(fill: color-at(none, from: row))[#block(breakable: false)[#hide[#block(width: 100%)[X]]]],
      [#block(breakable: false)[#field(none, from: row)]],
    )
  },
)]
}

#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Paper], [Color], table.hline(stroke: 1pt + table-ink)),
  ..for row in rows("papers") {(
    table.cell(breakable: false, stroke: (bottom: 0.5pt + color-at("color", from: row, fallback: table-rule)))[#field("name", from: row)],
    table.cell(breakable: false, stroke: (bottom: 0.5pt + color-at("color", from: row, fallback: table-rule)))[#field("color", from: row)],
  )},
)

#table(
  columns: (1fr, 1fr),
  stroke: 0.5pt + color-at("sheet.accent", fallback: table-rule),
  table.header([Sheet], [Accent], table.hline(stroke: 1pt + color-at("sheet.accent", fallback: table-ink))),
  [#field("sheet.title")], [#field("sheet.accent")],
)
