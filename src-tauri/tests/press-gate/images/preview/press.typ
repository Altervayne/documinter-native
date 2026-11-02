// Data: the JSON file named by `--input data=<path>` (relative to this file), else data.json beside it.
#let data = json(sys.inputs.at("data", default: "data.json"))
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

// The sample images this compile holds, by the path the data names: a raster by its file in the compiler's store,
// an SVG by its text. A path it does not hold prints the fallback.
#let image-files = (
  "samples/atelier-pli.png": "/assets/5b298b4099d3826d732a63fb00a39918.png",
  "samples/encres-delorme.svg": bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"5\" viewBox=\"0 0 10 5\"><rect width=\"10\" height=\"5\" fill=\"#1a5fb4\"/></svg>"),
  "samples/poster.png": "/assets/acd1a99fc2018e28760df5d17072c5a5.png",
)

// An image the data carries as a data URI ("data:image/png;base64,..."), drawn through an SVG pointing at it. A
// payload that is not valid base64, or not of the type it names, draws a blank: check the data before compiling.
#let data-uri-image(uri, ..settings) = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\"><image href=\"" + uri + "\"/></svg>"), format: "svg", ..settings)

// An image the data names or carries as a data URI, sized like any image, or the fallback (none prints nothing) for
// an empty or unusable value and for a path naming no sample image of this document.
#let data-image(path, fallback: none, from: data, ..settings) = {
  let file = image-path-at(path, from: from)
  if file == none { return fallback }
  if file.starts-with("data:") { return data-uri-image(file, ..settings) }
  let held = image-files.at(file, default: none)
  if held == none { return fallback }
  if type(held) == bytes { image(held, format: "svg", ..settings) } else { image(held, ..settings) }
}
