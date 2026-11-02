// The value probe: what color-at and image-path-at read from each hostile value (parityProbe.ts).
#let data = json("data.json")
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
#set page(width: 210mm, height: auto, margin: 10mm)
#set text(size: 8pt)
#for (index, case) in data.cases.enumerate() {
  let color = color-at("value", from: case)
  let path = image-path-at("value", from: case)
  [#("V" + str(index)) #(if color == none { "none" } else { color.to-hex() }) #(if path == none { "no" } else if path.starts-with("data:") { "uri" } else { "yes" })]
  parbreak()
}
