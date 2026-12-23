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
#let data = json(sys.inputs.at("data", default: bytes("{\n \"rows\": [\n  {\n   \"name\": \"Row0\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row0x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row0x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row0x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row0x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row0x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row1\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row1x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row1x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row1x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row1x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row1x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row2\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row2x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row2x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row2x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row2x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row2x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row3\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row3x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row3x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row3x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row3x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row3x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row4\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row4x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row4x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row4x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row4x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row4x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row5\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row5x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row5x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row5x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row5x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row5x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row6\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row6x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row6x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row6x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row6x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row6x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row7\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row7x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row7x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row7x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row7x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row7x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row8\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row8x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row8x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row8x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row8x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row8x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row9\",\n   \"count\": 4,\n   \"parts\": [\n    {\n     \"name\": \"Row9x0\",\n     \"count\": 6,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row9x1\",\n     \"count\": 6,\n     \"parts\": [\n      {\n       \"name\": \"Row9x1x0\",\n       \"count\": 8,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row9x1x1\",\n       \"count\": 8,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row9x2\",\n     \"count\": 6,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row10\",\n   \"count\": 5,\n   \"parts\": [\n    {\n     \"name\": \"Row10x0\",\n     \"count\": 7,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row10x1\",\n     \"count\": 7,\n     \"parts\": [\n      {\n       \"name\": \"Row10x1x0\",\n       \"count\": 9,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row10x1x1\",\n       \"count\": 9,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row10x2\",\n     \"count\": 7,\n     \"parts\": []\n    }\n   ]\n  },\n  {\n   \"name\": \"Row11\",\n   \"count\": 5,\n   \"parts\": [\n    {\n     \"name\": \"Row11x0\",\n     \"count\": 7,\n     \"parts\": []\n    },\n    {\n     \"name\": \"Row11x1\",\n     \"count\": 7,\n     \"parts\": [\n      {\n       \"name\": \"Row11x1x0\",\n       \"count\": 9,\n       \"parts\": []\n      },\n      {\n       \"name\": \"Row11x1x1\",\n       \"count\": 9,\n       \"parts\": []\n      }\n     ]\n    },\n    {\n     \"name\": \"Row11x2\",\n     \"count\": 7,\n     \"parts\": []\n    }\n   ]\n  }\n ]\n}\n")))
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
  columns: (0pt, auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [Name], [Count], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("rows"), key: "parts", keep: true, keep-last: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.1.1", ..entry.number)
    (
    ..tree-keep(entry),
    table.cell(breakable: false)[#pad(left: calc.min(entry.depth, 5) * 5mm)[#field("name", from: row)]],
    table.cell(breakable: false)[#field("count", from: row, format: "number")],
  )},
  ..if rows("rows").len() > 0 {()} else {(table.cell(stroke: none)[],)}, [Total], [60],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Longtable"], align(align.alignment.x, body))) })

After
