// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> tree-invoice.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> tree-invoice.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Tree invoice")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"invoice\": {\n    \"number\": \"2026-031\",\n    \"issued\": \"2026-03-03\",\n    \"due\": \"2026-04-02\"\n  },\n  \"customer\": {\n    \"name\": \"Moulin de Vallis\",\n    \"address\": \"14 rue du Moulin, 69007 Lyon\"\n  },\n  \"lines\": [\n    {\n      \"label\": \"L1\",\n      \"qty\": 2,\n      \"total\": 25,\n      \"sub_lines\": [\n        {\n          \"label\": \"L2\",\n          \"qty\": 3,\n          \"total\": 37.5,\n          \"sub_lines\": [\n            {\n              \"label\": \"L3\",\n              \"qty\": 4,\n              \"total\": 50,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L6\",\n                  \"qty\": 7,\n                  \"total\": 87.5,\n                  \"sub_lines\": [\n                    {\n                      \"label\": \"L11\",\n                      \"qty\": 3,\n                      \"total\": 150,\n                      \"sub_lines\": []\n                    },\n                    {\n                      \"label\": \"L12\",\n                      \"qty\": 4,\n                      \"total\": 162.5,\n                      \"sub_lines\": [\n                        {\n                          \"label\": \"L13\",\n                          \"qty\": 5,\n                          \"total\": 12.5,\n                          \"sub_lines\": []\n                        },\n                        {\n                          \"label\": \"L14\",\n                          \"qty\": 6,\n                          \"total\": 25,\n                          \"sub_lines\": []\n                        }\n                      ]\n                    }\n                  ]\n                }\n              ]\n            },\n            {\n              \"label\": \"L4\",\n              \"qty\": 5,\n              \"total\": 62.5,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L7\",\n                  \"qty\": 8,\n                  \"total\": 100,\n                  \"sub_lines\": []\n                },\n                {\n                  \"label\": \"L8\",\n                  \"qty\": 9,\n                  \"total\": 112.5,\n                  \"sub_lines\": []\n                }\n              ]\n            },\n            {\n              \"label\": \"L5\",\n              \"qty\": 6,\n              \"total\": 75,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L9\",\n                  \"qty\": 1,\n                  \"total\": 125,\n                  \"sub_lines\": []\n                },\n                {\n                  \"label\": \"L10\",\n                  \"qty\": 2,\n                  \"total\": 137.5,\n                  \"sub_lines\": []\n                }\n              ]\n            }\n          ]\n        }\n      ]\n    },\n    {\n      \"label\": \"L15\",\n      \"qty\": 7,\n      \"total\": 37.5,\n      \"sub_lines\": [\n        {\n          \"label\": \"L18\",\n          \"qty\": 1,\n          \"total\": 75,\n          \"sub_lines\": [\n            {\n              \"label\": \"L19\",\n              \"qty\": 2,\n              \"total\": 0,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L20\",\n                  \"qty\": 3,\n                  \"total\": 100,\n                  \"sub_lines\": [\n                    {\n                      \"label\": \"L21\",\n                      \"qty\": 4,\n                      \"total\": 112.5,\n                      \"sub_lines\": [\n                        {\n                          \"label\": \"L22\",\n                          \"qty\": 5,\n                          \"total\": 125,\n                          \"sub_lines\": []\n                        }\n                      ]\n                    }\n                  ]\n                }\n              ]\n            }\n          ]\n        }\n      ]\n    },\n    {\n      \"label\": \"L16\",\n      \"qty\": 8,\n      \"total\": 50,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L17\",\n      \"qty\": 9,\n      \"total\": 62.5,\n      \"billed\": false,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L23\",\n      \"qty\": 6,\n      \"total\": 137.5,\n      \"sub_lines\": [\n        {\n          \"label\": \"L26\",\n          \"qty\": 9,\n          \"total\": 12.5,\n          \"sub_lines\": [\n            {\n              \"label\": \"L29\",\n              \"qty\": 3,\n              \"total\": 50,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L30\",\n                  \"qty\": 4,\n                  \"total\": 62.5,\n                  \"sub_lines\": [\n                    {\n                      \"label\": \"L32\",\n                      \"qty\": 6,\n                      \"total\": 87.5,\n                      \"sub_lines\": [\n                        {\n                          \"label\": \"L34\",\n                          \"qty\": 8,\n                          \"total\": 112.5,\n                          \"billed\": false,\n                          \"sub_lines\": []\n                        },\n                        {\n                          \"label\": \"L35\",\n                          \"qty\": 9,\n                          \"total\": 125,\n                          \"sub_lines\": []\n                        }\n                      ]\n                    },\n                    {\n                      \"label\": \"L33\",\n                      \"qty\": 7,\n                      \"total\": 100,\n                      \"sub_lines\": [\n                        {\n                          \"label\": \"L36\",\n                          \"qty\": 1,\n                          \"total\": 137.5,\n                          \"sub_lines\": []\n                        }\n                      ]\n                    }\n                  ]\n                },\n                {\n                  \"label\": \"L31\",\n                  \"qty\": 5,\n                  \"total\": 75,\n                  \"sub_lines\": []\n                }\n              ]\n            }\n          ]\n        },\n        {\n          \"label\": \"L27\",\n          \"qty\": 1,\n          \"total\": 25,\n          \"sub_lines\": []\n        },\n        {\n          \"label\": \"L28\",\n          \"qty\": 2,\n          \"total\": 37.5,\n          \"sub_lines\": []\n        }\n      ]\n    },\n    {\n      \"label\": \"L24\",\n      \"qty\": 7,\n      \"total\": 150,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L25\",\n      \"qty\": 8,\n      \"total\": 162.5,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L37\",\n      \"qty\": 2,\n      \"total\": 150,\n      \"sub_lines\": [\n        {\n          \"label\": \"L40\",\n          \"qty\": 5,\n          \"total\": 25,\n          \"sub_lines\": []\n        }\n      ]\n    },\n    {\n      \"label\": \"L38\",\n      \"qty\": 3,\n      \"total\": 0,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L39\",\n      \"qty\": 4,\n      \"total\": 12.5,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L41\",\n      \"qty\": 6,\n      \"total\": 37.5,\n      \"sub_lines\": [\n        {\n          \"label\": \"L44\",\n          \"qty\": 9,\n          \"total\": 75,\n          \"sub_lines\": [\n            {\n              \"label\": \"L45\",\n              \"qty\": 1,\n              \"total\": 87.5,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L46\",\n                  \"qty\": 2,\n                  \"total\": 100,\n                  \"sub_lines\": [\n                    {\n                      \"label\": \"L47\",\n                      \"qty\": 3,\n                      \"total\": 112.5,\n                      \"sub_lines\": [\n                        {\n                          \"label\": \"L48\",\n                          \"qty\": 4,\n                          \"total\": 125,\n                          \"sub_lines\": []\n                        }\n                      ]\n                    }\n                  ]\n                }\n              ]\n            }\n          ]\n        }\n      ]\n    },\n    {\n      \"label\": \"L42\",\n      \"qty\": 7,\n      \"total\": 50,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L43\",\n      \"qty\": 8,\n      \"total\": 62.5,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L49\",\n      \"qty\": 5,\n      \"total\": 137.5,\n      \"sub_lines\": [\n        {\n          \"label\": \"L52\",\n          \"qty\": 8,\n          \"total\": 12.5,\n          \"sub_lines\": [\n            {\n              \"label\": \"L55\",\n              \"qty\": 2,\n              \"total\": 50,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L61\",\n                  \"qty\": 8,\n                  \"total\": 125,\n                  \"sub_lines\": []\n                },\n                {\n                  \"label\": \"L62\",\n                  \"qty\": 9,\n                  \"total\": 137.5,\n                  \"sub_lines\": []\n                }\n              ]\n            },\n            {\n              \"label\": \"L56\",\n              \"qty\": 3,\n              \"total\": 62.5,\n              \"sub_lines\": []\n            }\n          ]\n        },\n        {\n          \"label\": \"L53\",\n          \"qty\": 9,\n          \"total\": 25,\n          \"sub_lines\": [\n            {\n              \"label\": \"L57\",\n              \"qty\": 4,\n              \"total\": 0,\n              \"sub_lines\": [\n                {\n                  \"label\": \"L63\",\n                  \"qty\": 1,\n                  \"total\": 150,\n                  \"sub_lines\": []\n                },\n                {\n                  \"label\": \"L64\",\n                  \"qty\": 2,\n                  \"total\": 162.5,\n                  \"sub_lines\": []\n                }\n              ]\n            }\n          ]\n        },\n        {\n          \"label\": \"L54\",\n          \"qty\": 1,\n          \"total\": 37.5,\n          \"sub_lines\": [\n            {\n              \"label\": \"L58\",\n              \"qty\": 5,\n              \"total\": 87.5,\n              \"sub_lines\": []\n            },\n            {\n              \"label\": \"L59\",\n              \"qty\": 6,\n              \"total\": 100,\n              \"sub_lines\": []\n            },\n            {\n              \"label\": \"L60\",\n              \"qty\": 7,\n              \"total\": 112.5,\n              \"sub_lines\": []\n            }\n          ]\n        }\n      ]\n    },\n    {\n      \"label\": \"L50\",\n      \"qty\": 6,\n      \"total\": 150,\n      \"sub_lines\": []\n    },\n    {\n      \"label\": \"L51\",\n      \"qty\": 7,\n      \"total\": 162.5,\n      \"billed\": false,\n      \"sub_lines\": []\n    }\n  ]\n}\n")))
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

// The empty header of no height ending the open rows of a tree that a line is not under, or nothing.
#let tree-close(entry, columns) = if entry.close == none { () } else { (table.header(level: entry.close, table.cell(colspan: columns, inset: 0pt, stroke: none)[]),) }

// A cell of a line of a tree: as it is, unless the line is an open row; then in full where the row first prints,
// and in lighter ink (or as repeat) on the pages it is repeated on. The first print is told by order (no marker of
// its key before it), never by page: a table running into a second column repeats the row on the same page.
#let open-cell(entry, key, body, repeat: auto) = if not entry.open { body } else {
  context {
    let first = query(selector(label(key)).before(here())).len() == 0
    if first { body } else if repeat == auto { text(fill: text.fill.lighten(55%), body) } else { repeat }
  } + [#metadata(none)#label(key)]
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

// The ISO date pattern, built once (see decimal-pattern).
#let date-pattern = regex("^([0-9]{4})-([0-9]{2})-([0-9]{2})")

// A value as a calendar date, "2026-10-01" (a time part dropped), or none when it is not an ISO date that
// exists. Dates compare as text.
#let date-of(value) = {
  if type(value) != str { return none }
  let found = value.match(date-pattern)
  if found == none { return none }
  let (year, month, day) = found.captures.map(int)
  let leap = calc.rem(year, 4) == 0 and (calc.rem(year, 100) != 0 or calc.rem(year, 400) == 0)
  let days = (31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
  if month < 1 or month > 12 or day < 1 or day > days.at(month - 1) { none } else { found.text }
}

#let month-names = (
  en: ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"),
  fr: ("janvier", "f\u{E9}vrier", "mars", "avril", "mai", "juin", "juillet", "ao\u{FB}t", "septembre", "octobre", "novembre", "d\u{E9}cembre"),
)

// A calendar date ("2026-10-01", a time part ignored) written out: "1 October 2026", "1er octobre 2026". A date
// that does not exist ("2026-02-30") prints nothing.
#let format-date(value) = {
  let date = date-of(value)
  if date == none { return none }
  let (year, month, day) = date.split("-").map(int)
  let day-text = if locale == "fr" and day == 1 { "1er" } else { str(day) }
  day-text + " " + month-names.at(locale, default: month-names.en).at(month - 1) + " " + str(year)
}

// One bound value as text, or none, which prints nothing: a missing key, a wrong type or a value that does not
// read. Text, not content, so the printed value keeps the place of the call in the source.
#let field(path, from: data, format: auto, digits: auto, currency: "EUR") = {
  let value = value-at(path, from: from)
  if value == none { none }
  else if format == "number" { format-number(value, digits: digits) }
  else if format == "amount" { format-number(value, digits: if digits == auto { 2 } else { digits }) }
  else if format == "date" { format-date(value) }
  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}

// The value at a path when it is a JSON number, else none: "12" is text, not a number.
#let number-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) in (int, float) { value } else { none }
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
// number, level or outline when it reads them.
#let not-printed(item) = value-at("billed", from: item) == false or number-at("total", from: item) == 0
#let top-level(item, level) = level == 1
#set page(paper: "a5", margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Invoice #field("invoice.number")]]

#field("customer.name"), #field("customer.address")

Issued #field("invoice.issued", format: "date"), due #field("invoice.due", format: "date")

#table(
  columns: (0pt, auto, 1fr, auto),
  align: (left, left, left, right),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [No.], [Description], [Total], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => not not-printed(item), open-depth: 3, keep: true, keep-last: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.1.1", ..entry.number)
    let row-open = "tree-open-invoice-lines-" + entry.path.map(str).join(".")
    let row-top = if entry.close == none { (:) } else { (top: none) }
    let row-cells = (
    table.cell(breakable: false, stroke: row-top)[#open-cell(entry, row-open + "/0")[#when(top-level(row, row-level), bold: true)[#{ let outline-text = row-outline.replace(".", ".\u{200b}"); if row-level > 12 { box(width: 60mm, outline-text) } else { outline-text } }]]],
    table.cell(breakable: false, stroke: row-top)[#open-cell(entry, row-open + "/1")[#pad(left: calc.min(entry.depth, 5) * 5mm)[#when(top-level(row, row-level), bold: true)[#field("label", from: row)]]]],
    table.cell(breakable: false, stroke: row-top)[#open-cell(entry, row-open + "/2", repeat: none)[#when(top-level(row, row-level), bold: true)[#field("total", from: row, format: "amount")]]],
    )
    (
    ..tree-close(entry, 4),
    ..if entry.open {(table.header(level: entry.depth + 2, table.cell(stroke: none)[], ..row-cells),)} else {tree-keep(entry) + row-cells},
  )},
  ..if rows("lines").any(item => ((item, depth) => not not-printed(item))(item, 0)) {()} else {(table.cell(stroke: none)[],)}, [], [Total due], [],
)
