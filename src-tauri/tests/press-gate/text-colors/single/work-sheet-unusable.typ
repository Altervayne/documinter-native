// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> work-sheet.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> work-sheet.typ

// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"sheet\": {\n    \"accent\": \"#000\\\") + panic(\\\"read\",\n    \"ink\": \"#panic(\\\"read\\\")\"\n  },\n  \"jobs\": [\n    {\n      \"name\": \"Binding\",\n      \"line\": \"LineA\",\n      \"state\": \"open\",\n      \"color\": \"red\",\n      \"steps\": [\n        {\n          \"line\": \"StepA\",\n          \"color\": \"\\\\u{23}000000\"\n        },\n        {\n          \"line\": \"StepB\",\n          \"color\": \"\\\\u{23}000000\"\n        }\n      ]\n    },\n    {\n      \"name\": \"Gilding\",\n      \"line\": \"LineB\",\n      \"state\": \"late\",\n      \"color\": 42,\n      \"steps\": [\n        {\n          \"line\": \"StepC\",\n          \"state\": \"late\",\n          \"color\": \"\\\\u{23}000000\"\n        }\n      ]\n    },\n    {\n      \"name\": \"Casing\",\n      \"line\": \"LineC\",\n      \"state\": \"open\",\n      \"color\": null,\n      \"steps\": [\n        {\n          \"line\": \"StepD\",\n          \"color\": \"\\\\u{23}000000\"\n        }\n      ]\n    },\n    {\n      \"name\": \"Boxing\",\n      \"line\": \"LineD\",\n      \"state\": \"late\",\n      \"steps\": [],\n      \"color\": [\n        \"#1f5f4f\"\n      ]\n    }\n  ]\n}\n")))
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

// The lines of a tree in reading order, each line followed by its sub-lines (held under key). Each entry: line
// (the item), depth (0 at the top), path (the item's index in its own array at every level, before the filter),
// number (its printed number at every level, after the filter) and children (how many of its sub-lines print).
// shown keeps a line, and its sub-lines with it, before the numbering. Iterative: the depth is limited only by the
// data. With open-depth, open tells a line with sub-lines above that depth (an open row, printed again above its
// sub-lines on the pages they continue on) and close the level of the empty header ending the open rows a line is
// not under, or none. With keep, chain is how many table rows (height per line) the kept run a line starts spans,
// 0 inside a run: each next line one level below the one before, never across a header row, at most run-cap lines;
// keep-last stretches the last run over the row after the tree.
#let tree-rows(items, key: "sub_lines", shown: (item, depth) => true, open-depth: 0, keep: false, run-cap: 6, height: 1, keep-last: false) = {
  let printed(list, depth) = list.enumerate().filter(pair => shown(pair.at(1), depth)).enumerate(start: 1)
  let result = ()
  let pending = printed(items, 0).rev().map(((number, (index, line))) => (line: line, depth: 0, path: (index,), number: (number,)))
  while pending.len() > 0 {
    // A batch of lines per turn: Typst stops a while loop after 10000 turns, and a tree may print more lines.
    for _ in range(1000) {
      if pending.len() == 0 { break }
      let entry = pending.pop()
      let children = printed(rows(key, from: entry.line), entry.depth + 1)
      entry.insert("children", children.len())
      result.push(entry)
      pending += children.rev().map(((number, (index, line))) => (line: line, depth: entry.depth + 1, path: entry.path + (index,), number: entry.number + (number,)))
    }
  }
  if open-depth > 0 {
    // A header repeats until one of its level or above comes, not until its subtree ends.
    let levels = ()
    for index in range(result.len()) {
      let entry = result.at(index)
      let level = entry.depth + 2
      let ended = levels.any(open => open >= level)
      levels = levels.filter(open => open < level)
      let open = entry.children > 0 and entry.depth < open-depth
      if open { levels.push(level) }
      result.at(index).insert("open", open)
      result.at(index).insert("close", if ended and not open { level } else { none })
    }
  }
  if keep {
    let start = none
    for index in range(result.len()) {
      let entry = result.at(index)
      let open = entry.at("open", default: false)
      if start != none and index - start < run-cap and not open and entry.at("close", default: none) == none and entry.depth == result.at(index - 1).depth + 1 {
        result.at(start).insert("chain", result.at(start).chain + height)
        result.at(index).insert("chain", 0)
      } else {
        result.at(index).insert("chain", height)
        start = if open { none } else { index }
      }
    }
    if keep-last and start != none { result.at(start).insert("chain", result.at(start).chain + 1) }
  }
  result
}

// The keep column's cell for a line of a tree: an empty cell spanning the kept run the line starts, unbreakable so
// the run moves to the next page whole, and unstroked so the column of no width draws no line; nothing inside a run.
#let tree-keep(entry) = if entry.chain == 0 { () } else if entry.chain == 1 { (table.cell(stroke: none)[],) } else { (table.cell(rowspan: entry.chain, breakable: false, stroke: none)[],) }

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

// The value at a path when it is text, else none.
#let text-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) == str { value } else { none }
}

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
#let rule-1 = present("sheet.ink")
#let rule-2(item) = text-at("state", from: item) == "late"
#let accent = color-at("sheet.accent", fallback: rgb("#33691e"))
#let table-rule = color.mix((rgb("#22303c"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#22303c")
#set text(font: "Inter", fill: rgb("#22303c"), size: 10pt, lang: "en")
#set document(title: "Work sheet")
#show heading.where(level: 1): set text(fill: accent)
#show quote.where(block: true): set text(fill: rgb("#44506b"))
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700, fill: accent)[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Worksheet]]]

= Accented

#text(fill: rgb("#445566"))[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Owned #text(fill: rgb("#aa1100"))[Picked]]]

#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Followed]

#quote(block: true)[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Quoted]]

#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[#when(rule-1, fill: rgb("#e65100"))[Ruled]]

#{
  let printed-rows = rows("jobs")
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for row in printed-rows {(
    [#block(breakable: false, width: 100%)[#text(..{ let paint = color-at("color", from: row); if paint != none { (fill: paint) } })[#field("name", from: row)]]],
  )},
)]
}

#table(
  columns: (0pt, 1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [Heading], [State], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("jobs"), key: "steps", keep: true, keep-last: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.1.1", ..entry.number)
    (
    ..tree-keep(entry),
    table.cell(breakable: false)[#pad(left: calc.min(entry.depth, 5) * 5mm)[#text(fill: rgb("#5d4037"))[#text(..{ let paint = color-at("color", from: row); if paint != none { (fill: paint) } })[#when(rule-2(row), fill: rgb("#00695c"))[#field("line", from: row)]]]]],
    table.cell(breakable: false)[#text(fill: rgb("#5d4037"))[#text(..{ let paint = color-at("color", from: row); if paint != none { (fill: paint) } })[#when(rule-2(row), fill: rgb("#00695c"))[#when(rule-2(row), fill: rgb("#4a148c"))[State #field("line", from: row)]]]]],
  )},
  ..if rows("jobs").len() > 0 {()} else {(table.cell(stroke: none)[],)}, [Closing], [row],
)

#table(
  columns: (1fr,),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Topped], table.hline(stroke: 1pt + table-ink)),
  ..for row in rows("jobs") {(
    table.cell(breakable: false)[#text(fill: accent)[Plainly]],
  )},
  [Ended],
)
