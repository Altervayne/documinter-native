// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> doc.typ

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
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show figure.caption: set text(size: 0.85em, fill: rgb("#6b7280"))
#show figure.where(kind: table): set block(breakable: true)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n \"rows\": [],\n \"cover\": \"\",\n \"cards\": [\n  {\n   \"name\": \"A\",\n   \"picture\": \"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2MCA0MCI+PHJlY3Qgd2lkdGg9IjYwIiBoZWlnaHQ9IjQwIiBmaWxsPSIjYjMyNjFlIi8+PC9zdmc+\"\n  },\n  {\n   \"name\": \"B\",\n   \"picture\": \"\"\n  },\n  {\n   \"name\": \"C\",\n   \"picture\": \"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2MCA0MCI+PHJlY3Qgd2lkdGg9IjYwIiBoZWlnaHQ9IjQwIiBmaWxsPSIjMWM3MWQ4Ii8+PC9zdmc+\"\n  }\n ]\n}\n")))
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

// Characters no portable file name holds, and the device names Windows reserves. Bound once: a regex built inside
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
}

// The sample written here names no image this file holds, so while no --input data= is given every image prints its
// fallback. With --input data= every path is read from the folder this file sits in.
#let image-files = (:)

// An image the data carries as a data URI ("data:image/png;base64,..."), drawn through an SVG pointing at it. A
// payload that is not valid base64, or not of the type it names, draws a blank: check the data before compiling.
#let data-uri-image(uri, ..settings) = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\"><image href=\"" + uri + "\"/></svg>"), format: "svg", ..settings)

// An image read from the sample written in this file, from the file the data names with --input data=, or carried as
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
}
#set page(paper: "a4", margin: (top: 45mm, right: 20mm, bottom: 40mm, left: 20mm), fill: rgb("#ffffff"), header: [#align(left)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 72.79pt); layout(area => block(width: measure(picture, width: area.width).width, figure(kind: image, numbering: none, caption: [#"Headmark"], picture))) }]], footer: [#context { figure(kind: table, numbering: none, caption: [#"Footmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([foot-head], [N], table.hline(stroke: 1pt + table-ink)),
  [foot-cell], [1],
)])) }], background: flow-items("behind"), foreground: { [#place(top + left, dx: 180mm, dy: 100mm)[#box[#box(width: 15mm)[#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); figure(kind: image, numbering: none, caption: [#"Stampedmark"], picture) }]]]]]; flow-items("front") })

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 60%, figure(kind: image, caption: [#"Widemark"], picture)) }]

#align(left)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 25%, figure(kind: image, caption: [#"Leftmark"], picture)) }]

#align(right)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 25%, figure(kind: image, caption: [#"Rightmark"], picture)) }]

#align(right)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 60pt); layout(area => block(width: measure(picture, width: area.width).width, figure(kind: image, caption: [#"Tallmark"], picture))) }]

#align(left)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 30%, figure(kind: image, caption: [#"Longmark of a caption that says a good deal more than its picture does and so runs on to a second line"], picture)) }]

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 20%, figure(kind: image, caption: [#"Oddmark #pagebreak() *b* _i_ $x$ [a] \"q\" \\ <l> @r // end"], picture)) }]

#align(center)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 10%)]

#align(right)[#block(width: 60%)[#context { figure(kind: table, caption: [#"Sharedmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([shared-head], [N], table.hline(stroke: 1pt + table-ink)),
  [shared-cell], [1],
)])) }]]

#layout(area => { let body = [#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([fitted-head], [N], table.hline(stroke: 1pt + table-ink)),
  [fitted-cell], [1],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Fittedmark"], align(align.alignment.x, body))) })

#align(right)[#layout(area => { let body = [#table(
  columns: (auto, auto),
  align: (center, right),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([ended-head], [N], table.hline(stroke: 1pt + table-ink)),
  [ended-cell], [1],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Endedmark"], align(align.alignment.x, body))) })]

#grid(
  columns: (1fr, auto),
  grid.cell(align: right + horizon)[#context { figure(kind: table, caption: [#"Celledmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([celled-head], [N], table.hline(stroke: 1pt + table-ink)),
  [celled-cell], [1],
)])) }],
  [#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 45pt); layout(area => block(width: measure(picture, width: area.width).width, figure(kind: image, caption: [#"Automark"], picture))) }]],
)

#columns(2)[#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 50%, figure(kind: image, caption: [#"Columnmark"], picture)) }]

#context { figure(kind: table, caption: [#"Columnedmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([columned-head], [N], table.hline(stroke: 1pt + table-ink)),
  [columned-cell], [1],
)])) }]

#{
  let printed-rows = rows("cards")
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for row in printed-rows {(
    [#block(breakable: false, width: 100%)[#align(center)[#{ let picture = data-image("picture", from: row, fallback: image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%), width: 100%); block(width: 15%, figure(kind: image, caption: [#"Cardmark"], picture)) }]

#block(width: 40%)[#context { figure(kind: table, caption: [#"Countedmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([counted-head], [N], table.hline(stroke: 1pt + table-ink)),
  [counted-cell], [1],
)])) }]]],
  )},
)]
}

#align(center)[#{ let picture = data-image("cover", fallback: image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%), width: 100%); block(width: 15%, figure(kind: image, caption: [#"Keptmark"], picture)) }]

#align(center)[#{ let picture = data-image("cover", fallback: none, width: 100%); if picture != none { block(width: 15%, figure(kind: image, caption: [#"Gonemark"], picture)) } }]

#align(center)[#block(width: 100%, height: 8em)[]]

#block(width: 100%, height: 2.5em)[]

#pagebreak()

Host

#flow-item-marker(center, dx: 0mm, dy: 20mm)[#box[#box(width: 50mm, height: 40mm, clip: true)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%, height: 100%, fit: "cover"); pad(bottom: 0.25em, figure(kind: image, caption: [#"Filledmark"], block(height: 1fr, picture))) }]]]

#flow-item-marker(center, dx: 60mm, dy: 20mm)[#box[#box(height: 40mm)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 100%); layout(area => block(width: measure(picture, width: area.width, height: area.height).width, pad(bottom: 0.25em, figure(kind: image, caption: [#"Raisedmark"], block(height: 1fr, picture))))) }]]]

#flow-item-marker(center, dx: 0mm, dy: 80mm)[#box[#box(width: 40mm)[#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); figure(kind: image, caption: [#"Followedmark"], picture) }]]]]

#flow-item-marker(center, dx: 60mm, dy: 80mm)[#box[#layout(area => { let body = [#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([floated-head], [N], table.hline(stroke: 1pt + table-ink)),
  [floated-cell], [1],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Floatedmark"], align(align.alignment.x, body))) })]]

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 20%, figure(kind: image, caption: [#"Lastmark"], picture)) }]

#context { figure(kind: table, caption: [#"Finalmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([final-head], [N], table.hline(stroke: 1pt + table-ink)),
  [final-cell], [1],
)])) }
