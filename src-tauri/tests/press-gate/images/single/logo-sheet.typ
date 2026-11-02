// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> logo-sheet.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> logo-sheet.typ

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
#set document(title: "Logo sheet")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"fair\": {\n    \"name\": \"Spring fair\",\n    \"poster\": \"samples/poster.png\"\n  },\n  \"exhibitors\": [\n    {\n      \"name\": \"Atelier Pli\",\n      \"logo\": \"samples/atelier-pli.png\"\n    },\n    {\n      \"name\": \"Encres Delorme\",\n      \"logo\": \"samples/encres-delorme.svg\"\n    },\n    {\n      \"name\": \"Reliure Ferrand\",\n      \"logo\": null\n    },\n    {\n      \"name\": \"Studio Grain\",\n      \"logo\": \"\"\n    },\n    {\n      \"name\": \"Papeterie du Rhone\",\n      \"logo\": \"../samples/atelier-pli.png\"\n    },\n    {\n      \"name\": \"Les Cahiers Bleus\",\n      \"logo\": \"con.png\"\n    },\n    {\n      \"name\": \"Moulin Vallis\",\n      \"logo\": \"C:/logo.png\"\n    },\n    {\n      \"name\": \"Encre et Plume\",\n      \"logo\": \"https://example.com/logo.png\"\n    },\n    {\n      \"name\": \"Papiers Anciens\",\n      \"logo\": \"samples\\\\atelier-pli.png\"\n    },\n    {\n      \"name\": \"Atelier Sans Logo\"\n    },\n    {\n      \"name\": \"Imprimerie 42\",\n      \"logo\": 42\n    },\n    {\n      \"name\": \"Le Relieur\",\n      \"logo\": \"samples/atelier-pli.png \"\n    }\n  ],\n  \"photos\": [\n    \"samples/poster.png\",\n    7,\n    \"samples/atelier-pli.png\",\n    \"samples/nul\"\n  ]\n}\n")))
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

// The images of the sample written here, by the path the data names, each an SVG holding its bytes, used while no
// --input data= is given; a path it does not hold then prints the fallback. With --input data= every path is read
// from the folder this file sits in.
#let image-files = if "data" in sys.inputs { (:) } else { (
  "samples/poster.png": bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 2 4\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAAECAIAAAArjXluAAAAEElEQVR42mNQW5QJRAzYKACDdAmJbuFxnwAAAABJRU5ErkJggg==\" x=\"0\" y=\"0\" width=\"2\" height=\"4\" preserveAspectRatio=\"none\"/></svg>"),
  "samples/atelier-pli.png": bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 4 2\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR42mM4IKMBRwzIHABuegghU2oI+QAAAABJRU5ErkJggg==\" x=\"0\" y=\"0\" width=\"4\" height=\"2\" preserveAspectRatio=\"none\"/></svg>"),
  "samples/encres-delorme.svg": bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"5\" viewBox=\"0 0 10 5\"><rect width=\"10\" height=\"5\" fill=\"#1a5fb4\"/></svg>"),
) }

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
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[#field("fair.name")]]

#align(center)[#data-image("fair.poster", fallback: none, width: 30%)]

#{
  let printed-rows = rows("exhibitors")
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for row in printed-rows {(
    [#block(breakable: false, width: 100%)[#flow-item-marker(left, dx: 60mm, dy: 0mm)[#box[#box(width: 20mm, height: 10mm, clip: true)[#data-image("logo", from: row, fallback: image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 3 3\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAEUlEQVR42mOYNXMaBDFgYQEA8UEQEuMpBl8AAAAASUVORK5CYII=\" x=\"0\" y=\"0\" width=\"3\" height=\"3\" preserveAspectRatio=\"none\"/></svg>"), format: "svg", width: 100%, height: 100%, fit: "contain"), width: 100%, height: 100%, fit: "contain")]]]

=== #field("name", from: row)]],
  )},
)]
}

#{
  let printed-rows = rows("photos")
  if printed-rows.len() > 0 [#grid(
  columns: (30mm,),
  row-gutter: 1.2em,
  ..for row in printed-rows {
    (
      [#block(breakable: false)[#align(center)[#data-image(none, from: row, fallback: image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 3 3\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAEUlEQVR42mOYNXMaBDFgYQEA8UEQEuMpBl8AAAAASUVORK5CYII=\" x=\"0\" y=\"0\" width=\"3\" height=\"3\" preserveAspectRatio=\"none\"/></svg>"), format: "svg", width: 50%), width: 50%)]]],
    )
  },
)]
}
