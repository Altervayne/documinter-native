// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show figure.caption: set text(size: 0.85em, fill: rgb("#6b7280"))
#show figure.where(kind: table): set block(breakable: true)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n \"rows\": [\n  {\n   \"name\": \"Row0\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row1\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row2\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row3\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row4\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row5\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row6\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row7\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row8\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row9\",\n   \"count\": 4,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row10\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row11\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row12\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row13\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row14\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row15\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row16\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row17\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row18\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row19\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row20\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row21\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row22\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row23\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row24\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row25\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row26\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row27\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row28\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row29\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row30\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row31\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row32\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row33\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row34\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row35\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row36\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row37\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row38\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row39\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row40\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row41\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row42\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row43\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row44\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row45\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row46\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row47\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row48\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row49\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row50\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row51\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row52\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row53\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row54\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row55\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row56\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row57\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row58\",\n   \"count\": 5,\n   \"parts\": []\n  },\n  {\n   \"name\": \"Row59\",\n   \"count\": 5,\n   \"parts\": []\n  }\n ]\n}\n")))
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
#set page(width: 120mm, height: 130mm, margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"))

Before

#layout(area => { let body = [#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Name], [Count], table.hline(stroke: 1pt + table-ink)),
  ..for row in rows("rows") {(
    table.cell(breakable: false)[#field("name", from: row)],
    table.cell(breakable: false)[#field("count", from: row, format: "number")],
  )},
  [Total], [60],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Longtable"], align(align.alignment.x, body))) })

After
