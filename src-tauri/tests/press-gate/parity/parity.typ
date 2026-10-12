// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> parity.typ
// Data: data.json beside this file, or another with typst compile --input data=<file.json> parity.typ
// The data is described in data.schema.json and README.md; samples/ holds example files.

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#set text(font: "Inter", fill: rgb("#374151"), size: 9pt, lang: "en")
#set document(title: "Parity")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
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

// The value at a path when it is text, else none.
#let text-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) == str { value } else { none }
}

// The value at a path when it is a JSON number, else none: "12" is text, not a number.
#let number-at(path, from: data) = {
  let value = value-at(path, from: from)
  if type(value) in (int, float) { value } else { none }
}

// The value at a path as a calendar date, or none.
#let date-at(path, from: data) = date-of(value-at(path, from: from))

// Whether two values are equal, the first present: two missing values are not equal.
#let same(a, b) = a != none and a == b

// Order tests: false when either side is missing, or the two are not both numbers or both dates.
#let comparable(a, b) = (type(a) in (int, float) and type(b) in (int, float)) or (type(a) == str and type(b) == str)
#let above(a, b) = comparable(a, b) and a > b
#let below(a, b) = comparable(a, b) and a < b
#let at-least(a, b) = comparable(a, b) and a >= b
#let at-most(a, b) = comparable(a, b) and a <= b

// Whether a value is an array holding the part, each item read first; false for anything else.
#let includes(items, part, read: item => item) = type(items) == array and part != none and items.map(read).contains(part)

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
#let rule-1 = present("s0")
#let rule-2 = not present("s0")
#let rule-3 = text-at("s0") == "paid"
#let rule-4 = text-at("s0") != "paid"
#let rule-5 = text-at("s0") in ("paid", "overdue",)
#let rule-6 = text-at("s0") not in ("paid", "overdue",)
#let rule-7 = text-at("s0") == ""
#let rule-8 = text-at("s0") in ("paid",)
#let rule-9 = present("n0")
#let rule-10 = number-at("n0") == 5
#let rule-11 = number-at("n0") != 5
#let rule-12 = above(number-at("n0"), 5)
#let rule-13 = at-least(number-at("n0"), 5)
#let rule-14 = below(number-at("n0"), 5)
#let rule-15 = at-most(number-at("n0"), 5)
#let rule-16 = number-at("n0") == 0
#let rule-17 = above(number-at("n0"), -1)
#let rule-18 = below(number-at("n0"), 0.000001)
#let rule-19 = at-least(number-at("n0"), 1000)
#let rule-20 = below(number-at("n0"), 5.5)
#let rule-21 = present("d0")
#let rule-22 = date-at("d0") == "2026-10-14"
#let rule-23 = date-at("d0") != "2026-10-14"
#let rule-24 = below(date-at("d0"), "2026-10-15")
#let rule-25 = above(date-at("d0"), "2026-10-13")
#let rule-26 = at-most(date-at("d0"), "2026-10-14")
#let rule-27 = at-least(date-at("d0"), "2026-10-14")
#let rule-28 = below(date-at("d0"), "2024-03-01")
#let rule-29 = present("b0")
#let rule-30 = not present("b0")
#let rule-31 = value-at("b0") == true
#let rule-32 = value-at("b0") == false
#let rule-33 = present("as0")
#let rule-34 = includes(value-at("as0"), "paid")
#let rule-35 = not includes(value-at("as0"), "paid")
#let rule-36 = includes(value-at("an0"), 2)
#let rule-37 = not includes(value-at("an0"), 2)
#let rule-38 = includes(value-at("an0"), 1)
#let rule-39 = includes(value-at("ad0"), "2026-10-14", read: date-of)
#let rule-40 = not includes(value-at("ad0"), "2026-10-14", read: date-of)
#let rule-41 = same(text-at("s0"), text-at("s17"))
#let rule-42 = not same(text-at("s0"), text-at("s0"))
#let rule-43 = above(number-at("n0"), number-at("n7"))
#let rule-44 = same(number-at("n0"), number-at("n0"))
#let rule-45 = at-most(date-at("d0"), date-at("d21"))
#let rule-46 = includes(value-at("as0"), text-at("s17"))
#let rule-47 = above(number-at("n0"), 5) or (present("s0") and value-at("b0") == true)
#let rule-48 = present("n0") and (below(number-at("n0"), 0) or above(number-at("n0"), 100))
#let rule-49 = present("s1")
#let rule-50 = not present("s1")
#let rule-51 = text-at("s1") == "paid"
#let rule-52 = text-at("s1") != "paid"
#let rule-53 = text-at("s1") in ("paid", "overdue",)
#let rule-54 = text-at("s1") not in ("paid", "overdue",)
#let rule-55 = text-at("s1") == ""
#let rule-56 = text-at("s1") in ("paid",)
#let rule-57 = present("n1")
#let rule-58 = number-at("n1") == 5
#let rule-59 = number-at("n1") != 5
#let rule-60 = above(number-at("n1"), 5)
#let rule-61 = at-least(number-at("n1"), 5)
#let rule-62 = below(number-at("n1"), 5)
#let rule-63 = at-most(number-at("n1"), 5)
#let rule-64 = number-at("n1") == 0
#let rule-65 = above(number-at("n1"), -1)
#let rule-66 = below(number-at("n1"), 0.000001)
#let rule-67 = at-least(number-at("n1"), 1000)
#let rule-68 = below(number-at("n1"), 5.5)
#let rule-69 = present("d1")
#let rule-70 = date-at("d1") == "2026-10-14"
#let rule-71 = date-at("d1") != "2026-10-14"
#let rule-72 = below(date-at("d1"), "2026-10-15")
#let rule-73 = above(date-at("d1"), "2026-10-13")
#let rule-74 = at-most(date-at("d1"), "2026-10-14")
#let rule-75 = at-least(date-at("d1"), "2026-10-14")
#let rule-76 = below(date-at("d1"), "2024-03-01")
#let rule-77 = present("b1")
#let rule-78 = not present("b1")
#let rule-79 = value-at("b1") == true
#let rule-80 = value-at("b1") == false
#let rule-81 = present("as1")
#let rule-82 = includes(value-at("as1"), "paid")
#let rule-83 = not includes(value-at("as1"), "paid")
#let rule-84 = includes(value-at("an1"), 2)
#let rule-85 = not includes(value-at("an1"), 2)
#let rule-86 = includes(value-at("an1"), 1)
#let rule-87 = includes(value-at("ad1"), "2026-10-14", read: date-of)
#let rule-88 = not includes(value-at("ad1"), "2026-10-14", read: date-of)
#let rule-89 = same(text-at("s1"), text-at("s17"))
#let rule-90 = not same(text-at("s1"), text-at("s0"))
#let rule-91 = above(number-at("n1"), number-at("n7"))
#let rule-92 = same(number-at("n1"), number-at("n1"))
#let rule-93 = at-most(date-at("d1"), date-at("d21"))
#let rule-94 = includes(value-at("as1"), text-at("s17"))
#let rule-95 = above(number-at("n1"), 5) or (present("s1") and value-at("b1") == true)
#let rule-96 = present("n1") and (below(number-at("n1"), 0) or above(number-at("n1"), 100))
#let rule-97 = present("s2")
#let rule-98 = not present("s2")
#let rule-99 = text-at("s2") == "paid"
#let rule-100 = text-at("s2") != "paid"
#let rule-101 = text-at("s2") in ("paid", "overdue",)
#let rule-102 = text-at("s2") not in ("paid", "overdue",)
#let rule-103 = text-at("s2") == ""
#let rule-104 = text-at("s2") in ("paid",)
#let rule-105 = present("n2")
#let rule-106 = number-at("n2") == 5
#let rule-107 = number-at("n2") != 5
#let rule-108 = above(number-at("n2"), 5)
#let rule-109 = at-least(number-at("n2"), 5)
#let rule-110 = below(number-at("n2"), 5)
#let rule-111 = at-most(number-at("n2"), 5)
#let rule-112 = number-at("n2") == 0
#let rule-113 = above(number-at("n2"), -1)
#let rule-114 = below(number-at("n2"), 0.000001)
#let rule-115 = at-least(number-at("n2"), 1000)
#let rule-116 = below(number-at("n2"), 5.5)
#let rule-117 = present("d2")
#let rule-118 = date-at("d2") == "2026-10-14"
#let rule-119 = date-at("d2") != "2026-10-14"
#let rule-120 = below(date-at("d2"), "2026-10-15")
#let rule-121 = above(date-at("d2"), "2026-10-13")
#let rule-122 = at-most(date-at("d2"), "2026-10-14")
#let rule-123 = at-least(date-at("d2"), "2026-10-14")
#let rule-124 = below(date-at("d2"), "2024-03-01")
#let rule-125 = present("b2")
#let rule-126 = not present("b2")
#let rule-127 = value-at("b2") == true
#let rule-128 = value-at("b2") == false
#let rule-129 = present("as2")
#let rule-130 = includes(value-at("as2"), "paid")
#let rule-131 = not includes(value-at("as2"), "paid")
#let rule-132 = includes(value-at("an2"), 2)
#let rule-133 = not includes(value-at("an2"), 2)
#let rule-134 = includes(value-at("an2"), 1)
#let rule-135 = includes(value-at("ad2"), "2026-10-14", read: date-of)
#let rule-136 = not includes(value-at("ad2"), "2026-10-14", read: date-of)
#let rule-137 = same(text-at("s2"), text-at("s17"))
#let rule-138 = not same(text-at("s2"), text-at("s0"))
#let rule-139 = above(number-at("n2"), number-at("n7"))
#let rule-140 = same(number-at("n2"), number-at("n2"))
#let rule-141 = at-most(date-at("d2"), date-at("d21"))
#let rule-142 = includes(value-at("as2"), text-at("s17"))
#let rule-143 = above(number-at("n2"), 5) or (present("s2") and value-at("b2") == true)
#let rule-144 = present("n2") and (below(number-at("n2"), 0) or above(number-at("n2"), 100))
#let rule-145 = present("s3")
#let rule-146 = not present("s3")
#let rule-147 = text-at("s3") == "paid"
#let rule-148 = text-at("s3") != "paid"
#let rule-149 = text-at("s3") in ("paid", "overdue",)
#let rule-150 = text-at("s3") not in ("paid", "overdue",)
#let rule-151 = text-at("s3") == ""
#let rule-152 = text-at("s3") in ("paid",)
#let rule-153 = present("n3")
#let rule-154 = number-at("n3") == 5
#let rule-155 = number-at("n3") != 5
#let rule-156 = above(number-at("n3"), 5)
#let rule-157 = at-least(number-at("n3"), 5)
#let rule-158 = below(number-at("n3"), 5)
#let rule-159 = at-most(number-at("n3"), 5)
#let rule-160 = number-at("n3") == 0
#let rule-161 = above(number-at("n3"), -1)
#let rule-162 = below(number-at("n3"), 0.000001)
#let rule-163 = at-least(number-at("n3"), 1000)
#let rule-164 = below(number-at("n3"), 5.5)
#let rule-165 = present("d3")
#let rule-166 = date-at("d3") == "2026-10-14"
#let rule-167 = date-at("d3") != "2026-10-14"
#let rule-168 = below(date-at("d3"), "2026-10-15")
#let rule-169 = above(date-at("d3"), "2026-10-13")
#let rule-170 = at-most(date-at("d3"), "2026-10-14")
#let rule-171 = at-least(date-at("d3"), "2026-10-14")
#let rule-172 = below(date-at("d3"), "2024-03-01")
#let rule-173 = present("b3")
#let rule-174 = not present("b3")
#let rule-175 = value-at("b3") == true
#let rule-176 = value-at("b3") == false
#let rule-177 = present("as3")
#let rule-178 = includes(value-at("as3"), "paid")
#let rule-179 = not includes(value-at("as3"), "paid")
#let rule-180 = includes(value-at("an3"), 2)
#let rule-181 = not includes(value-at("an3"), 2)
#let rule-182 = includes(value-at("an3"), 1)
#let rule-183 = includes(value-at("ad3"), "2026-10-14", read: date-of)
#let rule-184 = not includes(value-at("ad3"), "2026-10-14", read: date-of)
#let rule-185 = same(text-at("s3"), text-at("s17"))
#let rule-186 = not same(text-at("s3"), text-at("s0"))
#let rule-187 = above(number-at("n3"), number-at("n7"))
#let rule-188 = same(number-at("n3"), number-at("n3"))
#let rule-189 = at-most(date-at("d3"), date-at("d21"))
#let rule-190 = includes(value-at("as3"), text-at("s17"))
#let rule-191 = above(number-at("n3"), 5) or (present("s3") and value-at("b3") == true)
#let rule-192 = present("n3") and (below(number-at("n3"), 0) or above(number-at("n3"), 100))
#let rule-193 = present("s4")
#let rule-194 = not present("s4")
#let rule-195 = text-at("s4") == "paid"
#let rule-196 = text-at("s4") != "paid"
#let rule-197 = text-at("s4") in ("paid", "overdue",)
#let rule-198 = text-at("s4") not in ("paid", "overdue",)
#let rule-199 = text-at("s4") == ""
#let rule-200 = text-at("s4") in ("paid",)
#let rule-201 = present("n4")
#let rule-202 = number-at("n4") == 5
#let rule-203 = number-at("n4") != 5
#let rule-204 = above(number-at("n4"), 5)
#let rule-205 = at-least(number-at("n4"), 5)
#let rule-206 = below(number-at("n4"), 5)
#let rule-207 = at-most(number-at("n4"), 5)
#let rule-208 = number-at("n4") == 0
#let rule-209 = above(number-at("n4"), -1)
#let rule-210 = below(number-at("n4"), 0.000001)
#let rule-211 = at-least(number-at("n4"), 1000)
#let rule-212 = below(number-at("n4"), 5.5)
#let rule-213 = present("d4")
#let rule-214 = date-at("d4") == "2026-10-14"
#let rule-215 = date-at("d4") != "2026-10-14"
#let rule-216 = below(date-at("d4"), "2026-10-15")
#let rule-217 = above(date-at("d4"), "2026-10-13")
#let rule-218 = at-most(date-at("d4"), "2026-10-14")
#let rule-219 = at-least(date-at("d4"), "2026-10-14")
#let rule-220 = below(date-at("d4"), "2024-03-01")
#let rule-221 = present("b4")
#let rule-222 = not present("b4")
#let rule-223 = value-at("b4") == true
#let rule-224 = value-at("b4") == false
#let rule-225 = present("as4")
#let rule-226 = includes(value-at("as4"), "paid")
#let rule-227 = not includes(value-at("as4"), "paid")
#let rule-228 = includes(value-at("an4"), 2)
#let rule-229 = not includes(value-at("an4"), 2)
#let rule-230 = includes(value-at("an4"), 1)
#let rule-231 = includes(value-at("ad4"), "2026-10-14", read: date-of)
#let rule-232 = not includes(value-at("ad4"), "2026-10-14", read: date-of)
#let rule-233 = same(text-at("s4"), text-at("s17"))
#let rule-234 = not same(text-at("s4"), text-at("s0"))
#let rule-235 = above(number-at("n4"), number-at("n7"))
#let rule-236 = same(number-at("n4"), number-at("n4"))
#let rule-237 = at-most(date-at("d4"), date-at("d21"))
#let rule-238 = includes(value-at("as4"), text-at("s17"))
#let rule-239 = above(number-at("n4"), 5) or (present("s4") and value-at("b4") == true)
#let rule-240 = present("n4") and (below(number-at("n4"), 0) or above(number-at("n4"), 100))
#let rule-241 = present("s5")
#let rule-242 = not present("s5")
#let rule-243 = text-at("s5") == "paid"
#let rule-244 = text-at("s5") != "paid"
#let rule-245 = text-at("s5") in ("paid", "overdue",)
#let rule-246 = text-at("s5") not in ("paid", "overdue",)
#let rule-247 = text-at("s5") == ""
#let rule-248 = text-at("s5") in ("paid",)
#let rule-249 = present("n5")
#let rule-250 = number-at("n5") == 5
#let rule-251 = number-at("n5") != 5
#let rule-252 = above(number-at("n5"), 5)
#let rule-253 = at-least(number-at("n5"), 5)
#let rule-254 = below(number-at("n5"), 5)
#let rule-255 = at-most(number-at("n5"), 5)
#let rule-256 = number-at("n5") == 0
#let rule-257 = above(number-at("n5"), -1)
#let rule-258 = below(number-at("n5"), 0.000001)
#let rule-259 = at-least(number-at("n5"), 1000)
#let rule-260 = below(number-at("n5"), 5.5)
#let rule-261 = present("d5")
#let rule-262 = date-at("d5") == "2026-10-14"
#let rule-263 = date-at("d5") != "2026-10-14"
#let rule-264 = below(date-at("d5"), "2026-10-15")
#let rule-265 = above(date-at("d5"), "2026-10-13")
#let rule-266 = at-most(date-at("d5"), "2026-10-14")
#let rule-267 = at-least(date-at("d5"), "2026-10-14")
#let rule-268 = below(date-at("d5"), "2024-03-01")
#let rule-269 = present("b5")
#let rule-270 = not present("b5")
#let rule-271 = value-at("b5") == true
#let rule-272 = value-at("b5") == false
#let rule-273 = present("as5")
#let rule-274 = includes(value-at("as5"), "paid")
#let rule-275 = not includes(value-at("as5"), "paid")
#let rule-276 = includes(value-at("an5"), 2)
#let rule-277 = not includes(value-at("an5"), 2)
#let rule-278 = includes(value-at("an5"), 1)
#let rule-279 = includes(value-at("ad5"), "2026-10-14", read: date-of)
#let rule-280 = not includes(value-at("ad5"), "2026-10-14", read: date-of)
#let rule-281 = same(text-at("s5"), text-at("s17"))
#let rule-282 = not same(text-at("s5"), text-at("s0"))
#let rule-283 = above(number-at("n5"), number-at("n7"))
#let rule-284 = same(number-at("n5"), number-at("n5"))
#let rule-285 = at-most(date-at("d5"), date-at("d21"))
#let rule-286 = includes(value-at("as5"), text-at("s17"))
#let rule-287 = above(number-at("n5"), 5) or (present("s5") and value-at("b5") == true)
#let rule-288 = present("n5") and (below(number-at("n5"), 0) or above(number-at("n5"), 100))
#let rule-289 = present("s6")
#let rule-290 = not present("s6")
#let rule-291 = text-at("s6") == "paid"
#let rule-292 = text-at("s6") != "paid"
#let rule-293 = text-at("s6") in ("paid", "overdue",)
#let rule-294 = text-at("s6") not in ("paid", "overdue",)
#let rule-295 = text-at("s6") == ""
#let rule-296 = text-at("s6") in ("paid",)
#let rule-297 = present("n6")
#let rule-298 = number-at("n6") == 5
#let rule-299 = number-at("n6") != 5
#let rule-300 = above(number-at("n6"), 5)
#let rule-301 = at-least(number-at("n6"), 5)
#let rule-302 = below(number-at("n6"), 5)
#let rule-303 = at-most(number-at("n6"), 5)
#let rule-304 = number-at("n6") == 0
#let rule-305 = above(number-at("n6"), -1)
#let rule-306 = below(number-at("n6"), 0.000001)
#let rule-307 = at-least(number-at("n6"), 1000)
#let rule-308 = below(number-at("n6"), 5.5)
#let rule-309 = present("d6")
#let rule-310 = date-at("d6") == "2026-10-14"
#let rule-311 = date-at("d6") != "2026-10-14"
#let rule-312 = below(date-at("d6"), "2026-10-15")
#let rule-313 = above(date-at("d6"), "2026-10-13")
#let rule-314 = at-most(date-at("d6"), "2026-10-14")
#let rule-315 = at-least(date-at("d6"), "2026-10-14")
#let rule-316 = below(date-at("d6"), "2024-03-01")
#let rule-317 = present("b6")
#let rule-318 = not present("b6")
#let rule-319 = value-at("b6") == true
#let rule-320 = value-at("b6") == false
#let rule-321 = present("as6")
#let rule-322 = includes(value-at("as6"), "paid")
#let rule-323 = not includes(value-at("as6"), "paid")
#let rule-324 = includes(value-at("an6"), 2)
#let rule-325 = not includes(value-at("an6"), 2)
#let rule-326 = includes(value-at("an6"), 1)
#let rule-327 = includes(value-at("ad6"), "2026-10-14", read: date-of)
#let rule-328 = not includes(value-at("ad6"), "2026-10-14", read: date-of)
#let rule-329 = same(text-at("s6"), text-at("s17"))
#let rule-330 = not same(text-at("s6"), text-at("s0"))
#let rule-331 = above(number-at("n6"), number-at("n7"))
#let rule-332 = same(number-at("n6"), number-at("n6"))
#let rule-333 = at-most(date-at("d6"), date-at("d21"))
#let rule-334 = includes(value-at("as6"), text-at("s17"))
#let rule-335 = above(number-at("n6"), 5) or (present("s6") and value-at("b6") == true)
#let rule-336 = present("n6") and (below(number-at("n6"), 0) or above(number-at("n6"), 100))
#let rule-337 = present("s7")
#let rule-338 = not present("s7")
#let rule-339 = text-at("s7") == "paid"
#let rule-340 = text-at("s7") != "paid"
#let rule-341 = text-at("s7") in ("paid", "overdue",)
#let rule-342 = text-at("s7") not in ("paid", "overdue",)
#let rule-343 = text-at("s7") == ""
#let rule-344 = text-at("s7") in ("paid",)
#let rule-345 = present("n7")
#let rule-346 = number-at("n7") == 5
#let rule-347 = number-at("n7") != 5
#let rule-348 = above(number-at("n7"), 5)
#let rule-349 = at-least(number-at("n7"), 5)
#let rule-350 = below(number-at("n7"), 5)
#let rule-351 = at-most(number-at("n7"), 5)
#let rule-352 = number-at("n7") == 0
#let rule-353 = above(number-at("n7"), -1)
#let rule-354 = below(number-at("n7"), 0.000001)
#let rule-355 = at-least(number-at("n7"), 1000)
#let rule-356 = below(number-at("n7"), 5.5)
#let rule-357 = present("d7")
#let rule-358 = date-at("d7") == "2026-10-14"
#let rule-359 = date-at("d7") != "2026-10-14"
#let rule-360 = below(date-at("d7"), "2026-10-15")
#let rule-361 = above(date-at("d7"), "2026-10-13")
#let rule-362 = at-most(date-at("d7"), "2026-10-14")
#let rule-363 = at-least(date-at("d7"), "2026-10-14")
#let rule-364 = below(date-at("d7"), "2024-03-01")
#let rule-365 = present("b7")
#let rule-366 = not present("b7")
#let rule-367 = value-at("b7") == true
#let rule-368 = value-at("b7") == false
#let rule-369 = present("as7")
#let rule-370 = includes(value-at("as7"), "paid")
#let rule-371 = not includes(value-at("as7"), "paid")
#let rule-372 = includes(value-at("an7"), 2)
#let rule-373 = not includes(value-at("an7"), 2)
#let rule-374 = includes(value-at("an7"), 1)
#let rule-375 = includes(value-at("ad7"), "2026-10-14", read: date-of)
#let rule-376 = not includes(value-at("ad7"), "2026-10-14", read: date-of)
#let rule-377 = same(text-at("s7"), text-at("s17"))
#let rule-378 = not same(text-at("s7"), text-at("s0"))
#let rule-379 = above(number-at("n7"), number-at("n7"))
#let rule-380 = same(number-at("n7"), number-at("n7"))
#let rule-381 = at-most(date-at("d7"), date-at("d21"))
#let rule-382 = includes(value-at("as7"), text-at("s17"))
#let rule-383 = above(number-at("n7"), 5) or (present("s7") and value-at("b7") == true)
#let rule-384 = present("n7") and (below(number-at("n7"), 0) or above(number-at("n7"), 100))
#let rule-385 = present("s8")
#let rule-386 = not present("s8")
#let rule-387 = text-at("s8") == "paid"
#let rule-388 = text-at("s8") != "paid"
#let rule-389 = text-at("s8") in ("paid", "overdue",)
#let rule-390 = text-at("s8") not in ("paid", "overdue",)
#let rule-391 = text-at("s8") == ""
#let rule-392 = text-at("s8") in ("paid",)
#let rule-393 = present("n8")
#let rule-394 = number-at("n8") == 5
#let rule-395 = number-at("n8") != 5
#let rule-396 = above(number-at("n8"), 5)
#let rule-397 = at-least(number-at("n8"), 5)
#let rule-398 = below(number-at("n8"), 5)
#let rule-399 = at-most(number-at("n8"), 5)
#let rule-400 = number-at("n8") == 0
#let rule-401 = above(number-at("n8"), -1)
#let rule-402 = below(number-at("n8"), 0.000001)
#let rule-403 = at-least(number-at("n8"), 1000)
#let rule-404 = below(number-at("n8"), 5.5)
#let rule-405 = present("d8")
#let rule-406 = date-at("d8") == "2026-10-14"
#let rule-407 = date-at("d8") != "2026-10-14"
#let rule-408 = below(date-at("d8"), "2026-10-15")
#let rule-409 = above(date-at("d8"), "2026-10-13")
#let rule-410 = at-most(date-at("d8"), "2026-10-14")
#let rule-411 = at-least(date-at("d8"), "2026-10-14")
#let rule-412 = below(date-at("d8"), "2024-03-01")
#let rule-413 = present("b8")
#let rule-414 = not present("b8")
#let rule-415 = value-at("b8") == true
#let rule-416 = value-at("b8") == false
#let rule-417 = present("as8")
#let rule-418 = includes(value-at("as8"), "paid")
#let rule-419 = not includes(value-at("as8"), "paid")
#let rule-420 = includes(value-at("an8"), 2)
#let rule-421 = not includes(value-at("an8"), 2)
#let rule-422 = includes(value-at("an8"), 1)
#let rule-423 = includes(value-at("ad8"), "2026-10-14", read: date-of)
#let rule-424 = not includes(value-at("ad8"), "2026-10-14", read: date-of)
#let rule-425 = same(text-at("s8"), text-at("s17"))
#let rule-426 = not same(text-at("s8"), text-at("s0"))
#let rule-427 = above(number-at("n8"), number-at("n7"))
#let rule-428 = same(number-at("n8"), number-at("n8"))
#let rule-429 = at-most(date-at("d8"), date-at("d21"))
#let rule-430 = includes(value-at("as8"), text-at("s17"))
#let rule-431 = above(number-at("n8"), 5) or (present("s8") and value-at("b8") == true)
#let rule-432 = present("n8") and (below(number-at("n8"), 0) or above(number-at("n8"), 100))
#let rule-433 = present("s9")
#let rule-434 = not present("s9")
#let rule-435 = text-at("s9") == "paid"
#let rule-436 = text-at("s9") != "paid"
#let rule-437 = text-at("s9") in ("paid", "overdue",)
#let rule-438 = text-at("s9") not in ("paid", "overdue",)
#let rule-439 = text-at("s9") == ""
#let rule-440 = text-at("s9") in ("paid",)
#let rule-441 = present("n9")
#let rule-442 = number-at("n9") == 5
#let rule-443 = number-at("n9") != 5
#let rule-444 = above(number-at("n9"), 5)
#let rule-445 = at-least(number-at("n9"), 5)
#let rule-446 = below(number-at("n9"), 5)
#let rule-447 = at-most(number-at("n9"), 5)
#let rule-448 = number-at("n9") == 0
#let rule-449 = above(number-at("n9"), -1)
#let rule-450 = below(number-at("n9"), 0.000001)
#let rule-451 = at-least(number-at("n9"), 1000)
#let rule-452 = below(number-at("n9"), 5.5)
#let rule-453 = present("d9")
#let rule-454 = date-at("d9") == "2026-10-14"
#let rule-455 = date-at("d9") != "2026-10-14"
#let rule-456 = below(date-at("d9"), "2026-10-15")
#let rule-457 = above(date-at("d9"), "2026-10-13")
#let rule-458 = at-most(date-at("d9"), "2026-10-14")
#let rule-459 = at-least(date-at("d9"), "2026-10-14")
#let rule-460 = below(date-at("d9"), "2024-03-01")
#let rule-461 = present("b9")
#let rule-462 = not present("b9")
#let rule-463 = value-at("b9") == true
#let rule-464 = value-at("b9") == false
#let rule-465 = present("as9")
#let rule-466 = includes(value-at("as9"), "paid")
#let rule-467 = not includes(value-at("as9"), "paid")
#let rule-468 = includes(value-at("an9"), 2)
#let rule-469 = not includes(value-at("an9"), 2)
#let rule-470 = includes(value-at("an9"), 1)
#let rule-471 = includes(value-at("ad9"), "2026-10-14", read: date-of)
#let rule-472 = not includes(value-at("ad9"), "2026-10-14", read: date-of)
#let rule-473 = same(text-at("s9"), text-at("s17"))
#let rule-474 = not same(text-at("s9"), text-at("s0"))
#let rule-475 = above(number-at("n9"), number-at("n7"))
#let rule-476 = same(number-at("n9"), number-at("n9"))
#let rule-477 = at-most(date-at("d9"), date-at("d21"))
#let rule-478 = includes(value-at("as9"), text-at("s17"))
#let rule-479 = above(number-at("n9"), 5) or (present("s9") and value-at("b9") == true)
#let rule-480 = present("n9") and (below(number-at("n9"), 0) or above(number-at("n9"), 100))
#let rule-481 = present("s10")
#let rule-482 = not present("s10")
#let rule-483 = text-at("s10") == "paid"
#let rule-484 = text-at("s10") != "paid"
#let rule-485 = text-at("s10") in ("paid", "overdue",)
#let rule-486 = text-at("s10") not in ("paid", "overdue",)
#let rule-487 = text-at("s10") == ""
#let rule-488 = text-at("s10") in ("paid",)
#let rule-489 = present("n10")
#let rule-490 = number-at("n10") == 5
#let rule-491 = number-at("n10") != 5
#let rule-492 = above(number-at("n10"), 5)
#let rule-493 = at-least(number-at("n10"), 5)
#let rule-494 = below(number-at("n10"), 5)
#let rule-495 = at-most(number-at("n10"), 5)
#let rule-496 = number-at("n10") == 0
#let rule-497 = above(number-at("n10"), -1)
#let rule-498 = below(number-at("n10"), 0.000001)
#let rule-499 = at-least(number-at("n10"), 1000)
#let rule-500 = below(number-at("n10"), 5.5)
#let rule-501 = present("d10")
#let rule-502 = date-at("d10") == "2026-10-14"
#let rule-503 = date-at("d10") != "2026-10-14"
#let rule-504 = below(date-at("d10"), "2026-10-15")
#let rule-505 = above(date-at("d10"), "2026-10-13")
#let rule-506 = at-most(date-at("d10"), "2026-10-14")
#let rule-507 = at-least(date-at("d10"), "2026-10-14")
#let rule-508 = below(date-at("d10"), "2024-03-01")
#let rule-509 = present("b10")
#let rule-510 = not present("b10")
#let rule-511 = value-at("b10") == true
#let rule-512 = value-at("b10") == false
#let rule-513 = present("as10")
#let rule-514 = includes(value-at("as10"), "paid")
#let rule-515 = not includes(value-at("as10"), "paid")
#let rule-516 = includes(value-at("an10"), 2)
#let rule-517 = not includes(value-at("an10"), 2)
#let rule-518 = includes(value-at("an10"), 1)
#let rule-519 = includes(value-at("ad10"), "2026-10-14", read: date-of)
#let rule-520 = not includes(value-at("ad10"), "2026-10-14", read: date-of)
#let rule-521 = same(text-at("s10"), text-at("s17"))
#let rule-522 = not same(text-at("s10"), text-at("s0"))
#let rule-523 = above(number-at("n10"), number-at("n7"))
#let rule-524 = same(number-at("n10"), number-at("n10"))
#let rule-525 = at-most(date-at("d10"), date-at("d21"))
#let rule-526 = includes(value-at("as10"), text-at("s17"))
#let rule-527 = above(number-at("n10"), 5) or (present("s10") and value-at("b10") == true)
#let rule-528 = present("n10") and (below(number-at("n10"), 0) or above(number-at("n10"), 100))
#let rule-529 = present("s11")
#let rule-530 = not present("s11")
#let rule-531 = text-at("s11") == "paid"
#let rule-532 = text-at("s11") != "paid"
#let rule-533 = text-at("s11") in ("paid", "overdue",)
#let rule-534 = text-at("s11") not in ("paid", "overdue",)
#let rule-535 = text-at("s11") == ""
#let rule-536 = text-at("s11") in ("paid",)
#let rule-537 = present("n11")
#let rule-538 = number-at("n11") == 5
#let rule-539 = number-at("n11") != 5
#let rule-540 = above(number-at("n11"), 5)
#let rule-541 = at-least(number-at("n11"), 5)
#let rule-542 = below(number-at("n11"), 5)
#let rule-543 = at-most(number-at("n11"), 5)
#let rule-544 = number-at("n11") == 0
#let rule-545 = above(number-at("n11"), -1)
#let rule-546 = below(number-at("n11"), 0.000001)
#let rule-547 = at-least(number-at("n11"), 1000)
#let rule-548 = below(number-at("n11"), 5.5)
#let rule-549 = present("d11")
#let rule-550 = date-at("d11") == "2026-10-14"
#let rule-551 = date-at("d11") != "2026-10-14"
#let rule-552 = below(date-at("d11"), "2026-10-15")
#let rule-553 = above(date-at("d11"), "2026-10-13")
#let rule-554 = at-most(date-at("d11"), "2026-10-14")
#let rule-555 = at-least(date-at("d11"), "2026-10-14")
#let rule-556 = below(date-at("d11"), "2024-03-01")
#let rule-557 = present("b11")
#let rule-558 = not present("b11")
#let rule-559 = value-at("b11") == true
#let rule-560 = value-at("b11") == false
#let rule-561 = present("as11")
#let rule-562 = includes(value-at("as11"), "paid")
#let rule-563 = not includes(value-at("as11"), "paid")
#let rule-564 = includes(value-at("an11"), 2)
#let rule-565 = not includes(value-at("an11"), 2)
#let rule-566 = includes(value-at("an11"), 1)
#let rule-567 = includes(value-at("ad11"), "2026-10-14", read: date-of)
#let rule-568 = not includes(value-at("ad11"), "2026-10-14", read: date-of)
#let rule-569 = same(text-at("s11"), text-at("s17"))
#let rule-570 = not same(text-at("s11"), text-at("s0"))
#let rule-571 = above(number-at("n11"), number-at("n7"))
#let rule-572 = same(number-at("n11"), number-at("n11"))
#let rule-573 = at-most(date-at("d11"), date-at("d21"))
#let rule-574 = includes(value-at("as11"), text-at("s17"))
#let rule-575 = above(number-at("n11"), 5) or (present("s11") and value-at("b11") == true)
#let rule-576 = present("n11") and (below(number-at("n11"), 0) or above(number-at("n11"), 100))
#let rule-577 = present("s12")
#let rule-578 = not present("s12")
#let rule-579 = text-at("s12") == "paid"
#let rule-580 = text-at("s12") != "paid"
#let rule-581 = text-at("s12") in ("paid", "overdue",)
#let rule-582 = text-at("s12") not in ("paid", "overdue",)
#let rule-583 = text-at("s12") == ""
#let rule-584 = text-at("s12") in ("paid",)
#let rule-585 = present("n12")
#let rule-586 = number-at("n12") == 5
#let rule-587 = number-at("n12") != 5
#let rule-588 = above(number-at("n12"), 5)
#let rule-589 = at-least(number-at("n12"), 5)
#let rule-590 = below(number-at("n12"), 5)
#let rule-591 = at-most(number-at("n12"), 5)
#let rule-592 = number-at("n12") == 0
#let rule-593 = above(number-at("n12"), -1)
#let rule-594 = below(number-at("n12"), 0.000001)
#let rule-595 = at-least(number-at("n12"), 1000)
#let rule-596 = below(number-at("n12"), 5.5)
#let rule-597 = present("d12")
#let rule-598 = date-at("d12") == "2026-10-14"
#let rule-599 = date-at("d12") != "2026-10-14"
#let rule-600 = below(date-at("d12"), "2026-10-15")
#let rule-601 = above(date-at("d12"), "2026-10-13")
#let rule-602 = at-most(date-at("d12"), "2026-10-14")
#let rule-603 = at-least(date-at("d12"), "2026-10-14")
#let rule-604 = below(date-at("d12"), "2024-03-01")
#let rule-605 = present("b12")
#let rule-606 = not present("b12")
#let rule-607 = value-at("b12") == true
#let rule-608 = value-at("b12") == false
#let rule-609 = present("as12")
#let rule-610 = includes(value-at("as12"), "paid")
#let rule-611 = not includes(value-at("as12"), "paid")
#let rule-612 = includes(value-at("an12"), 2)
#let rule-613 = not includes(value-at("an12"), 2)
#let rule-614 = includes(value-at("an12"), 1)
#let rule-615 = includes(value-at("ad12"), "2026-10-14", read: date-of)
#let rule-616 = not includes(value-at("ad12"), "2026-10-14", read: date-of)
#let rule-617 = same(text-at("s12"), text-at("s17"))
#let rule-618 = not same(text-at("s12"), text-at("s0"))
#let rule-619 = above(number-at("n12"), number-at("n7"))
#let rule-620 = same(number-at("n12"), number-at("n12"))
#let rule-621 = at-most(date-at("d12"), date-at("d21"))
#let rule-622 = includes(value-at("as12"), text-at("s17"))
#let rule-623 = above(number-at("n12"), 5) or (present("s12") and value-at("b12") == true)
#let rule-624 = present("n12") and (below(number-at("n12"), 0) or above(number-at("n12"), 100))
#let rule-625 = present("s13")
#let rule-626 = not present("s13")
#let rule-627 = text-at("s13") == "paid"
#let rule-628 = text-at("s13") != "paid"
#let rule-629 = text-at("s13") in ("paid", "overdue",)
#let rule-630 = text-at("s13") not in ("paid", "overdue",)
#let rule-631 = text-at("s13") == ""
#let rule-632 = text-at("s13") in ("paid",)
#let rule-633 = present("n13")
#let rule-634 = number-at("n13") == 5
#let rule-635 = number-at("n13") != 5
#let rule-636 = above(number-at("n13"), 5)
#let rule-637 = at-least(number-at("n13"), 5)
#let rule-638 = below(number-at("n13"), 5)
#let rule-639 = at-most(number-at("n13"), 5)
#let rule-640 = number-at("n13") == 0
#let rule-641 = above(number-at("n13"), -1)
#let rule-642 = below(number-at("n13"), 0.000001)
#let rule-643 = at-least(number-at("n13"), 1000)
#let rule-644 = below(number-at("n13"), 5.5)
#let rule-645 = present("d13")
#let rule-646 = date-at("d13") == "2026-10-14"
#let rule-647 = date-at("d13") != "2026-10-14"
#let rule-648 = below(date-at("d13"), "2026-10-15")
#let rule-649 = above(date-at("d13"), "2026-10-13")
#let rule-650 = at-most(date-at("d13"), "2026-10-14")
#let rule-651 = at-least(date-at("d13"), "2026-10-14")
#let rule-652 = below(date-at("d13"), "2024-03-01")
#let rule-653 = present("b13")
#let rule-654 = not present("b13")
#let rule-655 = value-at("b13") == true
#let rule-656 = value-at("b13") == false
#let rule-657 = present("as13")
#let rule-658 = includes(value-at("as13"), "paid")
#let rule-659 = not includes(value-at("as13"), "paid")
#let rule-660 = includes(value-at("an13"), 2)
#let rule-661 = not includes(value-at("an13"), 2)
#let rule-662 = includes(value-at("an13"), 1)
#let rule-663 = includes(value-at("ad13"), "2026-10-14", read: date-of)
#let rule-664 = not includes(value-at("ad13"), "2026-10-14", read: date-of)
#let rule-665 = same(text-at("s13"), text-at("s17"))
#let rule-666 = not same(text-at("s13"), text-at("s0"))
#let rule-667 = above(number-at("n13"), number-at("n7"))
#let rule-668 = same(number-at("n13"), number-at("n13"))
#let rule-669 = at-most(date-at("d13"), date-at("d21"))
#let rule-670 = includes(value-at("as13"), text-at("s17"))
#let rule-671 = above(number-at("n13"), 5) or (present("s13") and value-at("b13") == true)
#let rule-672 = present("n13") and (below(number-at("n13"), 0) or above(number-at("n13"), 100))
#let rule-673 = present("s14")
#let rule-674 = not present("s14")
#let rule-675 = text-at("s14") == "paid"
#let rule-676 = text-at("s14") != "paid"
#let rule-677 = text-at("s14") in ("paid", "overdue",)
#let rule-678 = text-at("s14") not in ("paid", "overdue",)
#let rule-679 = text-at("s14") == ""
#let rule-680 = text-at("s14") in ("paid",)
#let rule-681 = present("n14")
#let rule-682 = number-at("n14") == 5
#let rule-683 = number-at("n14") != 5
#let rule-684 = above(number-at("n14"), 5)
#let rule-685 = at-least(number-at("n14"), 5)
#let rule-686 = below(number-at("n14"), 5)
#let rule-687 = at-most(number-at("n14"), 5)
#let rule-688 = number-at("n14") == 0
#let rule-689 = above(number-at("n14"), -1)
#let rule-690 = below(number-at("n14"), 0.000001)
#let rule-691 = at-least(number-at("n14"), 1000)
#let rule-692 = below(number-at("n14"), 5.5)
#let rule-693 = present("d14")
#let rule-694 = date-at("d14") == "2026-10-14"
#let rule-695 = date-at("d14") != "2026-10-14"
#let rule-696 = below(date-at("d14"), "2026-10-15")
#let rule-697 = above(date-at("d14"), "2026-10-13")
#let rule-698 = at-most(date-at("d14"), "2026-10-14")
#let rule-699 = at-least(date-at("d14"), "2026-10-14")
#let rule-700 = below(date-at("d14"), "2024-03-01")
#let rule-701 = present("b14")
#let rule-702 = not present("b14")
#let rule-703 = value-at("b14") == true
#let rule-704 = value-at("b14") == false
#let rule-705 = present("as14")
#let rule-706 = includes(value-at("as14"), "paid")
#let rule-707 = not includes(value-at("as14"), "paid")
#let rule-708 = includes(value-at("an14"), 2)
#let rule-709 = not includes(value-at("an14"), 2)
#let rule-710 = includes(value-at("an14"), 1)
#let rule-711 = includes(value-at("ad14"), "2026-10-14", read: date-of)
#let rule-712 = not includes(value-at("ad14"), "2026-10-14", read: date-of)
#let rule-713 = same(text-at("s14"), text-at("s17"))
#let rule-714 = not same(text-at("s14"), text-at("s0"))
#let rule-715 = above(number-at("n14"), number-at("n7"))
#let rule-716 = same(number-at("n14"), number-at("n14"))
#let rule-717 = at-most(date-at("d14"), date-at("d21"))
#let rule-718 = includes(value-at("as14"), text-at("s17"))
#let rule-719 = above(number-at("n14"), 5) or (present("s14") and value-at("b14") == true)
#let rule-720 = present("n14") and (below(number-at("n14"), 0) or above(number-at("n14"), 100))
#let rule-721 = present("s15")
#let rule-722 = not present("s15")
#let rule-723 = text-at("s15") == "paid"
#let rule-724 = text-at("s15") != "paid"
#let rule-725 = text-at("s15") in ("paid", "overdue",)
#let rule-726 = text-at("s15") not in ("paid", "overdue",)
#let rule-727 = text-at("s15") == ""
#let rule-728 = text-at("s15") in ("paid",)
#let rule-729 = present("n15")
#let rule-730 = number-at("n15") == 5
#let rule-731 = number-at("n15") != 5
#let rule-732 = above(number-at("n15"), 5)
#let rule-733 = at-least(number-at("n15"), 5)
#let rule-734 = below(number-at("n15"), 5)
#let rule-735 = at-most(number-at("n15"), 5)
#let rule-736 = number-at("n15") == 0
#let rule-737 = above(number-at("n15"), -1)
#let rule-738 = below(number-at("n15"), 0.000001)
#let rule-739 = at-least(number-at("n15"), 1000)
#let rule-740 = below(number-at("n15"), 5.5)
#let rule-741 = present("d15")
#let rule-742 = date-at("d15") == "2026-10-14"
#let rule-743 = date-at("d15") != "2026-10-14"
#let rule-744 = below(date-at("d15"), "2026-10-15")
#let rule-745 = above(date-at("d15"), "2026-10-13")
#let rule-746 = at-most(date-at("d15"), "2026-10-14")
#let rule-747 = at-least(date-at("d15"), "2026-10-14")
#let rule-748 = below(date-at("d15"), "2024-03-01")
#let rule-749 = present("b15")
#let rule-750 = not present("b15")
#let rule-751 = value-at("b15") == true
#let rule-752 = value-at("b15") == false
#let rule-753 = present("as15")
#let rule-754 = includes(value-at("as15"), "paid")
#let rule-755 = not includes(value-at("as15"), "paid")
#let rule-756 = includes(value-at("an15"), 2)
#let rule-757 = not includes(value-at("an15"), 2)
#let rule-758 = includes(value-at("an15"), 1)
#let rule-759 = includes(value-at("ad15"), "2026-10-14", read: date-of)
#let rule-760 = not includes(value-at("ad15"), "2026-10-14", read: date-of)
#let rule-761 = same(text-at("s15"), text-at("s17"))
#let rule-762 = not same(text-at("s15"), text-at("s0"))
#let rule-763 = above(number-at("n15"), number-at("n7"))
#let rule-764 = same(number-at("n15"), number-at("n15"))
#let rule-765 = at-most(date-at("d15"), date-at("d21"))
#let rule-766 = includes(value-at("as15"), text-at("s17"))
#let rule-767 = above(number-at("n15"), 5) or (present("s15") and value-at("b15") == true)
#let rule-768 = present("n15") and (below(number-at("n15"), 0) or above(number-at("n15"), 100))
#let rule-769 = present("s16")
#let rule-770 = not present("s16")
#let rule-771 = text-at("s16") == "paid"
#let rule-772 = text-at("s16") != "paid"
#let rule-773 = text-at("s16") in ("paid", "overdue",)
#let rule-774 = text-at("s16") not in ("paid", "overdue",)
#let rule-775 = text-at("s16") == ""
#let rule-776 = text-at("s16") in ("paid",)
#let rule-777 = present("n16")
#let rule-778 = number-at("n16") == 5
#let rule-779 = number-at("n16") != 5
#let rule-780 = above(number-at("n16"), 5)
#let rule-781 = at-least(number-at("n16"), 5)
#let rule-782 = below(number-at("n16"), 5)
#let rule-783 = at-most(number-at("n16"), 5)
#let rule-784 = number-at("n16") == 0
#let rule-785 = above(number-at("n16"), -1)
#let rule-786 = below(number-at("n16"), 0.000001)
#let rule-787 = at-least(number-at("n16"), 1000)
#let rule-788 = below(number-at("n16"), 5.5)
#let rule-789 = present("d16")
#let rule-790 = date-at("d16") == "2026-10-14"
#let rule-791 = date-at("d16") != "2026-10-14"
#let rule-792 = below(date-at("d16"), "2026-10-15")
#let rule-793 = above(date-at("d16"), "2026-10-13")
#let rule-794 = at-most(date-at("d16"), "2026-10-14")
#let rule-795 = at-least(date-at("d16"), "2026-10-14")
#let rule-796 = below(date-at("d16"), "2024-03-01")
#let rule-797 = present("b16")
#let rule-798 = not present("b16")
#let rule-799 = value-at("b16") == true
#let rule-800 = value-at("b16") == false
#let rule-801 = present("as16")
#let rule-802 = includes(value-at("as16"), "paid")
#let rule-803 = not includes(value-at("as16"), "paid")
#let rule-804 = includes(value-at("an16"), 2)
#let rule-805 = not includes(value-at("an16"), 2)
#let rule-806 = includes(value-at("an16"), 1)
#let rule-807 = includes(value-at("ad16"), "2026-10-14", read: date-of)
#let rule-808 = not includes(value-at("ad16"), "2026-10-14", read: date-of)
#let rule-809 = same(text-at("s16"), text-at("s17"))
#let rule-810 = not same(text-at("s16"), text-at("s0"))
#let rule-811 = above(number-at("n16"), number-at("n7"))
#let rule-812 = same(number-at("n16"), number-at("n16"))
#let rule-813 = at-most(date-at("d16"), date-at("d21"))
#let rule-814 = includes(value-at("as16"), text-at("s17"))
#let rule-815 = above(number-at("n16"), 5) or (present("s16") and value-at("b16") == true)
#let rule-816 = present("n16") and (below(number-at("n16"), 0) or above(number-at("n16"), 100))
#let rule-817 = present("s17")
#let rule-818 = not present("s17")
#let rule-819 = text-at("s17") == "paid"
#let rule-820 = text-at("s17") != "paid"
#let rule-821 = text-at("s17") in ("paid", "overdue",)
#let rule-822 = text-at("s17") not in ("paid", "overdue",)
#let rule-823 = text-at("s17") == ""
#let rule-824 = text-at("s17") in ("paid",)
#let rule-825 = present("n17")
#let rule-826 = number-at("n17") == 5
#let rule-827 = number-at("n17") != 5
#let rule-828 = above(number-at("n17"), 5)
#let rule-829 = at-least(number-at("n17"), 5)
#let rule-830 = below(number-at("n17"), 5)
#let rule-831 = at-most(number-at("n17"), 5)
#let rule-832 = number-at("n17") == 0
#let rule-833 = above(number-at("n17"), -1)
#let rule-834 = below(number-at("n17"), 0.000001)
#let rule-835 = at-least(number-at("n17"), 1000)
#let rule-836 = below(number-at("n17"), 5.5)
#let rule-837 = present("d17")
#let rule-838 = date-at("d17") == "2026-10-14"
#let rule-839 = date-at("d17") != "2026-10-14"
#let rule-840 = below(date-at("d17"), "2026-10-15")
#let rule-841 = above(date-at("d17"), "2026-10-13")
#let rule-842 = at-most(date-at("d17"), "2026-10-14")
#let rule-843 = at-least(date-at("d17"), "2026-10-14")
#let rule-844 = below(date-at("d17"), "2024-03-01")
#let rule-845 = present("b17")
#let rule-846 = not present("b17")
#let rule-847 = value-at("b17") == true
#let rule-848 = value-at("b17") == false
#let rule-849 = present("as17")
#let rule-850 = includes(value-at("as17"), "paid")
#let rule-851 = not includes(value-at("as17"), "paid")
#let rule-852 = includes(value-at("an17"), 2)
#let rule-853 = not includes(value-at("an17"), 2)
#let rule-854 = includes(value-at("an17"), 1)
#let rule-855 = includes(value-at("ad17"), "2026-10-14", read: date-of)
#let rule-856 = not includes(value-at("ad17"), "2026-10-14", read: date-of)
#let rule-857 = same(text-at("s17"), text-at("s17"))
#let rule-858 = not same(text-at("s17"), text-at("s0"))
#let rule-859 = above(number-at("n17"), number-at("n7"))
#let rule-860 = same(number-at("n17"), number-at("n17"))
#let rule-861 = at-most(date-at("d17"), date-at("d21"))
#let rule-862 = includes(value-at("as17"), text-at("s17"))
#let rule-863 = above(number-at("n17"), 5) or (present("s17") and value-at("b17") == true)
#let rule-864 = present("n17") and (below(number-at("n17"), 0) or above(number-at("n17"), 100))
#let rule-865 = present("s18")
#let rule-866 = not present("s18")
#let rule-867 = text-at("s18") == "paid"
#let rule-868 = text-at("s18") != "paid"
#let rule-869 = text-at("s18") in ("paid", "overdue",)
#let rule-870 = text-at("s18") not in ("paid", "overdue",)
#let rule-871 = text-at("s18") == ""
#let rule-872 = text-at("s18") in ("paid",)
#let rule-873 = present("n18")
#let rule-874 = number-at("n18") == 5
#let rule-875 = number-at("n18") != 5
#let rule-876 = above(number-at("n18"), 5)
#let rule-877 = at-least(number-at("n18"), 5)
#let rule-878 = below(number-at("n18"), 5)
#let rule-879 = at-most(number-at("n18"), 5)
#let rule-880 = number-at("n18") == 0
#let rule-881 = above(number-at("n18"), -1)
#let rule-882 = below(number-at("n18"), 0.000001)
#let rule-883 = at-least(number-at("n18"), 1000)
#let rule-884 = below(number-at("n18"), 5.5)
#let rule-885 = present("d18")
#let rule-886 = date-at("d18") == "2026-10-14"
#let rule-887 = date-at("d18") != "2026-10-14"
#let rule-888 = below(date-at("d18"), "2026-10-15")
#let rule-889 = above(date-at("d18"), "2026-10-13")
#let rule-890 = at-most(date-at("d18"), "2026-10-14")
#let rule-891 = at-least(date-at("d18"), "2026-10-14")
#let rule-892 = below(date-at("d18"), "2024-03-01")
#let rule-893 = present("b18")
#let rule-894 = not present("b18")
#let rule-895 = value-at("b18") == true
#let rule-896 = value-at("b18") == false
#let rule-897 = present("as18")
#let rule-898 = includes(value-at("as18"), "paid")
#let rule-899 = not includes(value-at("as18"), "paid")
#let rule-900 = includes(value-at("an18"), 2)
#let rule-901 = not includes(value-at("an18"), 2)
#let rule-902 = includes(value-at("an18"), 1)
#let rule-903 = includes(value-at("ad18"), "2026-10-14", read: date-of)
#let rule-904 = not includes(value-at("ad18"), "2026-10-14", read: date-of)
#let rule-905 = same(text-at("s18"), text-at("s17"))
#let rule-906 = not same(text-at("s18"), text-at("s0"))
#let rule-907 = above(number-at("n18"), number-at("n7"))
#let rule-908 = same(number-at("n18"), number-at("n18"))
#let rule-909 = at-most(date-at("d18"), date-at("d21"))
#let rule-910 = includes(value-at("as18"), text-at("s17"))
#let rule-911 = above(number-at("n18"), 5) or (present("s18") and value-at("b18") == true)
#let rule-912 = present("n18") and (below(number-at("n18"), 0) or above(number-at("n18"), 100))
#let rule-913 = present("s19")
#let rule-914 = not present("s19")
#let rule-915 = text-at("s19") == "paid"
#let rule-916 = text-at("s19") != "paid"
#let rule-917 = text-at("s19") in ("paid", "overdue",)
#let rule-918 = text-at("s19") not in ("paid", "overdue",)
#let rule-919 = text-at("s19") == ""
#let rule-920 = text-at("s19") in ("paid",)
#let rule-921 = present("n19")
#let rule-922 = number-at("n19") == 5
#let rule-923 = number-at("n19") != 5
#let rule-924 = above(number-at("n19"), 5)
#let rule-925 = at-least(number-at("n19"), 5)
#let rule-926 = below(number-at("n19"), 5)
#let rule-927 = at-most(number-at("n19"), 5)
#let rule-928 = number-at("n19") == 0
#let rule-929 = above(number-at("n19"), -1)
#let rule-930 = below(number-at("n19"), 0.000001)
#let rule-931 = at-least(number-at("n19"), 1000)
#let rule-932 = below(number-at("n19"), 5.5)
#let rule-933 = present("d19")
#let rule-934 = date-at("d19") == "2026-10-14"
#let rule-935 = date-at("d19") != "2026-10-14"
#let rule-936 = below(date-at("d19"), "2026-10-15")
#let rule-937 = above(date-at("d19"), "2026-10-13")
#let rule-938 = at-most(date-at("d19"), "2026-10-14")
#let rule-939 = at-least(date-at("d19"), "2026-10-14")
#let rule-940 = below(date-at("d19"), "2024-03-01")
#let rule-941 = present("b19")
#let rule-942 = not present("b19")
#let rule-943 = value-at("b19") == true
#let rule-944 = value-at("b19") == false
#let rule-945 = present("as19")
#let rule-946 = includes(value-at("as19"), "paid")
#let rule-947 = not includes(value-at("as19"), "paid")
#let rule-948 = includes(value-at("an19"), 2)
#let rule-949 = not includes(value-at("an19"), 2)
#let rule-950 = includes(value-at("an19"), 1)
#let rule-951 = includes(value-at("ad19"), "2026-10-14", read: date-of)
#let rule-952 = not includes(value-at("ad19"), "2026-10-14", read: date-of)
#let rule-953 = same(text-at("s19"), text-at("s17"))
#let rule-954 = not same(text-at("s19"), text-at("s0"))
#let rule-955 = above(number-at("n19"), number-at("n7"))
#let rule-956 = same(number-at("n19"), number-at("n19"))
#let rule-957 = at-most(date-at("d19"), date-at("d21"))
#let rule-958 = includes(value-at("as19"), text-at("s17"))
#let rule-959 = above(number-at("n19"), 5) or (present("s19") and value-at("b19") == true)
#let rule-960 = present("n19") and (below(number-at("n19"), 0) or above(number-at("n19"), 100))
#let rule-961 = present("s20")
#let rule-962 = not present("s20")
#let rule-963 = text-at("s20") == "paid"
#let rule-964 = text-at("s20") != "paid"
#let rule-965 = text-at("s20") in ("paid", "overdue",)
#let rule-966 = text-at("s20") not in ("paid", "overdue",)
#let rule-967 = text-at("s20") == ""
#let rule-968 = text-at("s20") in ("paid",)
#let rule-969 = present("n20")
#let rule-970 = number-at("n20") == 5
#let rule-971 = number-at("n20") != 5
#let rule-972 = above(number-at("n20"), 5)
#let rule-973 = at-least(number-at("n20"), 5)
#let rule-974 = below(number-at("n20"), 5)
#let rule-975 = at-most(number-at("n20"), 5)
#let rule-976 = number-at("n20") == 0
#let rule-977 = above(number-at("n20"), -1)
#let rule-978 = below(number-at("n20"), 0.000001)
#let rule-979 = at-least(number-at("n20"), 1000)
#let rule-980 = below(number-at("n20"), 5.5)
#let rule-981 = present("d20")
#let rule-982 = date-at("d20") == "2026-10-14"
#let rule-983 = date-at("d20") != "2026-10-14"
#let rule-984 = below(date-at("d20"), "2026-10-15")
#let rule-985 = above(date-at("d20"), "2026-10-13")
#let rule-986 = at-most(date-at("d20"), "2026-10-14")
#let rule-987 = at-least(date-at("d20"), "2026-10-14")
#let rule-988 = below(date-at("d20"), "2024-03-01")
#let rule-989 = present("b20")
#let rule-990 = not present("b20")
#let rule-991 = value-at("b20") == true
#let rule-992 = value-at("b20") == false
#let rule-993 = present("as20")
#let rule-994 = includes(value-at("as20"), "paid")
#let rule-995 = not includes(value-at("as20"), "paid")
#let rule-996 = includes(value-at("an20"), 2)
#let rule-997 = not includes(value-at("an20"), 2)
#let rule-998 = includes(value-at("an20"), 1)
#let rule-999 = includes(value-at("ad20"), "2026-10-14", read: date-of)
#let rule-1000 = not includes(value-at("ad20"), "2026-10-14", read: date-of)
#let rule-1001 = same(text-at("s20"), text-at("s17"))
#let rule-1002 = not same(text-at("s20"), text-at("s0"))
#let rule-1003 = above(number-at("n20"), number-at("n7"))
#let rule-1004 = same(number-at("n20"), number-at("n20"))
#let rule-1005 = at-most(date-at("d20"), date-at("d21"))
#let rule-1006 = includes(value-at("as20"), text-at("s17"))
#let rule-1007 = above(number-at("n20"), 5) or (present("s20") and value-at("b20") == true)
#let rule-1008 = present("n20") and (below(number-at("n20"), 0) or above(number-at("n20"), 100))
#let rule-1009 = present("s21")
#let rule-1010 = not present("s21")
#let rule-1011 = text-at("s21") == "paid"
#let rule-1012 = text-at("s21") != "paid"
#let rule-1013 = text-at("s21") in ("paid", "overdue",)
#let rule-1014 = text-at("s21") not in ("paid", "overdue",)
#let rule-1015 = text-at("s21") == ""
#let rule-1016 = text-at("s21") in ("paid",)
#let rule-1017 = present("n21")
#let rule-1018 = number-at("n21") == 5
#let rule-1019 = number-at("n21") != 5
#let rule-1020 = above(number-at("n21"), 5)
#let rule-1021 = at-least(number-at("n21"), 5)
#let rule-1022 = below(number-at("n21"), 5)
#let rule-1023 = at-most(number-at("n21"), 5)
#let rule-1024 = number-at("n21") == 0
#let rule-1025 = above(number-at("n21"), -1)
#let rule-1026 = below(number-at("n21"), 0.000001)
#let rule-1027 = at-least(number-at("n21"), 1000)
#let rule-1028 = below(number-at("n21"), 5.5)
#let rule-1029 = present("d21")
#let rule-1030 = date-at("d21") == "2026-10-14"
#let rule-1031 = date-at("d21") != "2026-10-14"
#let rule-1032 = below(date-at("d21"), "2026-10-15")
#let rule-1033 = above(date-at("d21"), "2026-10-13")
#let rule-1034 = at-most(date-at("d21"), "2026-10-14")
#let rule-1035 = at-least(date-at("d21"), "2026-10-14")
#let rule-1036 = below(date-at("d21"), "2024-03-01")
#let rule-1037 = present("b21")
#let rule-1038 = not present("b21")
#let rule-1039 = value-at("b21") == true
#let rule-1040 = value-at("b21") == false
#let rule-1041 = present("as21")
#let rule-1042 = includes(value-at("as21"), "paid")
#let rule-1043 = not includes(value-at("as21"), "paid")
#let rule-1044 = includes(value-at("an21"), 2)
#let rule-1045 = not includes(value-at("an21"), 2)
#let rule-1046 = includes(value-at("an21"), 1)
#let rule-1047 = includes(value-at("ad21"), "2026-10-14", read: date-of)
#let rule-1048 = not includes(value-at("ad21"), "2026-10-14", read: date-of)
#let rule-1049 = same(text-at("s21"), text-at("s17"))
#let rule-1050 = not same(text-at("s21"), text-at("s0"))
#let rule-1051 = above(number-at("n21"), number-at("n7"))
#let rule-1052 = same(number-at("n21"), number-at("n21"))
#let rule-1053 = at-most(date-at("d21"), date-at("d21"))
#let rule-1054 = includes(value-at("as21"), text-at("s17"))
#let rule-1055 = above(number-at("n21"), 5) or (present("s21") and value-at("b21") == true)
#let rule-1056 = present("n21") and (below(number-at("n21"), 0) or above(number-at("n21"), 100))
#let rule-1057 = present("s22")
#let rule-1058 = not present("s22")
#let rule-1059 = text-at("s22") == "paid"
#let rule-1060 = text-at("s22") != "paid"
#let rule-1061 = text-at("s22") in ("paid", "overdue",)
#let rule-1062 = text-at("s22") not in ("paid", "overdue",)
#let rule-1063 = text-at("s22") == ""
#let rule-1064 = text-at("s22") in ("paid",)
#let rule-1065 = present("n22")
#let rule-1066 = number-at("n22") == 5
#let rule-1067 = number-at("n22") != 5
#let rule-1068 = above(number-at("n22"), 5)
#let rule-1069 = at-least(number-at("n22"), 5)
#let rule-1070 = below(number-at("n22"), 5)
#let rule-1071 = at-most(number-at("n22"), 5)
#let rule-1072 = number-at("n22") == 0
#let rule-1073 = above(number-at("n22"), -1)
#let rule-1074 = below(number-at("n22"), 0.000001)
#let rule-1075 = at-least(number-at("n22"), 1000)
#let rule-1076 = below(number-at("n22"), 5.5)
#let rule-1077 = present("d22")
#let rule-1078 = date-at("d22") == "2026-10-14"
#let rule-1079 = date-at("d22") != "2026-10-14"
#let rule-1080 = below(date-at("d22"), "2026-10-15")
#let rule-1081 = above(date-at("d22"), "2026-10-13")
#let rule-1082 = at-most(date-at("d22"), "2026-10-14")
#let rule-1083 = at-least(date-at("d22"), "2026-10-14")
#let rule-1084 = below(date-at("d22"), "2024-03-01")
#let rule-1085 = present("b22")
#let rule-1086 = not present("b22")
#let rule-1087 = value-at("b22") == true
#let rule-1088 = value-at("b22") == false
#let rule-1089 = present("as22")
#let rule-1090 = includes(value-at("as22"), "paid")
#let rule-1091 = not includes(value-at("as22"), "paid")
#let rule-1092 = includes(value-at("an22"), 2)
#let rule-1093 = not includes(value-at("an22"), 2)
#let rule-1094 = includes(value-at("an22"), 1)
#let rule-1095 = includes(value-at("ad22"), "2026-10-14", read: date-of)
#let rule-1096 = not includes(value-at("ad22"), "2026-10-14", read: date-of)
#let rule-1097 = same(text-at("s22"), text-at("s17"))
#let rule-1098 = not same(text-at("s22"), text-at("s0"))
#let rule-1099 = above(number-at("n22"), number-at("n7"))
#let rule-1100 = same(number-at("n22"), number-at("n22"))
#let rule-1101 = at-most(date-at("d22"), date-at("d21"))
#let rule-1102 = includes(value-at("as22"), text-at("s17"))
#let rule-1103 = above(number-at("n22"), 5) or (present("s22") and value-at("b22") == true)
#let rule-1104 = present("n22") and (below(number-at("n22"), 0) or above(number-at("n22"), 100))
#let rule-1105 = present("s23")
#let rule-1106 = not present("s23")
#let rule-1107 = text-at("s23") == "paid"
#let rule-1108 = text-at("s23") != "paid"
#let rule-1109 = text-at("s23") in ("paid", "overdue",)
#let rule-1110 = text-at("s23") not in ("paid", "overdue",)
#let rule-1111 = text-at("s23") == ""
#let rule-1112 = text-at("s23") in ("paid",)
#let rule-1113 = present("n23")
#let rule-1114 = number-at("n23") == 5
#let rule-1115 = number-at("n23") != 5
#let rule-1116 = above(number-at("n23"), 5)
#let rule-1117 = at-least(number-at("n23"), 5)
#let rule-1118 = below(number-at("n23"), 5)
#let rule-1119 = at-most(number-at("n23"), 5)
#let rule-1120 = number-at("n23") == 0
#let rule-1121 = above(number-at("n23"), -1)
#let rule-1122 = below(number-at("n23"), 0.000001)
#let rule-1123 = at-least(number-at("n23"), 1000)
#let rule-1124 = below(number-at("n23"), 5.5)
#let rule-1125 = present("d23")
#let rule-1126 = date-at("d23") == "2026-10-14"
#let rule-1127 = date-at("d23") != "2026-10-14"
#let rule-1128 = below(date-at("d23"), "2026-10-15")
#let rule-1129 = above(date-at("d23"), "2026-10-13")
#let rule-1130 = at-most(date-at("d23"), "2026-10-14")
#let rule-1131 = at-least(date-at("d23"), "2026-10-14")
#let rule-1132 = below(date-at("d23"), "2024-03-01")
#let rule-1133 = present("b23")
#let rule-1134 = not present("b23")
#let rule-1135 = value-at("b23") == true
#let rule-1136 = value-at("b23") == false
#let rule-1137 = present("as23")
#let rule-1138 = includes(value-at("as23"), "paid")
#let rule-1139 = not includes(value-at("as23"), "paid")
#let rule-1140 = includes(value-at("an23"), 2)
#let rule-1141 = not includes(value-at("an23"), 2)
#let rule-1142 = includes(value-at("an23"), 1)
#let rule-1143 = includes(value-at("ad23"), "2026-10-14", read: date-of)
#let rule-1144 = not includes(value-at("ad23"), "2026-10-14", read: date-of)
#let rule-1145 = same(text-at("s23"), text-at("s17"))
#let rule-1146 = not same(text-at("s23"), text-at("s0"))
#let rule-1147 = above(number-at("n23"), number-at("n7"))
#let rule-1148 = same(number-at("n23"), number-at("n23"))
#let rule-1149 = at-most(date-at("d23"), date-at("d21"))
#let rule-1150 = includes(value-at("as23"), text-at("s17"))
#let rule-1151 = above(number-at("n23"), 5) or (present("s23") and value-at("b23") == true)
#let rule-1152 = present("n23") and (below(number-at("n23"), 0) or above(number-at("n23"), 100))
#let rule-1153 = present("s24")
#let rule-1154 = not present("s24")
#let rule-1155 = text-at("s24") == "paid"
#let rule-1156 = text-at("s24") != "paid"
#let rule-1157 = text-at("s24") in ("paid", "overdue",)
#let rule-1158 = text-at("s24") not in ("paid", "overdue",)
#let rule-1159 = text-at("s24") == ""
#let rule-1160 = text-at("s24") in ("paid",)
#let rule-1161 = present("n24")
#let rule-1162 = number-at("n24") == 5
#let rule-1163 = number-at("n24") != 5
#let rule-1164 = above(number-at("n24"), 5)
#let rule-1165 = at-least(number-at("n24"), 5)
#let rule-1166 = below(number-at("n24"), 5)
#let rule-1167 = at-most(number-at("n24"), 5)
#let rule-1168 = number-at("n24") == 0
#let rule-1169 = above(number-at("n24"), -1)
#let rule-1170 = below(number-at("n24"), 0.000001)
#let rule-1171 = at-least(number-at("n24"), 1000)
#let rule-1172 = below(number-at("n24"), 5.5)
#let rule-1173 = present("d24")
#let rule-1174 = date-at("d24") == "2026-10-14"
#let rule-1175 = date-at("d24") != "2026-10-14"
#let rule-1176 = below(date-at("d24"), "2026-10-15")
#let rule-1177 = above(date-at("d24"), "2026-10-13")
#let rule-1178 = at-most(date-at("d24"), "2026-10-14")
#let rule-1179 = at-least(date-at("d24"), "2026-10-14")
#let rule-1180 = below(date-at("d24"), "2024-03-01")
#let rule-1181 = present("b24")
#let rule-1182 = not present("b24")
#let rule-1183 = value-at("b24") == true
#let rule-1184 = value-at("b24") == false
#let rule-1185 = present("as24")
#let rule-1186 = includes(value-at("as24"), "paid")
#let rule-1187 = not includes(value-at("as24"), "paid")
#let rule-1188 = includes(value-at("an24"), 2)
#let rule-1189 = not includes(value-at("an24"), 2)
#let rule-1190 = includes(value-at("an24"), 1)
#let rule-1191 = includes(value-at("ad24"), "2026-10-14", read: date-of)
#let rule-1192 = not includes(value-at("ad24"), "2026-10-14", read: date-of)
#let rule-1193 = same(text-at("s24"), text-at("s17"))
#let rule-1194 = not same(text-at("s24"), text-at("s0"))
#let rule-1195 = above(number-at("n24"), number-at("n7"))
#let rule-1196 = same(number-at("n24"), number-at("n24"))
#let rule-1197 = at-most(date-at("d24"), date-at("d21"))
#let rule-1198 = includes(value-at("as24"), text-at("s17"))
#let rule-1199 = above(number-at("n24"), 5) or (present("s24") and value-at("b24") == true)
#let rule-1200 = present("n24") and (below(number-at("n24"), 0) or above(number-at("n24"), 100))
#let rule-1201 = present("s25")
#let rule-1202 = not present("s25")
#let rule-1203 = text-at("s25") == "paid"
#let rule-1204 = text-at("s25") != "paid"
#let rule-1205 = text-at("s25") in ("paid", "overdue",)
#let rule-1206 = text-at("s25") not in ("paid", "overdue",)
#let rule-1207 = text-at("s25") == ""
#let rule-1208 = text-at("s25") in ("paid",)
#let rule-1209 = present("n25")
#let rule-1210 = number-at("n25") == 5
#let rule-1211 = number-at("n25") != 5
#let rule-1212 = above(number-at("n25"), 5)
#let rule-1213 = at-least(number-at("n25"), 5)
#let rule-1214 = below(number-at("n25"), 5)
#let rule-1215 = at-most(number-at("n25"), 5)
#let rule-1216 = number-at("n25") == 0
#let rule-1217 = above(number-at("n25"), -1)
#let rule-1218 = below(number-at("n25"), 0.000001)
#let rule-1219 = at-least(number-at("n25"), 1000)
#let rule-1220 = below(number-at("n25"), 5.5)
#let rule-1221 = present("d25")
#let rule-1222 = date-at("d25") == "2026-10-14"
#let rule-1223 = date-at("d25") != "2026-10-14"
#let rule-1224 = below(date-at("d25"), "2026-10-15")
#let rule-1225 = above(date-at("d25"), "2026-10-13")
#let rule-1226 = at-most(date-at("d25"), "2026-10-14")
#let rule-1227 = at-least(date-at("d25"), "2026-10-14")
#let rule-1228 = below(date-at("d25"), "2024-03-01")
#let rule-1229 = present("b25")
#let rule-1230 = not present("b25")
#let rule-1231 = value-at("b25") == true
#let rule-1232 = value-at("b25") == false
#let rule-1233 = present("as25")
#let rule-1234 = includes(value-at("as25"), "paid")
#let rule-1235 = not includes(value-at("as25"), "paid")
#let rule-1236 = includes(value-at("an25"), 2)
#let rule-1237 = not includes(value-at("an25"), 2)
#let rule-1238 = includes(value-at("an25"), 1)
#let rule-1239 = includes(value-at("ad25"), "2026-10-14", read: date-of)
#let rule-1240 = not includes(value-at("ad25"), "2026-10-14", read: date-of)
#let rule-1241 = same(text-at("s25"), text-at("s17"))
#let rule-1242 = not same(text-at("s25"), text-at("s0"))
#let rule-1243 = above(number-at("n25"), number-at("n7"))
#let rule-1244 = same(number-at("n25"), number-at("n25"))
#let rule-1245 = at-most(date-at("d25"), date-at("d21"))
#let rule-1246 = includes(value-at("as25"), text-at("s17"))
#let rule-1247 = above(number-at("n25"), 5) or (present("s25") and value-at("b25") == true)
#let rule-1248 = present("n25") and (below(number-at("n25"), 0) or above(number-at("n25"), 100))
#let rule-1249 = present("s26")
#let rule-1250 = not present("s26")
#let rule-1251 = text-at("s26") == "paid"
#let rule-1252 = text-at("s26") != "paid"
#let rule-1253 = text-at("s26") in ("paid", "overdue",)
#let rule-1254 = text-at("s26") not in ("paid", "overdue",)
#let rule-1255 = text-at("s26") == ""
#let rule-1256 = text-at("s26") in ("paid",)
#let rule-1257 = present("n26")
#let rule-1258 = number-at("n26") == 5
#let rule-1259 = number-at("n26") != 5
#let rule-1260 = above(number-at("n26"), 5)
#let rule-1261 = at-least(number-at("n26"), 5)
#let rule-1262 = below(number-at("n26"), 5)
#let rule-1263 = at-most(number-at("n26"), 5)
#let rule-1264 = number-at("n26") == 0
#let rule-1265 = above(number-at("n26"), -1)
#let rule-1266 = below(number-at("n26"), 0.000001)
#let rule-1267 = at-least(number-at("n26"), 1000)
#let rule-1268 = below(number-at("n26"), 5.5)
#let rule-1269 = present("d26")
#let rule-1270 = date-at("d26") == "2026-10-14"
#let rule-1271 = date-at("d26") != "2026-10-14"
#let rule-1272 = below(date-at("d26"), "2026-10-15")
#let rule-1273 = above(date-at("d26"), "2026-10-13")
#let rule-1274 = at-most(date-at("d26"), "2026-10-14")
#let rule-1275 = at-least(date-at("d26"), "2026-10-14")
#let rule-1276 = below(date-at("d26"), "2024-03-01")
#let rule-1277 = present("b26")
#let rule-1278 = not present("b26")
#let rule-1279 = value-at("b26") == true
#let rule-1280 = value-at("b26") == false
#let rule-1281 = present("as26")
#let rule-1282 = includes(value-at("as26"), "paid")
#let rule-1283 = not includes(value-at("as26"), "paid")
#let rule-1284 = includes(value-at("an26"), 2)
#let rule-1285 = not includes(value-at("an26"), 2)
#let rule-1286 = includes(value-at("an26"), 1)
#let rule-1287 = includes(value-at("ad26"), "2026-10-14", read: date-of)
#let rule-1288 = not includes(value-at("ad26"), "2026-10-14", read: date-of)
#let rule-1289 = same(text-at("s26"), text-at("s17"))
#let rule-1290 = not same(text-at("s26"), text-at("s0"))
#let rule-1291 = above(number-at("n26"), number-at("n7"))
#let rule-1292 = same(number-at("n26"), number-at("n26"))
#let rule-1293 = at-most(date-at("d26"), date-at("d21"))
#let rule-1294 = includes(value-at("as26"), text-at("s17"))
#let rule-1295 = above(number-at("n26"), 5) or (present("s26") and value-at("b26") == true)
#let rule-1296 = present("n26") and (below(number-at("n26"), 0) or above(number-at("n26"), 100))
#let rule-1297 = present("s27")
#let rule-1298 = not present("s27")
#let rule-1299 = text-at("s27") == "paid"
#let rule-1300 = text-at("s27") != "paid"
#let rule-1301 = text-at("s27") in ("paid", "overdue",)
#let rule-1302 = text-at("s27") not in ("paid", "overdue",)
#let rule-1303 = text-at("s27") == ""
#let rule-1304 = text-at("s27") in ("paid",)
#let rule-1305 = present("n27")
#let rule-1306 = number-at("n27") == 5
#let rule-1307 = number-at("n27") != 5
#let rule-1308 = above(number-at("n27"), 5)
#let rule-1309 = at-least(number-at("n27"), 5)
#let rule-1310 = below(number-at("n27"), 5)
#let rule-1311 = at-most(number-at("n27"), 5)
#let rule-1312 = number-at("n27") == 0
#let rule-1313 = above(number-at("n27"), -1)
#let rule-1314 = below(number-at("n27"), 0.000001)
#let rule-1315 = at-least(number-at("n27"), 1000)
#let rule-1316 = below(number-at("n27"), 5.5)
#let rule-1317 = present("d27")
#let rule-1318 = date-at("d27") == "2026-10-14"
#let rule-1319 = date-at("d27") != "2026-10-14"
#let rule-1320 = below(date-at("d27"), "2026-10-15")
#let rule-1321 = above(date-at("d27"), "2026-10-13")
#let rule-1322 = at-most(date-at("d27"), "2026-10-14")
#let rule-1323 = at-least(date-at("d27"), "2026-10-14")
#let rule-1324 = below(date-at("d27"), "2024-03-01")
#let rule-1325 = present("b27")
#let rule-1326 = not present("b27")
#let rule-1327 = value-at("b27") == true
#let rule-1328 = value-at("b27") == false
#let rule-1329 = present("as27")
#let rule-1330 = includes(value-at("as27"), "paid")
#let rule-1331 = not includes(value-at("as27"), "paid")
#let rule-1332 = includes(value-at("an27"), 2)
#let rule-1333 = not includes(value-at("an27"), 2)
#let rule-1334 = includes(value-at("an27"), 1)
#let rule-1335 = includes(value-at("ad27"), "2026-10-14", read: date-of)
#let rule-1336 = not includes(value-at("ad27"), "2026-10-14", read: date-of)
#let rule-1337 = same(text-at("s27"), text-at("s17"))
#let rule-1338 = not same(text-at("s27"), text-at("s0"))
#let rule-1339 = above(number-at("n27"), number-at("n7"))
#let rule-1340 = same(number-at("n27"), number-at("n27"))
#let rule-1341 = at-most(date-at("d27"), date-at("d21"))
#let rule-1342 = includes(value-at("as27"), text-at("s17"))
#let rule-1343 = above(number-at("n27"), 5) or (present("s27") and value-at("b27") == true)
#let rule-1344 = present("n27") and (below(number-at("n27"), 0) or above(number-at("n27"), 100))
#let rule-1345 = present("s28")
#let rule-1346 = not present("s28")
#let rule-1347 = text-at("s28") == "paid"
#let rule-1348 = text-at("s28") != "paid"
#let rule-1349 = text-at("s28") in ("paid", "overdue",)
#let rule-1350 = text-at("s28") not in ("paid", "overdue",)
#let rule-1351 = text-at("s28") == ""
#let rule-1352 = text-at("s28") in ("paid",)
#let rule-1353 = present("n28")
#let rule-1354 = number-at("n28") == 5
#let rule-1355 = number-at("n28") != 5
#let rule-1356 = above(number-at("n28"), 5)
#let rule-1357 = at-least(number-at("n28"), 5)
#let rule-1358 = below(number-at("n28"), 5)
#let rule-1359 = at-most(number-at("n28"), 5)
#let rule-1360 = number-at("n28") == 0
#let rule-1361 = above(number-at("n28"), -1)
#let rule-1362 = below(number-at("n28"), 0.000001)
#let rule-1363 = at-least(number-at("n28"), 1000)
#let rule-1364 = below(number-at("n28"), 5.5)
#let rule-1365 = present("d28")
#let rule-1366 = date-at("d28") == "2026-10-14"
#let rule-1367 = date-at("d28") != "2026-10-14"
#let rule-1368 = below(date-at("d28"), "2026-10-15")
#let rule-1369 = above(date-at("d28"), "2026-10-13")
#let rule-1370 = at-most(date-at("d28"), "2026-10-14")
#let rule-1371 = at-least(date-at("d28"), "2026-10-14")
#let rule-1372 = below(date-at("d28"), "2024-03-01")
#let rule-1373 = present("b28")
#let rule-1374 = not present("b28")
#let rule-1375 = value-at("b28") == true
#let rule-1376 = value-at("b28") == false
#let rule-1377 = present("as28")
#let rule-1378 = includes(value-at("as28"), "paid")
#let rule-1379 = not includes(value-at("as28"), "paid")
#let rule-1380 = includes(value-at("an28"), 2)
#let rule-1381 = not includes(value-at("an28"), 2)
#let rule-1382 = includes(value-at("an28"), 1)
#let rule-1383 = includes(value-at("ad28"), "2026-10-14", read: date-of)
#let rule-1384 = not includes(value-at("ad28"), "2026-10-14", read: date-of)
#let rule-1385 = same(text-at("s28"), text-at("s17"))
#let rule-1386 = not same(text-at("s28"), text-at("s0"))
#let rule-1387 = above(number-at("n28"), number-at("n7"))
#let rule-1388 = same(number-at("n28"), number-at("n28"))
#let rule-1389 = at-most(date-at("d28"), date-at("d21"))
#let rule-1390 = includes(value-at("as28"), text-at("s17"))
#let rule-1391 = above(number-at("n28"), 5) or (present("s28") and value-at("b28") == true)
#let rule-1392 = present("n28") and (below(number-at("n28"), 0) or above(number-at("n28"), 100))
#let rule-1393 = present("s29")
#let rule-1394 = not present("s29")
#let rule-1395 = text-at("s29") == "paid"
#let rule-1396 = text-at("s29") != "paid"
#let rule-1397 = text-at("s29") in ("paid", "overdue",)
#let rule-1398 = text-at("s29") not in ("paid", "overdue",)
#let rule-1399 = text-at("s29") == ""
#let rule-1400 = text-at("s29") in ("paid",)
#let rule-1401 = present("n29")
#let rule-1402 = number-at("n29") == 5
#let rule-1403 = number-at("n29") != 5
#let rule-1404 = above(number-at("n29"), 5)
#let rule-1405 = at-least(number-at("n29"), 5)
#let rule-1406 = below(number-at("n29"), 5)
#let rule-1407 = at-most(number-at("n29"), 5)
#let rule-1408 = number-at("n29") == 0
#let rule-1409 = above(number-at("n29"), -1)
#let rule-1410 = below(number-at("n29"), 0.000001)
#let rule-1411 = at-least(number-at("n29"), 1000)
#let rule-1412 = below(number-at("n29"), 5.5)
#let rule-1413 = present("d29")
#let rule-1414 = date-at("d29") == "2026-10-14"
#let rule-1415 = date-at("d29") != "2026-10-14"
#let rule-1416 = below(date-at("d29"), "2026-10-15")
#let rule-1417 = above(date-at("d29"), "2026-10-13")
#let rule-1418 = at-most(date-at("d29"), "2026-10-14")
#let rule-1419 = at-least(date-at("d29"), "2026-10-14")
#let rule-1420 = below(date-at("d29"), "2024-03-01")
#let rule-1421 = present("b29")
#let rule-1422 = not present("b29")
#let rule-1423 = value-at("b29") == true
#let rule-1424 = value-at("b29") == false
#let rule-1425 = present("as29")
#let rule-1426 = includes(value-at("as29"), "paid")
#let rule-1427 = not includes(value-at("as29"), "paid")
#let rule-1428 = includes(value-at("an29"), 2)
#let rule-1429 = not includes(value-at("an29"), 2)
#let rule-1430 = includes(value-at("an29"), 1)
#let rule-1431 = includes(value-at("ad29"), "2026-10-14", read: date-of)
#let rule-1432 = not includes(value-at("ad29"), "2026-10-14", read: date-of)
#let rule-1433 = same(text-at("s29"), text-at("s17"))
#let rule-1434 = not same(text-at("s29"), text-at("s0"))
#let rule-1435 = above(number-at("n29"), number-at("n7"))
#let rule-1436 = same(number-at("n29"), number-at("n29"))
#let rule-1437 = at-most(date-at("d29"), date-at("d21"))
#let rule-1438 = includes(value-at("as29"), text-at("s17"))
#let rule-1439 = above(number-at("n29"), 5) or (present("s29") and value-at("b29") == true)
#let rule-1440 = present("n29") and (below(number-at("n29"), 0) or above(number-at("n29"), 100))
#let rule-1441 = present("s30")
#let rule-1442 = not present("s30")
#let rule-1443 = text-at("s30") == "paid"
#let rule-1444 = text-at("s30") != "paid"
#let rule-1445 = text-at("s30") in ("paid", "overdue",)
#let rule-1446 = text-at("s30") not in ("paid", "overdue",)
#let rule-1447 = text-at("s30") == ""
#let rule-1448 = text-at("s30") in ("paid",)
#let rule-1449 = present("n30")
#let rule-1450 = number-at("n30") == 5
#let rule-1451 = number-at("n30") != 5
#let rule-1452 = above(number-at("n30"), 5)
#let rule-1453 = at-least(number-at("n30"), 5)
#let rule-1454 = below(number-at("n30"), 5)
#let rule-1455 = at-most(number-at("n30"), 5)
#let rule-1456 = number-at("n30") == 0
#let rule-1457 = above(number-at("n30"), -1)
#let rule-1458 = below(number-at("n30"), 0.000001)
#let rule-1459 = at-least(number-at("n30"), 1000)
#let rule-1460 = below(number-at("n30"), 5.5)
#let rule-1461 = present("d30")
#let rule-1462 = date-at("d30") == "2026-10-14"
#let rule-1463 = date-at("d30") != "2026-10-14"
#let rule-1464 = below(date-at("d30"), "2026-10-15")
#let rule-1465 = above(date-at("d30"), "2026-10-13")
#let rule-1466 = at-most(date-at("d30"), "2026-10-14")
#let rule-1467 = at-least(date-at("d30"), "2026-10-14")
#let rule-1468 = below(date-at("d30"), "2024-03-01")
#let rule-1469 = present("b30")
#let rule-1470 = not present("b30")
#let rule-1471 = value-at("b30") == true
#let rule-1472 = value-at("b30") == false
#let rule-1473 = present("as30")
#let rule-1474 = includes(value-at("as30"), "paid")
#let rule-1475 = not includes(value-at("as30"), "paid")
#let rule-1476 = includes(value-at("an30"), 2)
#let rule-1477 = not includes(value-at("an30"), 2)
#let rule-1478 = includes(value-at("an30"), 1)
#let rule-1479 = includes(value-at("ad30"), "2026-10-14", read: date-of)
#let rule-1480 = not includes(value-at("ad30"), "2026-10-14", read: date-of)
#let rule-1481 = same(text-at("s30"), text-at("s17"))
#let rule-1482 = not same(text-at("s30"), text-at("s0"))
#let rule-1483 = above(number-at("n30"), number-at("n7"))
#let rule-1484 = same(number-at("n30"), number-at("n30"))
#let rule-1485 = at-most(date-at("d30"), date-at("d21"))
#let rule-1486 = includes(value-at("as30"), text-at("s17"))
#let rule-1487 = above(number-at("n30"), 5) or (present("s30") and value-at("b30") == true)
#let rule-1488 = present("n30") and (below(number-at("n30"), 0) or above(number-at("n30"), 100))
#let rule-1489 = present("s31")
#let rule-1490 = not present("s31")
#let rule-1491 = text-at("s31") == "paid"
#let rule-1492 = text-at("s31") != "paid"
#let rule-1493 = text-at("s31") in ("paid", "overdue",)
#let rule-1494 = text-at("s31") not in ("paid", "overdue",)
#let rule-1495 = text-at("s31") == ""
#let rule-1496 = text-at("s31") in ("paid",)
#let rule-1497 = present("n31")
#let rule-1498 = number-at("n31") == 5
#let rule-1499 = number-at("n31") != 5
#let rule-1500 = above(number-at("n31"), 5)
#let rule-1501 = at-least(number-at("n31"), 5)
#let rule-1502 = below(number-at("n31"), 5)
#let rule-1503 = at-most(number-at("n31"), 5)
#let rule-1504 = number-at("n31") == 0
#let rule-1505 = above(number-at("n31"), -1)
#let rule-1506 = below(number-at("n31"), 0.000001)
#let rule-1507 = at-least(number-at("n31"), 1000)
#let rule-1508 = below(number-at("n31"), 5.5)
#let rule-1509 = present("d31")
#let rule-1510 = date-at("d31") == "2026-10-14"
#let rule-1511 = date-at("d31") != "2026-10-14"
#let rule-1512 = below(date-at("d31"), "2026-10-15")
#let rule-1513 = above(date-at("d31"), "2026-10-13")
#let rule-1514 = at-most(date-at("d31"), "2026-10-14")
#let rule-1515 = at-least(date-at("d31"), "2026-10-14")
#let rule-1516 = below(date-at("d31"), "2024-03-01")
#let rule-1517 = present("b31")
#let rule-1518 = not present("b31")
#let rule-1519 = value-at("b31") == true
#let rule-1520 = value-at("b31") == false
#let rule-1521 = present("as31")
#let rule-1522 = includes(value-at("as31"), "paid")
#let rule-1523 = not includes(value-at("as31"), "paid")
#let rule-1524 = includes(value-at("an31"), 2)
#let rule-1525 = not includes(value-at("an31"), 2)
#let rule-1526 = includes(value-at("an31"), 1)
#let rule-1527 = includes(value-at("ad31"), "2026-10-14", read: date-of)
#let rule-1528 = not includes(value-at("ad31"), "2026-10-14", read: date-of)
#let rule-1529 = same(text-at("s31"), text-at("s17"))
#let rule-1530 = not same(text-at("s31"), text-at("s0"))
#let rule-1531 = above(number-at("n31"), number-at("n7"))
#let rule-1532 = same(number-at("n31"), number-at("n31"))
#let rule-1533 = at-most(date-at("d31"), date-at("d21"))
#let rule-1534 = includes(value-at("as31"), text-at("s17"))
#let rule-1535 = above(number-at("n31"), 5) or (present("s31") and value-at("b31") == true)
#let rule-1536 = present("n31") and (below(number-at("n31"), 0) or above(number-at("n31"), 100))
#let rule-1537 = present("s32")
#let rule-1538 = not present("s32")
#let rule-1539 = text-at("s32") == "paid"
#let rule-1540 = text-at("s32") != "paid"
#let rule-1541 = text-at("s32") in ("paid", "overdue",)
#let rule-1542 = text-at("s32") not in ("paid", "overdue",)
#let rule-1543 = text-at("s32") == ""
#let rule-1544 = text-at("s32") in ("paid",)
#let rule-1545 = present("n32")
#let rule-1546 = number-at("n32") == 5
#let rule-1547 = number-at("n32") != 5
#let rule-1548 = above(number-at("n32"), 5)
#let rule-1549 = at-least(number-at("n32"), 5)
#let rule-1550 = below(number-at("n32"), 5)
#let rule-1551 = at-most(number-at("n32"), 5)
#let rule-1552 = number-at("n32") == 0
#let rule-1553 = above(number-at("n32"), -1)
#let rule-1554 = below(number-at("n32"), 0.000001)
#let rule-1555 = at-least(number-at("n32"), 1000)
#let rule-1556 = below(number-at("n32"), 5.5)
#let rule-1557 = present("d32")
#let rule-1558 = date-at("d32") == "2026-10-14"
#let rule-1559 = date-at("d32") != "2026-10-14"
#let rule-1560 = below(date-at("d32"), "2026-10-15")
#let rule-1561 = above(date-at("d32"), "2026-10-13")
#let rule-1562 = at-most(date-at("d32"), "2026-10-14")
#let rule-1563 = at-least(date-at("d32"), "2026-10-14")
#let rule-1564 = below(date-at("d32"), "2024-03-01")
#let rule-1565 = present("b32")
#let rule-1566 = not present("b32")
#let rule-1567 = value-at("b32") == true
#let rule-1568 = value-at("b32") == false
#let rule-1569 = present("as32")
#let rule-1570 = includes(value-at("as32"), "paid")
#let rule-1571 = not includes(value-at("as32"), "paid")
#let rule-1572 = includes(value-at("an32"), 2)
#let rule-1573 = not includes(value-at("an32"), 2)
#let rule-1574 = includes(value-at("an32"), 1)
#let rule-1575 = includes(value-at("ad32"), "2026-10-14", read: date-of)
#let rule-1576 = not includes(value-at("ad32"), "2026-10-14", read: date-of)
#let rule-1577 = same(text-at("s32"), text-at("s17"))
#let rule-1578 = not same(text-at("s32"), text-at("s0"))
#let rule-1579 = above(number-at("n32"), number-at("n7"))
#let rule-1580 = same(number-at("n32"), number-at("n32"))
#let rule-1581 = at-most(date-at("d32"), date-at("d21"))
#let rule-1582 = includes(value-at("as32"), text-at("s17"))
#let rule-1583 = above(number-at("n32"), 5) or (present("s32") and value-at("b32") == true)
#let rule-1584 = present("n32") and (below(number-at("n32"), 0) or above(number-at("n32"), 100))
#let rule-1585 = present("s33")
#let rule-1586 = not present("s33")
#let rule-1587 = text-at("s33") == "paid"
#let rule-1588 = text-at("s33") != "paid"
#let rule-1589 = text-at("s33") in ("paid", "overdue",)
#let rule-1590 = text-at("s33") not in ("paid", "overdue",)
#let rule-1591 = text-at("s33") == ""
#let rule-1592 = text-at("s33") in ("paid",)
#let rule-1593 = present("n33")
#let rule-1594 = number-at("n33") == 5
#let rule-1595 = number-at("n33") != 5
#let rule-1596 = above(number-at("n33"), 5)
#let rule-1597 = at-least(number-at("n33"), 5)
#let rule-1598 = below(number-at("n33"), 5)
#let rule-1599 = at-most(number-at("n33"), 5)
#let rule-1600 = number-at("n33") == 0
#let rule-1601 = above(number-at("n33"), -1)
#let rule-1602 = below(number-at("n33"), 0.000001)
#let rule-1603 = at-least(number-at("n33"), 1000)
#let rule-1604 = below(number-at("n33"), 5.5)
#let rule-1605 = present("d33")
#let rule-1606 = date-at("d33") == "2026-10-14"
#let rule-1607 = date-at("d33") != "2026-10-14"
#let rule-1608 = below(date-at("d33"), "2026-10-15")
#let rule-1609 = above(date-at("d33"), "2026-10-13")
#let rule-1610 = at-most(date-at("d33"), "2026-10-14")
#let rule-1611 = at-least(date-at("d33"), "2026-10-14")
#let rule-1612 = below(date-at("d33"), "2024-03-01")
#let rule-1613 = present("b33")
#let rule-1614 = not present("b33")
#let rule-1615 = value-at("b33") == true
#let rule-1616 = value-at("b33") == false
#let rule-1617 = present("as33")
#let rule-1618 = includes(value-at("as33"), "paid")
#let rule-1619 = not includes(value-at("as33"), "paid")
#let rule-1620 = includes(value-at("an33"), 2)
#let rule-1621 = not includes(value-at("an33"), 2)
#let rule-1622 = includes(value-at("an33"), 1)
#let rule-1623 = includes(value-at("ad33"), "2026-10-14", read: date-of)
#let rule-1624 = not includes(value-at("ad33"), "2026-10-14", read: date-of)
#let rule-1625 = same(text-at("s33"), text-at("s17"))
#let rule-1626 = not same(text-at("s33"), text-at("s0"))
#let rule-1627 = above(number-at("n33"), number-at("n7"))
#let rule-1628 = same(number-at("n33"), number-at("n33"))
#let rule-1629 = at-most(date-at("d33"), date-at("d21"))
#let rule-1630 = includes(value-at("as33"), text-at("s17"))
#let rule-1631 = above(number-at("n33"), 5) or (present("s33") and value-at("b33") == true)
#let rule-1632 = present("n33") and (below(number-at("n33"), 0) or above(number-at("n33"), 100))
#let rule-1633 = present("s34")
#let rule-1634 = not present("s34")
#let rule-1635 = text-at("s34") == "paid"
#let rule-1636 = text-at("s34") != "paid"
#let rule-1637 = text-at("s34") in ("paid", "overdue",)
#let rule-1638 = text-at("s34") not in ("paid", "overdue",)
#let rule-1639 = text-at("s34") == ""
#let rule-1640 = text-at("s34") in ("paid",)
#let rule-1641 = present("n34")
#let rule-1642 = number-at("n34") == 5
#let rule-1643 = number-at("n34") != 5
#let rule-1644 = above(number-at("n34"), 5)
#let rule-1645 = at-least(number-at("n34"), 5)
#let rule-1646 = below(number-at("n34"), 5)
#let rule-1647 = at-most(number-at("n34"), 5)
#let rule-1648 = number-at("n34") == 0
#let rule-1649 = above(number-at("n34"), -1)
#let rule-1650 = below(number-at("n34"), 0.000001)
#let rule-1651 = at-least(number-at("n34"), 1000)
#let rule-1652 = below(number-at("n34"), 5.5)
#let rule-1653 = present("d34")
#let rule-1654 = date-at("d34") == "2026-10-14"
#let rule-1655 = date-at("d34") != "2026-10-14"
#let rule-1656 = below(date-at("d34"), "2026-10-15")
#let rule-1657 = above(date-at("d34"), "2026-10-13")
#let rule-1658 = at-most(date-at("d34"), "2026-10-14")
#let rule-1659 = at-least(date-at("d34"), "2026-10-14")
#let rule-1660 = below(date-at("d34"), "2024-03-01")
#let rule-1661 = present("b34")
#let rule-1662 = not present("b34")
#let rule-1663 = value-at("b34") == true
#let rule-1664 = value-at("b34") == false
#let rule-1665 = present("as34")
#let rule-1666 = includes(value-at("as34"), "paid")
#let rule-1667 = not includes(value-at("as34"), "paid")
#let rule-1668 = includes(value-at("an34"), 2)
#let rule-1669 = not includes(value-at("an34"), 2)
#let rule-1670 = includes(value-at("an34"), 1)
#let rule-1671 = includes(value-at("ad34"), "2026-10-14", read: date-of)
#let rule-1672 = not includes(value-at("ad34"), "2026-10-14", read: date-of)
#let rule-1673 = same(text-at("s34"), text-at("s17"))
#let rule-1674 = not same(text-at("s34"), text-at("s0"))
#let rule-1675 = above(number-at("n34"), number-at("n7"))
#let rule-1676 = same(number-at("n34"), number-at("n34"))
#let rule-1677 = at-most(date-at("d34"), date-at("d21"))
#let rule-1678 = includes(value-at("as34"), text-at("s17"))
#let rule-1679 = above(number-at("n34"), 5) or (present("s34") and value-at("b34") == true)
#let rule-1680 = present("n34") and (below(number-at("n34"), 0) or above(number-at("n34"), 100))
#let rule-1681 = false
#let rule-1682 = true
#let rule-1683 = false
#let rule-1684 = true
#let rule-1685 = false
#let rule-1686 = true
#let rule-1687 = false
#let rule-1688 = true
#let rule-1689 = false
#let rule-1690 = present("s17") and true
#let rule-1691 = false or number-at("n7") == 5
#let rule-1692(item) = at-least(number-at("amount", from: item), 5)
#let rule-1693(item, number) = number == 1
#let rule-1694(item) = above(number-at(none, from: item), 2)
#let rule-1695(item) = text-at(none, from: item) != "paid"
#set page(paper: "a4", margin: (top: 15mm, right: 15mm, bottom: 15mm, left: 15mm), fill: rgb("#ffffff"))

#if rule-1 [C1]

#if rule-2 [C2]

#if rule-3 [C3]

#if rule-4 [C4]

#if rule-5 [C5]

#if rule-6 [C6]

#if rule-7 [C7]

#if rule-8 [C8]

#if rule-9 [C9]

#if rule-10 [C10]

#if rule-11 [C11]

#if rule-12 [C12]

#if rule-13 [C13]

#if rule-14 [C14]

#if rule-15 [C15]

#if rule-16 [C16]

#if rule-17 [C17]

#if rule-18 [C18]

#if rule-19 [C19]

#if rule-20 [C20]

#if rule-21 [C21]

#if rule-22 [C22]

#if rule-23 [C23]

#if rule-24 [C24]

#if rule-25 [C25]

#if rule-26 [C26]

#if rule-27 [C27]

#if rule-28 [C28]

#if rule-29 [C29]

#if rule-30 [C30]

#if rule-31 [C31]

#if rule-32 [C32]

#if rule-33 [C33]

#if rule-34 [C34]

#if rule-35 [C35]

#if rule-36 [C36]

#if rule-37 [C37]

#if rule-38 [C38]

#if rule-39 [C39]

#if rule-40 [C40]

#if rule-41 [C41]

#if rule-42 [C42]

#if rule-43 [C43]

#if rule-44 [C44]

#if rule-45 [C45]

#if rule-46 [C46]

#if rule-47 [C47]

#if rule-48 [C48]

#if rule-49 [C49]

#if rule-50 [C50]

#if rule-51 [C51]

#if rule-52 [C52]

#if rule-53 [C53]

#if rule-54 [C54]

#if rule-55 [C55]

#if rule-56 [C56]

#if rule-57 [C57]

#if rule-58 [C58]

#if rule-59 [C59]

#if rule-60 [C60]

#when(not rule-61, hide: true)[C61] #when(not rule-62, hide: true)[C62] #when(not rule-63, hide: true)[C63] #when(not rule-64, hide: true)[C64] #when(not rule-65, hide: true)[C65] #when(not rule-66, hide: true)[C66] #when(not rule-67, hide: true)[C67] #when(not rule-68, hide: true)[C68] #when(not rule-69, hide: true)[C69] #when(not rule-70, hide: true)[C70] #when(not rule-71, hide: true)[C71] #when(not rule-72, hide: true)[C72]

#when(not rule-73, hide: true)[C73] #when(not rule-74, hide: true)[C74] #when(not rule-75, hide: true)[C75] #when(not rule-76, hide: true)[C76] #when(not rule-77, hide: true)[C77] #when(not rule-78, hide: true)[C78] #when(not rule-79, hide: true)[C79] #when(not rule-80, hide: true)[C80] #when(not rule-81, hide: true)[C81] #when(not rule-82, hide: true)[C82] #when(not rule-83, hide: true)[C83] #when(not rule-84, hide: true)[C84]

#when(not rule-85, hide: true)[C85] #when(not rule-86, hide: true)[C86] #when(not rule-87, hide: true)[C87] #when(not rule-88, hide: true)[C88] #when(not rule-89, hide: true)[C89] #when(not rule-90, hide: true)[C90] #when(not rule-91, hide: true)[C91] #when(not rule-92, hide: true)[C92] #when(not rule-93, hide: true)[C93] #when(not rule-94, hide: true)[C94] #when(not rule-95, hide: true)[C95] #when(not rule-96, hide: true)[C96]

#when(not rule-97, hide: true)[C97] #when(not rule-98, hide: true)[C98] #when(not rule-99, hide: true)[C99] #when(not rule-100, hide: true)[C100] #when(not rule-101, hide: true)[C101] #when(not rule-102, hide: true)[C102] #when(not rule-103, hide: true)[C103] #when(not rule-104, hide: true)[C104] #when(not rule-105, hide: true)[C105] #when(not rule-106, hide: true)[C106] #when(not rule-107, hide: true)[C107] #when(not rule-108, hide: true)[C108]

#when(not rule-109, hide: true)[C109] #when(not rule-110, hide: true)[C110] #when(not rule-111, hide: true)[C111] #when(not rule-112, hide: true)[C112] #when(not rule-113, hide: true)[C113] #when(not rule-114, hide: true)[C114] #when(not rule-115, hide: true)[C115] #when(not rule-116, hide: true)[C116] #when(not rule-117, hide: true)[C117] #when(not rule-118, hide: true)[C118] #when(not rule-119, hide: true)[C119] #when(not rule-120, hide: true)[C120]

#when(not rule-121, hide: true)[C121] #when(not rule-122, hide: true)[C122] #when(not rule-123, hide: true)[C123] #when(not rule-124, hide: true)[C124] #when(not rule-125, hide: true)[C125] #when(not rule-126, hide: true)[C126] #when(not rule-127, hide: true)[C127] #when(not rule-128, hide: true)[C128] #when(not rule-129, hide: true)[C129] #when(not rule-130, hide: true)[C130] #when(not rule-131, hide: true)[C131] #when(not rule-132, hide: true)[C132]

#when(not rule-133, hide: true)[C133] #when(not rule-134, hide: true)[C134] #when(not rule-135, hide: true)[C135] #when(not rule-136, hide: true)[C136] #when(not rule-137, hide: true)[C137] #when(not rule-138, hide: true)[C138] #when(not rule-139, hide: true)[C139] #when(not rule-140, hide: true)[C140] #when(not rule-141, hide: true)[C141] #when(not rule-142, hide: true)[C142] #when(not rule-143, hide: true)[C143] #when(not rule-144, hide: true)[C144]

#when(not rule-145, hide: true)[C145] #when(not rule-146, hide: true)[C146] #when(not rule-147, hide: true)[C147] #when(not rule-148, hide: true)[C148] #when(not rule-149, hide: true)[C149] #when(not rule-150, hide: true)[C150] #when(not rule-151, hide: true)[C151] #when(not rule-152, hide: true)[C152] #when(not rule-153, hide: true)[C153] #when(not rule-154, hide: true)[C154] #when(not rule-155, hide: true)[C155] #when(not rule-156, hide: true)[C156]

#when(not rule-157, hide: true)[C157] #when(not rule-158, hide: true)[C158] #when(not rule-159, hide: true)[C159] #when(not rule-160, hide: true)[C160] #when(not rule-161, hide: true)[C161] #when(not rule-162, hide: true)[C162] #when(not rule-163, hide: true)[C163] #when(not rule-164, hide: true)[C164] #when(not rule-165, hide: true)[C165] #when(not rule-166, hide: true)[C166] #when(not rule-167, hide: true)[C167] #when(not rule-168, hide: true)[C168]

#when(not rule-169, hide: true)[C169] #when(not rule-170, hide: true)[C170] #when(not rule-171, hide: true)[C171] #when(not rule-172, hide: true)[C172] #when(not rule-173, hide: true)[C173] #when(not rule-174, hide: true)[C174] #when(not rule-175, hide: true)[C175] #when(not rule-176, hide: true)[C176] #when(not rule-177, hide: true)[C177] #when(not rule-178, hide: true)[C178] #when(not rule-179, hide: true)[C179] #when(not rule-180, hide: true)[C180]

#when(not rule-181, hide: true)[C181] #when(not rule-182, hide: true)[C182] #when(not rule-183, hide: true)[C183] #when(not rule-184, hide: true)[C184] #when(not rule-185, hide: true)[C185] #when(not rule-186, hide: true)[C186] #when(not rule-187, hide: true)[C187] #when(not rule-188, hide: true)[C188] #when(not rule-189, hide: true)[C189] #when(not rule-190, hide: true)[C190] #when(not rule-191, hide: true)[C191] #when(not rule-192, hide: true)[C192]

#when(not rule-193, hide: true)[C193] #when(not rule-194, hide: true)[C194] #when(not rule-195, hide: true)[C195] #when(not rule-196, hide: true)[C196] #when(not rule-197, hide: true)[C197] #when(not rule-198, hide: true)[C198] #when(not rule-199, hide: true)[C199] #when(not rule-200, hide: true)[C200] #when(not rule-201, hide: true)[C201] #when(not rule-202, hide: true)[C202] #when(not rule-203, hide: true)[C203] #when(not rule-204, hide: true)[C204]

#when(not rule-205, hide: true)[C205] #when(not rule-206, hide: true)[C206] #when(not rule-207, hide: true)[C207] #when(not rule-208, hide: true)[C208] #when(not rule-209, hide: true)[C209] #when(not rule-210, hide: true)[C210] #when(not rule-211, hide: true)[C211] #when(not rule-212, hide: true)[C212] #when(not rule-213, hide: true)[C213] #when(not rule-214, hide: true)[C214] #when(not rule-215, hide: true)[C215] #when(not rule-216, hide: true)[C216]

#when(not rule-217, hide: true)[C217] #when(not rule-218, hide: true)[C218] #when(not rule-219, hide: true)[C219] #when(not rule-220, hide: true)[C220] #when(not rule-221, hide: true)[C221] #when(not rule-222, hide: true)[C222] #when(not rule-223, hide: true)[C223] #when(not rule-224, hide: true)[C224] #when(not rule-225, hide: true)[C225] #when(not rule-226, hide: true)[C226] #when(not rule-227, hide: true)[C227] #when(not rule-228, hide: true)[C228]

#when(not rule-229, hide: true)[C229] #when(not rule-230, hide: true)[C230] #when(not rule-231, hide: true)[C231] #when(not rule-232, hide: true)[C232] #when(not rule-233, hide: true)[C233] #when(not rule-234, hide: true)[C234] #when(not rule-235, hide: true)[C235] #when(not rule-236, hide: true)[C236] #when(not rule-237, hide: true)[C237] #when(not rule-238, hide: true)[C238] #when(not rule-239, hide: true)[C239] #when(not rule-240, hide: true)[C240]

#when(not rule-241, hide: true)[C241] #when(not rule-242, hide: true)[C242] #when(not rule-243, hide: true)[C243] #when(not rule-244, hide: true)[C244] #when(not rule-245, hide: true)[C245] #when(not rule-246, hide: true)[C246] #when(not rule-247, hide: true)[C247] #when(not rule-248, hide: true)[C248] #when(not rule-249, hide: true)[C249] #when(not rule-250, hide: true)[C250] #when(not rule-251, hide: true)[C251] #when(not rule-252, hide: true)[C252]

#when(not rule-253, hide: true)[C253] #when(not rule-254, hide: true)[C254] #when(not rule-255, hide: true)[C255] #when(not rule-256, hide: true)[C256] #when(not rule-257, hide: true)[C257] #when(not rule-258, hide: true)[C258] #when(not rule-259, hide: true)[C259] #when(not rule-260, hide: true)[C260] #when(not rule-261, hide: true)[C261] #when(not rule-262, hide: true)[C262] #when(not rule-263, hide: true)[C263] #when(not rule-264, hide: true)[C264]

#when(not rule-265, hide: true)[C265] #when(not rule-266, hide: true)[C266] #when(not rule-267, hide: true)[C267] #when(not rule-268, hide: true)[C268] #when(not rule-269, hide: true)[C269] #when(not rule-270, hide: true)[C270] #when(not rule-271, hide: true)[C271] #when(not rule-272, hide: true)[C272] #when(not rule-273, hide: true)[C273] #when(not rule-274, hide: true)[C274] #when(not rule-275, hide: true)[C275] #when(not rule-276, hide: true)[C276]

#when(not rule-277, hide: true)[C277] #when(not rule-278, hide: true)[C278] #when(not rule-279, hide: true)[C279] #when(not rule-280, hide: true)[C280] #when(not rule-281, hide: true)[C281] #when(not rule-282, hide: true)[C282] #when(not rule-283, hide: true)[C283] #when(not rule-284, hide: true)[C284] #when(not rule-285, hide: true)[C285] #when(not rule-286, hide: true)[C286] #when(not rule-287, hide: true)[C287] #when(not rule-288, hide: true)[C288]

#when(not rule-289, hide: true)[C289] #when(not rule-290, hide: true)[C290] #when(not rule-291, hide: true)[C291] #when(not rule-292, hide: true)[C292] #when(not rule-293, hide: true)[C293] #when(not rule-294, hide: true)[C294] #when(not rule-295, hide: true)[C295] #when(not rule-296, hide: true)[C296] #when(not rule-297, hide: true)[C297] #when(not rule-298, hide: true)[C298] #when(not rule-299, hide: true)[C299] #when(not rule-300, hide: true)[C300]

#when(not rule-301, hide: true)[C301] #when(not rule-302, hide: true)[C302] #when(not rule-303, hide: true)[C303] #when(not rule-304, hide: true)[C304] #when(not rule-305, hide: true)[C305] #when(not rule-306, hide: true)[C306] #when(not rule-307, hide: true)[C307] #when(not rule-308, hide: true)[C308] #when(not rule-309, hide: true)[C309] #when(not rule-310, hide: true)[C310] #when(not rule-311, hide: true)[C311] #when(not rule-312, hide: true)[C312]

#when(not rule-313, hide: true)[C313] #when(not rule-314, hide: true)[C314] #when(not rule-315, hide: true)[C315] #when(not rule-316, hide: true)[C316] #when(not rule-317, hide: true)[C317] #when(not rule-318, hide: true)[C318] #when(not rule-319, hide: true)[C319] #when(not rule-320, hide: true)[C320] #when(not rule-321, hide: true)[C321] #when(not rule-322, hide: true)[C322] #when(not rule-323, hide: true)[C323] #when(not rule-324, hide: true)[C324]

#when(not rule-325, hide: true)[C325] #when(not rule-326, hide: true)[C326] #when(not rule-327, hide: true)[C327] #when(not rule-328, hide: true)[C328] #when(not rule-329, hide: true)[C329] #when(not rule-330, hide: true)[C330] #when(not rule-331, hide: true)[C331] #when(not rule-332, hide: true)[C332] #when(not rule-333, hide: true)[C333] #when(not rule-334, hide: true)[C334] #when(not rule-335, hide: true)[C335] #when(not rule-336, hide: true)[C336]

#when(not rule-337, hide: true)[C337] #when(not rule-338, hide: true)[C338] #when(not rule-339, hide: true)[C339] #when(not rule-340, hide: true)[C340] #when(not rule-341, hide: true)[C341] #when(not rule-342, hide: true)[C342] #when(not rule-343, hide: true)[C343] #when(not rule-344, hide: true)[C344] #when(not rule-345, hide: true)[C345] #when(not rule-346, hide: true)[C346] #when(not rule-347, hide: true)[C347] #when(not rule-348, hide: true)[C348]

#when(not rule-349, hide: true)[C349] #when(not rule-350, hide: true)[C350] #when(not rule-351, hide: true)[C351] #when(not rule-352, hide: true)[C352] #when(not rule-353, hide: true)[C353] #when(not rule-354, hide: true)[C354] #when(not rule-355, hide: true)[C355] #when(not rule-356, hide: true)[C356] #when(not rule-357, hide: true)[C357] #when(not rule-358, hide: true)[C358] #when(not rule-359, hide: true)[C359] #when(not rule-360, hide: true)[C360]

#when(not rule-361, hide: true)[C361] #when(not rule-362, hide: true)[C362] #when(not rule-363, hide: true)[C363] #when(not rule-364, hide: true)[C364] #when(not rule-365, hide: true)[C365] #when(not rule-366, hide: true)[C366] #when(not rule-367, hide: true)[C367] #when(not rule-368, hide: true)[C368] #when(not rule-369, hide: true)[C369] #when(not rule-370, hide: true)[C370] #when(not rule-371, hide: true)[C371] #when(not rule-372, hide: true)[C372]

#when(not rule-373, hide: true)[C373] #when(not rule-374, hide: true)[C374] #when(not rule-375, hide: true)[C375] #when(not rule-376, hide: true)[C376] #when(not rule-377, hide: true)[C377] #when(not rule-378, hide: true)[C378] #when(not rule-379, hide: true)[C379] #when(not rule-380, hide: true)[C380] #when(not rule-381, hide: true)[C381] #when(not rule-382, hide: true)[C382] #when(not rule-383, hide: true)[C383] #when(not rule-384, hide: true)[C384]

#when(not rule-385, hide: true)[C385] #when(not rule-386, hide: true)[C386] #when(not rule-387, hide: true)[C387] #when(not rule-388, hide: true)[C388] #when(not rule-389, hide: true)[C389] #when(not rule-390, hide: true)[C390] #when(not rule-391, hide: true)[C391] #when(not rule-392, hide: true)[C392] #when(not rule-393, hide: true)[C393] #when(not rule-394, hide: true)[C394] #when(not rule-395, hide: true)[C395] #when(not rule-396, hide: true)[C396]

#when(not rule-397, hide: true)[C397] #when(not rule-398, hide: true)[C398] #when(not rule-399, hide: true)[C399] #when(not rule-400, hide: true)[C400] #when(not rule-401, hide: true)[C401] #when(not rule-402, hide: true)[C402] #when(not rule-403, hide: true)[C403] #when(not rule-404, hide: true)[C404] #when(not rule-405, hide: true)[C405] #when(not rule-406, hide: true)[C406] #when(not rule-407, hide: true)[C407] #when(not rule-408, hide: true)[C408]

#when(not rule-409, hide: true)[C409] #when(not rule-410, hide: true)[C410] #when(not rule-411, hide: true)[C411] #when(not rule-412, hide: true)[C412] #when(not rule-413, hide: true)[C413] #when(not rule-414, hide: true)[C414] #when(not rule-415, hide: true)[C415] #when(not rule-416, hide: true)[C416] #when(not rule-417, hide: true)[C417] #when(not rule-418, hide: true)[C418] #when(not rule-419, hide: true)[C419] #when(not rule-420, hide: true)[C420]

#when(not rule-421, hide: true)[C421] #when(not rule-422, hide: true)[C422] #when(not rule-423, hide: true)[C423] #when(not rule-424, hide: true)[C424] #when(not rule-425, hide: true)[C425] #when(not rule-426, hide: true)[C426] #when(not rule-427, hide: true)[C427] #when(not rule-428, hide: true)[C428] #when(not rule-429, hide: true)[C429] #when(not rule-430, hide: true)[C430] #when(not rule-431, hide: true)[C431] #when(not rule-432, hide: true)[C432]

#when(not rule-433, hide: true)[C433] #when(not rule-434, hide: true)[C434] #when(not rule-435, hide: true)[C435] #when(not rule-436, hide: true)[C436] #when(not rule-437, hide: true)[C437] #when(not rule-438, hide: true)[C438] #when(not rule-439, hide: true)[C439] #when(not rule-440, hide: true)[C440] #when(not rule-441, hide: true)[C441] #when(not rule-442, hide: true)[C442] #when(not rule-443, hide: true)[C443] #when(not rule-444, hide: true)[C444]

#when(not rule-445, hide: true)[C445] #when(not rule-446, hide: true)[C446] #when(not rule-447, hide: true)[C447] #when(not rule-448, hide: true)[C448] #when(not rule-449, hide: true)[C449] #when(not rule-450, hide: true)[C450] #when(not rule-451, hide: true)[C451] #when(not rule-452, hide: true)[C452] #when(not rule-453, hide: true)[C453] #when(not rule-454, hide: true)[C454] #when(not rule-455, hide: true)[C455] #when(not rule-456, hide: true)[C456]

#when(not rule-457, hide: true)[C457] #when(not rule-458, hide: true)[C458] #when(not rule-459, hide: true)[C459] #when(not rule-460, hide: true)[C460] #when(not rule-461, hide: true)[C461] #when(not rule-462, hide: true)[C462] #when(not rule-463, hide: true)[C463] #when(not rule-464, hide: true)[C464] #when(not rule-465, hide: true)[C465] #when(not rule-466, hide: true)[C466] #when(not rule-467, hide: true)[C467] #when(not rule-468, hide: true)[C468]

#when(not rule-469, hide: true)[C469] #when(not rule-470, hide: true)[C470] #when(not rule-471, hide: true)[C471] #when(not rule-472, hide: true)[C472] #when(not rule-473, hide: true)[C473] #when(not rule-474, hide: true)[C474] #when(not rule-475, hide: true)[C475] #when(not rule-476, hide: true)[C476] #when(not rule-477, hide: true)[C477] #when(not rule-478, hide: true)[C478] #when(not rule-479, hide: true)[C479] #when(not rule-480, hide: true)[C480]

#when(not rule-481, hide: true)[C481] #when(not rule-482, hide: true)[C482] #when(not rule-483, hide: true)[C483] #when(not rule-484, hide: true)[C484] #when(not rule-485, hide: true)[C485] #when(not rule-486, hide: true)[C486] #when(not rule-487, hide: true)[C487] #when(not rule-488, hide: true)[C488] #when(not rule-489, hide: true)[C489] #when(not rule-490, hide: true)[C490] #when(not rule-491, hide: true)[C491] #when(not rule-492, hide: true)[C492]

#when(not rule-493, hide: true)[C493] #when(not rule-494, hide: true)[C494] #when(not rule-495, hide: true)[C495] #when(not rule-496, hide: true)[C496] #when(not rule-497, hide: true)[C497] #when(not rule-498, hide: true)[C498] #when(not rule-499, hide: true)[C499] #when(not rule-500, hide: true)[C500] #when(not rule-501, hide: true)[C501] #when(not rule-502, hide: true)[C502] #when(not rule-503, hide: true)[C503] #when(not rule-504, hide: true)[C504]

#when(not rule-505, hide: true)[C505] #when(not rule-506, hide: true)[C506] #when(not rule-507, hide: true)[C507] #when(not rule-508, hide: true)[C508] #when(not rule-509, hide: true)[C509] #when(not rule-510, hide: true)[C510] #when(not rule-511, hide: true)[C511] #when(not rule-512, hide: true)[C512] #when(not rule-513, hide: true)[C513] #when(not rule-514, hide: true)[C514] #when(not rule-515, hide: true)[C515] #when(not rule-516, hide: true)[C516]

#when(not rule-517, hide: true)[C517] #when(not rule-518, hide: true)[C518] #when(not rule-519, hide: true)[C519] #when(not rule-520, hide: true)[C520] #when(not rule-521, hide: true)[C521] #when(not rule-522, hide: true)[C522] #when(not rule-523, hide: true)[C523] #when(not rule-524, hide: true)[C524] #when(not rule-525, hide: true)[C525] #when(not rule-526, hide: true)[C526] #when(not rule-527, hide: true)[C527] #when(not rule-528, hide: true)[C528]

#when(not rule-529, hide: true)[C529] #when(not rule-530, hide: true)[C530] #when(not rule-531, hide: true)[C531] #when(not rule-532, hide: true)[C532] #when(not rule-533, hide: true)[C533] #when(not rule-534, hide: true)[C534] #when(not rule-535, hide: true)[C535] #when(not rule-536, hide: true)[C536] #when(not rule-537, hide: true)[C537] #when(not rule-538, hide: true)[C538] #when(not rule-539, hide: true)[C539] #when(not rule-540, hide: true)[C540]

#when(not rule-541, hide: true)[C541] #when(not rule-542, hide: true)[C542] #when(not rule-543, hide: true)[C543] #when(not rule-544, hide: true)[C544] #when(not rule-545, hide: true)[C545] #when(not rule-546, hide: true)[C546] #when(not rule-547, hide: true)[C547] #when(not rule-548, hide: true)[C548] #when(not rule-549, hide: true)[C549] #when(not rule-550, hide: true)[C550] #when(not rule-551, hide: true)[C551] #when(not rule-552, hide: true)[C552]

#when(not rule-553, hide: true)[C553] #when(not rule-554, hide: true)[C554] #when(not rule-555, hide: true)[C555] #when(not rule-556, hide: true)[C556] #when(not rule-557, hide: true)[C557] #when(not rule-558, hide: true)[C558] #when(not rule-559, hide: true)[C559] #when(not rule-560, hide: true)[C560] #when(not rule-561, hide: true)[C561] #when(not rule-562, hide: true)[C562] #when(not rule-563, hide: true)[C563] #when(not rule-564, hide: true)[C564]

#when(not rule-565, hide: true)[C565] #when(not rule-566, hide: true)[C566] #when(not rule-567, hide: true)[C567] #when(not rule-568, hide: true)[C568] #when(not rule-569, hide: true)[C569] #when(not rule-570, hide: true)[C570] #when(not rule-571, hide: true)[C571] #when(not rule-572, hide: true)[C572] #when(not rule-573, hide: true)[C573] #when(not rule-574, hide: true)[C574] #when(not rule-575, hide: true)[C575] #when(not rule-576, hide: true)[C576]

#when(not rule-577, hide: true)[C577] #when(not rule-578, hide: true)[C578] #when(not rule-579, hide: true)[C579] #when(not rule-580, hide: true)[C580] #when(not rule-581, hide: true)[C581] #when(not rule-582, hide: true)[C582] #when(not rule-583, hide: true)[C583] #when(not rule-584, hide: true)[C584] #when(not rule-585, hide: true)[C585] #when(not rule-586, hide: true)[C586] #when(not rule-587, hide: true)[C587] #when(not rule-588, hide: true)[C588]

#when(not rule-589, hide: true)[C589] #when(not rule-590, hide: true)[C590] #when(not rule-591, hide: true)[C591] #when(not rule-592, hide: true)[C592] #when(not rule-593, hide: true)[C593] #when(not rule-594, hide: true)[C594] #when(not rule-595, hide: true)[C595] #when(not rule-596, hide: true)[C596] #when(not rule-597, hide: true)[C597] #when(not rule-598, hide: true)[C598] #when(not rule-599, hide: true)[C599] #when(not rule-600, hide: true)[C600]

#when(not rule-601, hide: true)[C601] #when(not rule-602, hide: true)[C602] #when(not rule-603, hide: true)[C603] #when(not rule-604, hide: true)[C604] #when(not rule-605, hide: true)[C605] #when(not rule-606, hide: true)[C606] #when(not rule-607, hide: true)[C607] #when(not rule-608, hide: true)[C608] #when(not rule-609, hide: true)[C609] #when(not rule-610, hide: true)[C610] #when(not rule-611, hide: true)[C611] #when(not rule-612, hide: true)[C612]

#when(not rule-613, hide: true)[C613] #when(not rule-614, hide: true)[C614] #when(not rule-615, hide: true)[C615] #when(not rule-616, hide: true)[C616] #when(not rule-617, hide: true)[C617] #when(not rule-618, hide: true)[C618] #when(not rule-619, hide: true)[C619] #when(not rule-620, hide: true)[C620] #when(not rule-621, hide: true)[C621] #when(not rule-622, hide: true)[C622] #when(not rule-623, hide: true)[C623] #when(not rule-624, hide: true)[C624]

#when(not rule-625, hide: true)[C625] #when(not rule-626, hide: true)[C626] #when(not rule-627, hide: true)[C627] #when(not rule-628, hide: true)[C628] #when(not rule-629, hide: true)[C629] #when(not rule-630, hide: true)[C630] #when(not rule-631, hide: true)[C631] #when(not rule-632, hide: true)[C632] #when(not rule-633, hide: true)[C633] #when(not rule-634, hide: true)[C634] #when(not rule-635, hide: true)[C635] #when(not rule-636, hide: true)[C636]

#when(not rule-637, hide: true)[C637] #when(not rule-638, hide: true)[C638] #when(not rule-639, hide: true)[C639] #when(not rule-640, hide: true)[C640] #when(not rule-641, hide: true)[C641] #when(not rule-642, hide: true)[C642] #when(not rule-643, hide: true)[C643] #when(not rule-644, hide: true)[C644] #when(not rule-645, hide: true)[C645] #when(not rule-646, hide: true)[C646] #when(not rule-647, hide: true)[C647] #when(not rule-648, hide: true)[C648]

#when(not rule-649, hide: true)[C649] #when(not rule-650, hide: true)[C650] #when(not rule-651, hide: true)[C651] #when(not rule-652, hide: true)[C652] #when(not rule-653, hide: true)[C653] #when(not rule-654, hide: true)[C654] #when(not rule-655, hide: true)[C655] #when(not rule-656, hide: true)[C656] #when(not rule-657, hide: true)[C657] #when(not rule-658, hide: true)[C658] #when(not rule-659, hide: true)[C659] #when(not rule-660, hide: true)[C660]

#when(not rule-661, hide: true)[C661] #when(not rule-662, hide: true)[C662] #when(not rule-663, hide: true)[C663] #when(not rule-664, hide: true)[C664] #when(not rule-665, hide: true)[C665] #when(not rule-666, hide: true)[C666] #when(not rule-667, hide: true)[C667] #when(not rule-668, hide: true)[C668] #when(not rule-669, hide: true)[C669] #when(not rule-670, hide: true)[C670] #when(not rule-671, hide: true)[C671] #when(not rule-672, hide: true)[C672]

#when(not rule-673, hide: true)[C673] #when(not rule-674, hide: true)[C674] #when(not rule-675, hide: true)[C675] #when(not rule-676, hide: true)[C676] #when(not rule-677, hide: true)[C677] #when(not rule-678, hide: true)[C678] #when(not rule-679, hide: true)[C679] #when(not rule-680, hide: true)[C680] #when(not rule-681, hide: true)[C681] #when(not rule-682, hide: true)[C682] #when(not rule-683, hide: true)[C683] #when(not rule-684, hide: true)[C684]

#when(not rule-685, hide: true)[C685] #when(not rule-686, hide: true)[C686] #when(not rule-687, hide: true)[C687] #when(not rule-688, hide: true)[C688] #when(not rule-689, hide: true)[C689] #when(not rule-690, hide: true)[C690] #when(not rule-691, hide: true)[C691] #when(not rule-692, hide: true)[C692] #when(not rule-693, hide: true)[C693] #when(not rule-694, hide: true)[C694] #when(not rule-695, hide: true)[C695] #when(not rule-696, hide: true)[C696]

#when(not rule-697, hide: true)[C697] #when(not rule-698, hide: true)[C698] #when(not rule-699, hide: true)[C699] #when(not rule-700, hide: true)[C700] #when(not rule-701, hide: true)[C701] #when(not rule-702, hide: true)[C702] #when(not rule-703, hide: true)[C703] #when(not rule-704, hide: true)[C704] #when(not rule-705, hide: true)[C705] #when(not rule-706, hide: true)[C706] #when(not rule-707, hide: true)[C707] #when(not rule-708, hide: true)[C708]

#when(not rule-709, hide: true)[C709] #when(not rule-710, hide: true)[C710] #when(not rule-711, hide: true)[C711] #when(not rule-712, hide: true)[C712] #when(not rule-713, hide: true)[C713] #when(not rule-714, hide: true)[C714] #when(not rule-715, hide: true)[C715] #when(not rule-716, hide: true)[C716] #when(not rule-717, hide: true)[C717] #when(not rule-718, hide: true)[C718] #when(not rule-719, hide: true)[C719] #when(not rule-720, hide: true)[C720]

#when(not rule-721, hide: true)[C721] #when(not rule-722, hide: true)[C722] #when(not rule-723, hide: true)[C723] #when(not rule-724, hide: true)[C724] #when(not rule-725, hide: true)[C725] #when(not rule-726, hide: true)[C726] #when(not rule-727, hide: true)[C727] #when(not rule-728, hide: true)[C728] #when(not rule-729, hide: true)[C729] #when(not rule-730, hide: true)[C730] #when(not rule-731, hide: true)[C731] #when(not rule-732, hide: true)[C732]

#when(not rule-733, hide: true)[C733] #when(not rule-734, hide: true)[C734] #when(not rule-735, hide: true)[C735] #when(not rule-736, hide: true)[C736] #when(not rule-737, hide: true)[C737] #when(not rule-738, hide: true)[C738] #when(not rule-739, hide: true)[C739] #when(not rule-740, hide: true)[C740] #when(not rule-741, hide: true)[C741] #when(not rule-742, hide: true)[C742] #when(not rule-743, hide: true)[C743] #when(not rule-744, hide: true)[C744]

#when(not rule-745, hide: true)[C745] #when(not rule-746, hide: true)[C746] #when(not rule-747, hide: true)[C747] #when(not rule-748, hide: true)[C748] #when(not rule-749, hide: true)[C749] #when(not rule-750, hide: true)[C750] #when(not rule-751, hide: true)[C751] #when(not rule-752, hide: true)[C752] #when(not rule-753, hide: true)[C753] #when(not rule-754, hide: true)[C754] #when(not rule-755, hide: true)[C755] #when(not rule-756, hide: true)[C756]

#when(not rule-757, hide: true)[C757] #when(not rule-758, hide: true)[C758] #when(not rule-759, hide: true)[C759] #when(not rule-760, hide: true)[C760] #when(not rule-761, hide: true)[C761] #when(not rule-762, hide: true)[C762] #when(not rule-763, hide: true)[C763] #when(not rule-764, hide: true)[C764] #when(not rule-765, hide: true)[C765] #when(not rule-766, hide: true)[C766] #when(not rule-767, hide: true)[C767] #when(not rule-768, hide: true)[C768]

#when(not rule-769, hide: true)[C769] #when(not rule-770, hide: true)[C770] #when(not rule-771, hide: true)[C771] #when(not rule-772, hide: true)[C772] #when(not rule-773, hide: true)[C773] #when(not rule-774, hide: true)[C774] #when(not rule-775, hide: true)[C775] #when(not rule-776, hide: true)[C776] #when(not rule-777, hide: true)[C777] #when(not rule-778, hide: true)[C778] #when(not rule-779, hide: true)[C779] #when(not rule-780, hide: true)[C780]

#when(not rule-781, hide: true)[C781] #when(not rule-782, hide: true)[C782] #when(not rule-783, hide: true)[C783] #when(not rule-784, hide: true)[C784] #when(not rule-785, hide: true)[C785] #when(not rule-786, hide: true)[C786] #when(not rule-787, hide: true)[C787] #when(not rule-788, hide: true)[C788] #when(not rule-789, hide: true)[C789] #when(not rule-790, hide: true)[C790] #when(not rule-791, hide: true)[C791] #when(not rule-792, hide: true)[C792]

#when(not rule-793, hide: true)[C793] #when(not rule-794, hide: true)[C794] #when(not rule-795, hide: true)[C795] #when(not rule-796, hide: true)[C796] #when(not rule-797, hide: true)[C797] #when(not rule-798, hide: true)[C798] #when(not rule-799, hide: true)[C799] #when(not rule-800, hide: true)[C800] #when(not rule-801, hide: true)[C801] #when(not rule-802, hide: true)[C802] #when(not rule-803, hide: true)[C803] #when(not rule-804, hide: true)[C804]

#when(not rule-805, hide: true)[C805] #when(not rule-806, hide: true)[C806] #when(not rule-807, hide: true)[C807] #when(not rule-808, hide: true)[C808] #when(not rule-809, hide: true)[C809] #when(not rule-810, hide: true)[C810] #when(not rule-811, hide: true)[C811] #when(not rule-812, hide: true)[C812] #when(not rule-813, hide: true)[C813] #when(not rule-814, hide: true)[C814] #when(not rule-815, hide: true)[C815] #when(not rule-816, hide: true)[C816]

#when(not rule-817, hide: true)[C817] #when(not rule-818, hide: true)[C818] #when(not rule-819, hide: true)[C819] #when(not rule-820, hide: true)[C820] #when(not rule-821, hide: true)[C821] #when(not rule-822, hide: true)[C822] #when(not rule-823, hide: true)[C823] #when(not rule-824, hide: true)[C824] #when(not rule-825, hide: true)[C825] #when(not rule-826, hide: true)[C826] #when(not rule-827, hide: true)[C827] #when(not rule-828, hide: true)[C828]

#when(not rule-829, hide: true)[C829] #when(not rule-830, hide: true)[C830] #when(not rule-831, hide: true)[C831] #when(not rule-832, hide: true)[C832] #when(not rule-833, hide: true)[C833] #when(not rule-834, hide: true)[C834] #when(not rule-835, hide: true)[C835] #when(not rule-836, hide: true)[C836] #when(not rule-837, hide: true)[C837] #when(not rule-838, hide: true)[C838] #when(not rule-839, hide: true)[C839] #when(not rule-840, hide: true)[C840]

#when(not rule-841, hide: true)[C841] #when(not rule-842, hide: true)[C842] #when(not rule-843, hide: true)[C843] #when(not rule-844, hide: true)[C844] #when(not rule-845, hide: true)[C845] #when(not rule-846, hide: true)[C846] #when(not rule-847, hide: true)[C847] #when(not rule-848, hide: true)[C848] #when(not rule-849, hide: true)[C849] #when(not rule-850, hide: true)[C850] #when(not rule-851, hide: true)[C851] #when(not rule-852, hide: true)[C852]

#when(not rule-853, hide: true)[C853] #when(not rule-854, hide: true)[C854] #when(not rule-855, hide: true)[C855] #when(not rule-856, hide: true)[C856] #when(not rule-857, hide: true)[C857] #when(not rule-858, hide: true)[C858] #when(not rule-859, hide: true)[C859] #when(not rule-860, hide: true)[C860] #when(not rule-861, hide: true)[C861] #when(not rule-862, hide: true)[C862] #when(not rule-863, hide: true)[C863] #when(not rule-864, hide: true)[C864]

#when(not rule-865, hide: true)[C865] #when(not rule-866, hide: true)[C866] #when(not rule-867, hide: true)[C867] #when(not rule-868, hide: true)[C868] #when(not rule-869, hide: true)[C869] #when(not rule-870, hide: true)[C870] #when(not rule-871, hide: true)[C871] #when(not rule-872, hide: true)[C872] #when(not rule-873, hide: true)[C873] #when(not rule-874, hide: true)[C874] #when(not rule-875, hide: true)[C875] #when(not rule-876, hide: true)[C876]

#when(not rule-877, hide: true)[C877] #when(not rule-878, hide: true)[C878] #when(not rule-879, hide: true)[C879] #when(not rule-880, hide: true)[C880] #when(not rule-881, hide: true)[C881] #when(not rule-882, hide: true)[C882] #when(not rule-883, hide: true)[C883] #when(not rule-884, hide: true)[C884] #when(not rule-885, hide: true)[C885] #when(not rule-886, hide: true)[C886] #when(not rule-887, hide: true)[C887] #when(not rule-888, hide: true)[C888]

#when(not rule-889, hide: true)[C889] #when(not rule-890, hide: true)[C890] #when(not rule-891, hide: true)[C891] #when(not rule-892, hide: true)[C892] #when(not rule-893, hide: true)[C893] #when(not rule-894, hide: true)[C894] #when(not rule-895, hide: true)[C895] #when(not rule-896, hide: true)[C896] #when(not rule-897, hide: true)[C897] #when(not rule-898, hide: true)[C898] #when(not rule-899, hide: true)[C899] #when(not rule-900, hide: true)[C900]

#when(not rule-901, hide: true)[C901] #when(not rule-902, hide: true)[C902] #when(not rule-903, hide: true)[C903] #when(not rule-904, hide: true)[C904] #when(not rule-905, hide: true)[C905] #when(not rule-906, hide: true)[C906] #when(not rule-907, hide: true)[C907] #when(not rule-908, hide: true)[C908] #when(not rule-909, hide: true)[C909] #when(not rule-910, hide: true)[C910] #when(not rule-911, hide: true)[C911] #when(not rule-912, hide: true)[C912]

#when(not rule-913, hide: true)[C913] #when(not rule-914, hide: true)[C914] #when(not rule-915, hide: true)[C915] #when(not rule-916, hide: true)[C916] #when(not rule-917, hide: true)[C917] #when(not rule-918, hide: true)[C918] #when(not rule-919, hide: true)[C919] #when(not rule-920, hide: true)[C920] #when(not rule-921, hide: true)[C921] #when(not rule-922, hide: true)[C922] #when(not rule-923, hide: true)[C923] #when(not rule-924, hide: true)[C924]

#when(not rule-925, hide: true)[C925] #when(not rule-926, hide: true)[C926] #when(not rule-927, hide: true)[C927] #when(not rule-928, hide: true)[C928] #when(not rule-929, hide: true)[C929] #when(not rule-930, hide: true)[C930] #when(not rule-931, hide: true)[C931] #when(not rule-932, hide: true)[C932] #when(not rule-933, hide: true)[C933] #when(not rule-934, hide: true)[C934] #when(not rule-935, hide: true)[C935] #when(not rule-936, hide: true)[C936]

#when(not rule-937, hide: true)[C937] #when(not rule-938, hide: true)[C938] #when(not rule-939, hide: true)[C939] #when(not rule-940, hide: true)[C940] #when(not rule-941, hide: true)[C941] #when(not rule-942, hide: true)[C942] #when(not rule-943, hide: true)[C943] #when(not rule-944, hide: true)[C944] #when(not rule-945, hide: true)[C945] #when(not rule-946, hide: true)[C946] #when(not rule-947, hide: true)[C947] #when(not rule-948, hide: true)[C948]

#when(not rule-949, hide: true)[C949] #when(not rule-950, hide: true)[C950] #when(not rule-951, hide: true)[C951] #when(not rule-952, hide: true)[C952] #when(not rule-953, hide: true)[C953] #when(not rule-954, hide: true)[C954] #when(not rule-955, hide: true)[C955] #when(not rule-956, hide: true)[C956] #when(not rule-957, hide: true)[C957] #when(not rule-958, hide: true)[C958] #when(not rule-959, hide: true)[C959] #when(not rule-960, hide: true)[C960]

#when(not rule-961, hide: true)[C961] #when(not rule-962, hide: true)[C962] #when(not rule-963, hide: true)[C963] #when(not rule-964, hide: true)[C964] #when(not rule-965, hide: true)[C965] #when(not rule-966, hide: true)[C966] #when(not rule-967, hide: true)[C967] #when(not rule-968, hide: true)[C968] #when(not rule-969, hide: true)[C969] #when(not rule-970, hide: true)[C970] #when(not rule-971, hide: true)[C971] #when(not rule-972, hide: true)[C972]

#when(not rule-973, hide: true)[C973] #when(not rule-974, hide: true)[C974] #when(not rule-975, hide: true)[C975] #when(not rule-976, hide: true)[C976] #when(not rule-977, hide: true)[C977] #when(not rule-978, hide: true)[C978] #when(not rule-979, hide: true)[C979] #when(not rule-980, hide: true)[C980] #when(not rule-981, hide: true)[C981] #when(not rule-982, hide: true)[C982] #when(not rule-983, hide: true)[C983] #when(not rule-984, hide: true)[C984]

#when(not rule-985, hide: true)[C985] #when(not rule-986, hide: true)[C986] #when(not rule-987, hide: true)[C987] #when(not rule-988, hide: true)[C988] #when(not rule-989, hide: true)[C989] #when(not rule-990, hide: true)[C990] #when(not rule-991, hide: true)[C991] #when(not rule-992, hide: true)[C992] #when(not rule-993, hide: true)[C993] #when(not rule-994, hide: true)[C994] #when(not rule-995, hide: true)[C995] #when(not rule-996, hide: true)[C996]

#when(not rule-997, hide: true)[C997] #when(not rule-998, hide: true)[C998] #when(not rule-999, hide: true)[C999] #when(not rule-1000, hide: true)[C1000] #when(not rule-1001, hide: true)[C1001] #when(not rule-1002, hide: true)[C1002] #when(not rule-1003, hide: true)[C1003] #when(not rule-1004, hide: true)[C1004] #when(not rule-1005, hide: true)[C1005] #when(not rule-1006, hide: true)[C1006] #when(not rule-1007, hide: true)[C1007] #when(not rule-1008, hide: true)[C1008]

#when(not rule-1009, hide: true)[C1009] #when(not rule-1010, hide: true)[C1010] #when(not rule-1011, hide: true)[C1011] #when(not rule-1012, hide: true)[C1012] #when(not rule-1013, hide: true)[C1013] #when(not rule-1014, hide: true)[C1014] #when(not rule-1015, hide: true)[C1015] #when(not rule-1016, hide: true)[C1016] #when(not rule-1017, hide: true)[C1017] #when(not rule-1018, hide: true)[C1018] #when(not rule-1019, hide: true)[C1019] #when(not rule-1020, hide: true)[C1020]

#when(not rule-1021, hide: true)[C1021] #when(not rule-1022, hide: true)[C1022] #when(not rule-1023, hide: true)[C1023] #when(not rule-1024, hide: true)[C1024] #when(not rule-1025, hide: true)[C1025] #when(not rule-1026, hide: true)[C1026] #when(not rule-1027, hide: true)[C1027] #when(not rule-1028, hide: true)[C1028] #when(not rule-1029, hide: true)[C1029] #when(not rule-1030, hide: true)[C1030] #when(not rule-1031, hide: true)[C1031] #when(not rule-1032, hide: true)[C1032]

#when(not rule-1033, hide: true)[C1033] #when(not rule-1034, hide: true)[C1034] #when(not rule-1035, hide: true)[C1035] #when(not rule-1036, hide: true)[C1036] #when(not rule-1037, hide: true)[C1037] #when(not rule-1038, hide: true)[C1038] #when(not rule-1039, hide: true)[C1039] #when(not rule-1040, hide: true)[C1040] #when(not rule-1041, hide: true)[C1041] #when(not rule-1042, hide: true)[C1042] #when(not rule-1043, hide: true)[C1043] #when(not rule-1044, hide: true)[C1044]

#when(not rule-1045, hide: true)[C1045] #when(not rule-1046, hide: true)[C1046] #when(not rule-1047, hide: true)[C1047] #when(not rule-1048, hide: true)[C1048] #when(not rule-1049, hide: true)[C1049] #when(not rule-1050, hide: true)[C1050] #when(not rule-1051, hide: true)[C1051] #when(not rule-1052, hide: true)[C1052] #when(not rule-1053, hide: true)[C1053] #when(not rule-1054, hide: true)[C1054] #when(not rule-1055, hide: true)[C1055] #when(not rule-1056, hide: true)[C1056]

#when(not rule-1057, hide: true)[C1057] #when(not rule-1058, hide: true)[C1058] #when(not rule-1059, hide: true)[C1059] #when(not rule-1060, hide: true)[C1060] #when(not rule-1061, hide: true)[C1061] #when(not rule-1062, hide: true)[C1062] #when(not rule-1063, hide: true)[C1063] #when(not rule-1064, hide: true)[C1064] #when(not rule-1065, hide: true)[C1065] #when(not rule-1066, hide: true)[C1066] #when(not rule-1067, hide: true)[C1067] #when(not rule-1068, hide: true)[C1068]

#when(not rule-1069, hide: true)[C1069] #when(not rule-1070, hide: true)[C1070] #when(not rule-1071, hide: true)[C1071] #when(not rule-1072, hide: true)[C1072] #when(not rule-1073, hide: true)[C1073] #when(not rule-1074, hide: true)[C1074] #when(not rule-1075, hide: true)[C1075] #when(not rule-1076, hide: true)[C1076] #when(not rule-1077, hide: true)[C1077] #when(not rule-1078, hide: true)[C1078] #when(not rule-1079, hide: true)[C1079] #when(not rule-1080, hide: true)[C1080]

#when(not rule-1081, hide: true)[C1081] #when(not rule-1082, hide: true)[C1082] #when(not rule-1083, hide: true)[C1083] #when(not rule-1084, hide: true)[C1084] #when(not rule-1085, hide: true)[C1085] #when(not rule-1086, hide: true)[C1086] #when(not rule-1087, hide: true)[C1087] #when(not rule-1088, hide: true)[C1088] #when(not rule-1089, hide: true)[C1089] #when(not rule-1090, hide: true)[C1090] #when(not rule-1091, hide: true)[C1091] #when(not rule-1092, hide: true)[C1092]

#when(not rule-1093, hide: true)[C1093] #when(not rule-1094, hide: true)[C1094] #when(not rule-1095, hide: true)[C1095] #when(not rule-1096, hide: true)[C1096] #when(not rule-1097, hide: true)[C1097] #when(not rule-1098, hide: true)[C1098] #when(not rule-1099, hide: true)[C1099] #when(not rule-1100, hide: true)[C1100] #when(not rule-1101, hide: true)[C1101] #when(not rule-1102, hide: true)[C1102] #when(not rule-1103, hide: true)[C1103] #when(not rule-1104, hide: true)[C1104]

#when(not rule-1105, hide: true)[C1105] #when(not rule-1106, hide: true)[C1106] #when(not rule-1107, hide: true)[C1107] #when(not rule-1108, hide: true)[C1108] #when(not rule-1109, hide: true)[C1109] #when(not rule-1110, hide: true)[C1110] #when(not rule-1111, hide: true)[C1111] #when(not rule-1112, hide: true)[C1112] #when(not rule-1113, hide: true)[C1113] #when(not rule-1114, hide: true)[C1114] #when(not rule-1115, hide: true)[C1115] #when(not rule-1116, hide: true)[C1116]

#when(not rule-1117, hide: true)[C1117] #when(not rule-1118, hide: true)[C1118] #when(not rule-1119, hide: true)[C1119] #when(not rule-1120, hide: true)[C1120] #when(not rule-1121, hide: true)[C1121] #when(not rule-1122, hide: true)[C1122] #when(not rule-1123, hide: true)[C1123] #when(not rule-1124, hide: true)[C1124] #when(not rule-1125, hide: true)[C1125] #when(not rule-1126, hide: true)[C1126] #when(not rule-1127, hide: true)[C1127] #when(not rule-1128, hide: true)[C1128]

#when(not rule-1129, hide: true)[C1129] #when(not rule-1130, hide: true)[C1130] #when(not rule-1131, hide: true)[C1131] #when(not rule-1132, hide: true)[C1132] #when(not rule-1133, hide: true)[C1133] #when(not rule-1134, hide: true)[C1134] #when(not rule-1135, hide: true)[C1135] #when(not rule-1136, hide: true)[C1136] #when(not rule-1137, hide: true)[C1137] #when(not rule-1138, hide: true)[C1138] #when(not rule-1139, hide: true)[C1139] #when(not rule-1140, hide: true)[C1140]

#when(not rule-1141, hide: true)[C1141] #when(not rule-1142, hide: true)[C1142] #when(not rule-1143, hide: true)[C1143] #when(not rule-1144, hide: true)[C1144] #when(not rule-1145, hide: true)[C1145] #when(not rule-1146, hide: true)[C1146] #when(not rule-1147, hide: true)[C1147] #when(not rule-1148, hide: true)[C1148] #when(not rule-1149, hide: true)[C1149] #when(not rule-1150, hide: true)[C1150] #when(not rule-1151, hide: true)[C1151] #when(not rule-1152, hide: true)[C1152]

#when(not rule-1153, hide: true)[C1153] #when(not rule-1154, hide: true)[C1154] #when(not rule-1155, hide: true)[C1155] #when(not rule-1156, hide: true)[C1156] #when(not rule-1157, hide: true)[C1157] #when(not rule-1158, hide: true)[C1158] #when(not rule-1159, hide: true)[C1159] #when(not rule-1160, hide: true)[C1160] #when(not rule-1161, hide: true)[C1161] #when(not rule-1162, hide: true)[C1162] #when(not rule-1163, hide: true)[C1163] #when(not rule-1164, hide: true)[C1164]

#when(not rule-1165, hide: true)[C1165] #when(not rule-1166, hide: true)[C1166] #when(not rule-1167, hide: true)[C1167] #when(not rule-1168, hide: true)[C1168] #when(not rule-1169, hide: true)[C1169] #when(not rule-1170, hide: true)[C1170] #when(not rule-1171, hide: true)[C1171] #when(not rule-1172, hide: true)[C1172] #when(not rule-1173, hide: true)[C1173] #when(not rule-1174, hide: true)[C1174] #when(not rule-1175, hide: true)[C1175] #when(not rule-1176, hide: true)[C1176]

#when(not rule-1177, hide: true)[C1177] #when(not rule-1178, hide: true)[C1178] #when(not rule-1179, hide: true)[C1179] #when(not rule-1180, hide: true)[C1180] #when(not rule-1181, hide: true)[C1181] #when(not rule-1182, hide: true)[C1182] #when(not rule-1183, hide: true)[C1183] #when(not rule-1184, hide: true)[C1184] #when(not rule-1185, hide: true)[C1185] #when(not rule-1186, hide: true)[C1186] #when(not rule-1187, hide: true)[C1187] #when(not rule-1188, hide: true)[C1188]

#when(not rule-1189, hide: true)[C1189] #when(not rule-1190, hide: true)[C1190] #when(not rule-1191, hide: true)[C1191] #when(not rule-1192, hide: true)[C1192] #when(not rule-1193, hide: true)[C1193] #when(not rule-1194, hide: true)[C1194] #when(not rule-1195, hide: true)[C1195] #when(not rule-1196, hide: true)[C1196] #when(not rule-1197, hide: true)[C1197] #when(not rule-1198, hide: true)[C1198] #when(not rule-1199, hide: true)[C1199] #when(not rule-1200, hide: true)[C1200]

#when(not rule-1201, hide: true)[C1201] #when(not rule-1202, hide: true)[C1202] #when(not rule-1203, hide: true)[C1203] #when(not rule-1204, hide: true)[C1204] #when(not rule-1205, hide: true)[C1205] #when(not rule-1206, hide: true)[C1206] #when(not rule-1207, hide: true)[C1207] #when(not rule-1208, hide: true)[C1208] #when(not rule-1209, hide: true)[C1209] #when(not rule-1210, hide: true)[C1210] #when(not rule-1211, hide: true)[C1211] #when(not rule-1212, hide: true)[C1212]

#when(not rule-1213, hide: true)[C1213] #when(not rule-1214, hide: true)[C1214] #when(not rule-1215, hide: true)[C1215] #when(not rule-1216, hide: true)[C1216] #when(not rule-1217, hide: true)[C1217] #when(not rule-1218, hide: true)[C1218] #when(not rule-1219, hide: true)[C1219] #when(not rule-1220, hide: true)[C1220] #when(not rule-1221, hide: true)[C1221] #when(not rule-1222, hide: true)[C1222] #when(not rule-1223, hide: true)[C1223] #when(not rule-1224, hide: true)[C1224]

#when(not rule-1225, hide: true)[C1225] #when(not rule-1226, hide: true)[C1226] #when(not rule-1227, hide: true)[C1227] #when(not rule-1228, hide: true)[C1228] #when(not rule-1229, hide: true)[C1229] #when(not rule-1230, hide: true)[C1230] #when(not rule-1231, hide: true)[C1231] #when(not rule-1232, hide: true)[C1232] #when(not rule-1233, hide: true)[C1233] #when(not rule-1234, hide: true)[C1234] #when(not rule-1235, hide: true)[C1235] #when(not rule-1236, hide: true)[C1236]

#when(not rule-1237, hide: true)[C1237] #when(not rule-1238, hide: true)[C1238] #when(not rule-1239, hide: true)[C1239] #when(not rule-1240, hide: true)[C1240] #when(not rule-1241, hide: true)[C1241] #when(not rule-1242, hide: true)[C1242] #when(not rule-1243, hide: true)[C1243] #when(not rule-1244, hide: true)[C1244] #when(not rule-1245, hide: true)[C1245] #when(not rule-1246, hide: true)[C1246] #when(not rule-1247, hide: true)[C1247] #when(not rule-1248, hide: true)[C1248]

#when(not rule-1249, hide: true)[C1249] #when(not rule-1250, hide: true)[C1250] #when(not rule-1251, hide: true)[C1251] #when(not rule-1252, hide: true)[C1252] #when(not rule-1253, hide: true)[C1253] #when(not rule-1254, hide: true)[C1254] #when(not rule-1255, hide: true)[C1255] #when(not rule-1256, hide: true)[C1256] #when(not rule-1257, hide: true)[C1257] #when(not rule-1258, hide: true)[C1258] #when(not rule-1259, hide: true)[C1259] #when(not rule-1260, hide: true)[C1260]

#when(not rule-1261, hide: true)[C1261] #when(not rule-1262, hide: true)[C1262] #when(not rule-1263, hide: true)[C1263] #when(not rule-1264, hide: true)[C1264] #when(not rule-1265, hide: true)[C1265] #when(not rule-1266, hide: true)[C1266] #when(not rule-1267, hide: true)[C1267] #when(not rule-1268, hide: true)[C1268] #when(not rule-1269, hide: true)[C1269] #when(not rule-1270, hide: true)[C1270] #when(not rule-1271, hide: true)[C1271] #when(not rule-1272, hide: true)[C1272]

#when(not rule-1273, hide: true)[C1273] #when(not rule-1274, hide: true)[C1274] #when(not rule-1275, hide: true)[C1275] #when(not rule-1276, hide: true)[C1276] #when(not rule-1277, hide: true)[C1277] #when(not rule-1278, hide: true)[C1278] #when(not rule-1279, hide: true)[C1279] #when(not rule-1280, hide: true)[C1280] #when(not rule-1281, hide: true)[C1281] #when(not rule-1282, hide: true)[C1282] #when(not rule-1283, hide: true)[C1283] #when(not rule-1284, hide: true)[C1284]

#when(not rule-1285, hide: true)[C1285] #when(not rule-1286, hide: true)[C1286] #when(not rule-1287, hide: true)[C1287] #when(not rule-1288, hide: true)[C1288] #when(not rule-1289, hide: true)[C1289] #when(not rule-1290, hide: true)[C1290] #when(not rule-1291, hide: true)[C1291] #when(not rule-1292, hide: true)[C1292] #when(not rule-1293, hide: true)[C1293] #when(not rule-1294, hide: true)[C1294] #when(not rule-1295, hide: true)[C1295] #when(not rule-1296, hide: true)[C1296]

#when(not rule-1297, hide: true)[C1297] #when(not rule-1298, hide: true)[C1298] #when(not rule-1299, hide: true)[C1299] #when(not rule-1300, hide: true)[C1300] #when(not rule-1301, hide: true)[C1301] #when(not rule-1302, hide: true)[C1302] #when(not rule-1303, hide: true)[C1303] #when(not rule-1304, hide: true)[C1304] #when(not rule-1305, hide: true)[C1305] #when(not rule-1306, hide: true)[C1306] #when(not rule-1307, hide: true)[C1307] #when(not rule-1308, hide: true)[C1308]

#when(not rule-1309, hide: true)[C1309] #when(not rule-1310, hide: true)[C1310] #when(not rule-1311, hide: true)[C1311] #when(not rule-1312, hide: true)[C1312] #when(not rule-1313, hide: true)[C1313] #when(not rule-1314, hide: true)[C1314] #when(not rule-1315, hide: true)[C1315] #when(not rule-1316, hide: true)[C1316] #when(not rule-1317, hide: true)[C1317] #when(not rule-1318, hide: true)[C1318] #when(not rule-1319, hide: true)[C1319] #when(not rule-1320, hide: true)[C1320]

#when(not rule-1321, hide: true)[C1321] #when(not rule-1322, hide: true)[C1322] #when(not rule-1323, hide: true)[C1323] #when(not rule-1324, hide: true)[C1324] #when(not rule-1325, hide: true)[C1325] #when(not rule-1326, hide: true)[C1326] #when(not rule-1327, hide: true)[C1327] #when(not rule-1328, hide: true)[C1328] #when(not rule-1329, hide: true)[C1329] #when(not rule-1330, hide: true)[C1330] #when(not rule-1331, hide: true)[C1331] #when(not rule-1332, hide: true)[C1332]

#when(not rule-1333, hide: true)[C1333] #when(not rule-1334, hide: true)[C1334] #when(not rule-1335, hide: true)[C1335] #when(not rule-1336, hide: true)[C1336] #when(not rule-1337, hide: true)[C1337] #when(not rule-1338, hide: true)[C1338] #when(not rule-1339, hide: true)[C1339] #when(not rule-1340, hide: true)[C1340] #when(not rule-1341, hide: true)[C1341] #when(not rule-1342, hide: true)[C1342] #when(not rule-1343, hide: true)[C1343] #when(not rule-1344, hide: true)[C1344]

#when(not rule-1345, hide: true)[C1345] #when(not rule-1346, hide: true)[C1346] #when(not rule-1347, hide: true)[C1347] #when(not rule-1348, hide: true)[C1348] #when(not rule-1349, hide: true)[C1349] #when(not rule-1350, hide: true)[C1350] #when(not rule-1351, hide: true)[C1351] #when(not rule-1352, hide: true)[C1352] #when(not rule-1353, hide: true)[C1353] #when(not rule-1354, hide: true)[C1354] #when(not rule-1355, hide: true)[C1355] #when(not rule-1356, hide: true)[C1356]

#when(not rule-1357, hide: true)[C1357] #when(not rule-1358, hide: true)[C1358] #when(not rule-1359, hide: true)[C1359] #when(not rule-1360, hide: true)[C1360] #when(not rule-1361, hide: true)[C1361] #when(not rule-1362, hide: true)[C1362] #when(not rule-1363, hide: true)[C1363] #when(not rule-1364, hide: true)[C1364] #when(not rule-1365, hide: true)[C1365] #when(not rule-1366, hide: true)[C1366] #when(not rule-1367, hide: true)[C1367] #when(not rule-1368, hide: true)[C1368]

#when(not rule-1369, hide: true)[C1369] #when(not rule-1370, hide: true)[C1370] #when(not rule-1371, hide: true)[C1371] #when(not rule-1372, hide: true)[C1372] #when(not rule-1373, hide: true)[C1373] #when(not rule-1374, hide: true)[C1374] #when(not rule-1375, hide: true)[C1375] #when(not rule-1376, hide: true)[C1376] #when(not rule-1377, hide: true)[C1377] #when(not rule-1378, hide: true)[C1378] #when(not rule-1379, hide: true)[C1379] #when(not rule-1380, hide: true)[C1380]

#when(not rule-1381, hide: true)[C1381] #when(not rule-1382, hide: true)[C1382] #when(not rule-1383, hide: true)[C1383] #when(not rule-1384, hide: true)[C1384] #when(not rule-1385, hide: true)[C1385] #when(not rule-1386, hide: true)[C1386] #when(not rule-1387, hide: true)[C1387] #when(not rule-1388, hide: true)[C1388] #when(not rule-1389, hide: true)[C1389] #when(not rule-1390, hide: true)[C1390] #when(not rule-1391, hide: true)[C1391] #when(not rule-1392, hide: true)[C1392]

#when(not rule-1393, hide: true)[C1393] #when(not rule-1394, hide: true)[C1394] #when(not rule-1395, hide: true)[C1395] #when(not rule-1396, hide: true)[C1396] #when(not rule-1397, hide: true)[C1397] #when(not rule-1398, hide: true)[C1398] #when(not rule-1399, hide: true)[C1399] #when(not rule-1400, hide: true)[C1400] #when(not rule-1401, hide: true)[C1401] #when(not rule-1402, hide: true)[C1402] #when(not rule-1403, hide: true)[C1403] #when(not rule-1404, hide: true)[C1404]

#when(not rule-1405, hide: true)[C1405] #when(not rule-1406, hide: true)[C1406] #when(not rule-1407, hide: true)[C1407] #when(not rule-1408, hide: true)[C1408] #when(not rule-1409, hide: true)[C1409] #when(not rule-1410, hide: true)[C1410] #when(not rule-1411, hide: true)[C1411] #when(not rule-1412, hide: true)[C1412] #when(not rule-1413, hide: true)[C1413] #when(not rule-1414, hide: true)[C1414] #when(not rule-1415, hide: true)[C1415] #when(not rule-1416, hide: true)[C1416]

#when(not rule-1417, hide: true)[C1417] #when(not rule-1418, hide: true)[C1418] #when(not rule-1419, hide: true)[C1419] #when(not rule-1420, hide: true)[C1420] #when(not rule-1421, hide: true)[C1421] #when(not rule-1422, hide: true)[C1422] #when(not rule-1423, hide: true)[C1423] #when(not rule-1424, hide: true)[C1424] #when(not rule-1425, hide: true)[C1425] #when(not rule-1426, hide: true)[C1426] #when(not rule-1427, hide: true)[C1427] #when(not rule-1428, hide: true)[C1428]

#when(not rule-1429, hide: true)[C1429] #when(not rule-1430, hide: true)[C1430] #when(not rule-1431, hide: true)[C1431] #when(not rule-1432, hide: true)[C1432] #when(not rule-1433, hide: true)[C1433] #when(not rule-1434, hide: true)[C1434] #when(not rule-1435, hide: true)[C1435] #when(not rule-1436, hide: true)[C1436] #when(not rule-1437, hide: true)[C1437] #when(not rule-1438, hide: true)[C1438] #when(not rule-1439, hide: true)[C1439] #when(not rule-1440, hide: true)[C1440]

#when(not rule-1441, hide: true)[C1441] #when(not rule-1442, hide: true)[C1442] #when(not rule-1443, hide: true)[C1443] #when(not rule-1444, hide: true)[C1444] #when(not rule-1445, hide: true)[C1445] #when(not rule-1446, hide: true)[C1446] #when(not rule-1447, hide: true)[C1447] #when(not rule-1448, hide: true)[C1448] #when(not rule-1449, hide: true)[C1449] #when(not rule-1450, hide: true)[C1450] #when(not rule-1451, hide: true)[C1451] #when(not rule-1452, hide: true)[C1452]

#when(not rule-1453, hide: true)[C1453] #when(not rule-1454, hide: true)[C1454] #when(not rule-1455, hide: true)[C1455] #when(not rule-1456, hide: true)[C1456] #when(not rule-1457, hide: true)[C1457] #when(not rule-1458, hide: true)[C1458] #when(not rule-1459, hide: true)[C1459] #when(not rule-1460, hide: true)[C1460] #when(not rule-1461, hide: true)[C1461] #when(not rule-1462, hide: true)[C1462] #when(not rule-1463, hide: true)[C1463] #when(not rule-1464, hide: true)[C1464]

#when(not rule-1465, hide: true)[C1465] #when(not rule-1466, hide: true)[C1466] #when(not rule-1467, hide: true)[C1467] #when(not rule-1468, hide: true)[C1468] #when(not rule-1469, hide: true)[C1469] #when(not rule-1470, hide: true)[C1470] #when(not rule-1471, hide: true)[C1471] #when(not rule-1472, hide: true)[C1472] #when(not rule-1473, hide: true)[C1473] #when(not rule-1474, hide: true)[C1474] #when(not rule-1475, hide: true)[C1475] #when(not rule-1476, hide: true)[C1476]

#when(not rule-1477, hide: true)[C1477] #when(not rule-1478, hide: true)[C1478] #when(not rule-1479, hide: true)[C1479] #when(not rule-1480, hide: true)[C1480] #when(not rule-1481, hide: true)[C1481] #when(not rule-1482, hide: true)[C1482] #when(not rule-1483, hide: true)[C1483] #when(not rule-1484, hide: true)[C1484] #when(not rule-1485, hide: true)[C1485] #when(not rule-1486, hide: true)[C1486] #when(not rule-1487, hide: true)[C1487] #when(not rule-1488, hide: true)[C1488]

#when(not rule-1489, hide: true)[C1489] #when(not rule-1490, hide: true)[C1490] #when(not rule-1491, hide: true)[C1491] #when(not rule-1492, hide: true)[C1492] #when(not rule-1493, hide: true)[C1493] #when(not rule-1494, hide: true)[C1494] #when(not rule-1495, hide: true)[C1495] #when(not rule-1496, hide: true)[C1496] #when(not rule-1497, hide: true)[C1497] #when(not rule-1498, hide: true)[C1498] #when(not rule-1499, hide: true)[C1499] #when(not rule-1500, hide: true)[C1500]

#when(not rule-1501, hide: true)[C1501] #when(not rule-1502, hide: true)[C1502] #when(not rule-1503, hide: true)[C1503] #when(not rule-1504, hide: true)[C1504] #when(not rule-1505, hide: true)[C1505] #when(not rule-1506, hide: true)[C1506] #when(not rule-1507, hide: true)[C1507] #when(not rule-1508, hide: true)[C1508] #when(not rule-1509, hide: true)[C1509] #when(not rule-1510, hide: true)[C1510] #when(not rule-1511, hide: true)[C1511] #when(not rule-1512, hide: true)[C1512]

#when(not rule-1513, hide: true)[C1513] #when(not rule-1514, hide: true)[C1514] #when(not rule-1515, hide: true)[C1515] #when(not rule-1516, hide: true)[C1516] #when(not rule-1517, hide: true)[C1517] #when(not rule-1518, hide: true)[C1518] #when(not rule-1519, hide: true)[C1519] #when(not rule-1520, hide: true)[C1520] #when(not rule-1521, hide: true)[C1521] #when(not rule-1522, hide: true)[C1522] #when(not rule-1523, hide: true)[C1523] #when(not rule-1524, hide: true)[C1524]

#when(not rule-1525, hide: true)[C1525] #when(not rule-1526, hide: true)[C1526] #when(not rule-1527, hide: true)[C1527] #when(not rule-1528, hide: true)[C1528] #when(not rule-1529, hide: true)[C1529] #when(not rule-1530, hide: true)[C1530] #when(not rule-1531, hide: true)[C1531] #when(not rule-1532, hide: true)[C1532] #when(not rule-1533, hide: true)[C1533] #when(not rule-1534, hide: true)[C1534] #when(not rule-1535, hide: true)[C1535] #when(not rule-1536, hide: true)[C1536]

#when(not rule-1537, hide: true)[C1537] #when(not rule-1538, hide: true)[C1538] #when(not rule-1539, hide: true)[C1539] #when(not rule-1540, hide: true)[C1540] #when(not rule-1541, hide: true)[C1541] #when(not rule-1542, hide: true)[C1542] #when(not rule-1543, hide: true)[C1543] #when(not rule-1544, hide: true)[C1544] #when(not rule-1545, hide: true)[C1545] #when(not rule-1546, hide: true)[C1546] #when(not rule-1547, hide: true)[C1547] #when(not rule-1548, hide: true)[C1548]

#when(not rule-1549, hide: true)[C1549] #when(not rule-1550, hide: true)[C1550] #when(not rule-1551, hide: true)[C1551] #when(not rule-1552, hide: true)[C1552] #when(not rule-1553, hide: true)[C1553] #when(not rule-1554, hide: true)[C1554] #when(not rule-1555, hide: true)[C1555] #when(not rule-1556, hide: true)[C1556] #when(not rule-1557, hide: true)[C1557] #when(not rule-1558, hide: true)[C1558] #when(not rule-1559, hide: true)[C1559] #when(not rule-1560, hide: true)[C1560]

#when(not rule-1561, hide: true)[C1561] #when(not rule-1562, hide: true)[C1562] #when(not rule-1563, hide: true)[C1563] #when(not rule-1564, hide: true)[C1564] #when(not rule-1565, hide: true)[C1565] #when(not rule-1566, hide: true)[C1566] #when(not rule-1567, hide: true)[C1567] #when(not rule-1568, hide: true)[C1568] #when(not rule-1569, hide: true)[C1569] #when(not rule-1570, hide: true)[C1570] #when(not rule-1571, hide: true)[C1571] #when(not rule-1572, hide: true)[C1572]

#when(not rule-1573, hide: true)[C1573] #when(not rule-1574, hide: true)[C1574] #when(not rule-1575, hide: true)[C1575] #when(not rule-1576, hide: true)[C1576] #when(not rule-1577, hide: true)[C1577] #when(not rule-1578, hide: true)[C1578] #when(not rule-1579, hide: true)[C1579] #when(not rule-1580, hide: true)[C1580] #when(not rule-1581, hide: true)[C1581] #when(not rule-1582, hide: true)[C1582] #when(not rule-1583, hide: true)[C1583] #when(not rule-1584, hide: true)[C1584]

#when(not rule-1585, hide: true)[C1585] #when(not rule-1586, hide: true)[C1586] #when(not rule-1587, hide: true)[C1587] #when(not rule-1588, hide: true)[C1588] #when(not rule-1589, hide: true)[C1589] #when(not rule-1590, hide: true)[C1590] #when(not rule-1591, hide: true)[C1591] #when(not rule-1592, hide: true)[C1592] #when(not rule-1593, hide: true)[C1593] #when(not rule-1594, hide: true)[C1594] #when(not rule-1595, hide: true)[C1595] #when(not rule-1596, hide: true)[C1596]

#when(not rule-1597, hide: true)[C1597] #when(not rule-1598, hide: true)[C1598] #when(not rule-1599, hide: true)[C1599] #when(not rule-1600, hide: true)[C1600] #when(not rule-1601, hide: true)[C1601] #when(not rule-1602, hide: true)[C1602] #when(not rule-1603, hide: true)[C1603] #when(not rule-1604, hide: true)[C1604] #when(not rule-1605, hide: true)[C1605] #when(not rule-1606, hide: true)[C1606] #when(not rule-1607, hide: true)[C1607] #when(not rule-1608, hide: true)[C1608]

#when(not rule-1609, hide: true)[C1609] #when(not rule-1610, hide: true)[C1610] #when(not rule-1611, hide: true)[C1611] #when(not rule-1612, hide: true)[C1612] #when(not rule-1613, hide: true)[C1613] #when(not rule-1614, hide: true)[C1614] #when(not rule-1615, hide: true)[C1615] #when(not rule-1616, hide: true)[C1616] #when(not rule-1617, hide: true)[C1617] #when(not rule-1618, hide: true)[C1618] #when(not rule-1619, hide: true)[C1619] #when(not rule-1620, hide: true)[C1620]

#when(not rule-1621, hide: true)[C1621] #when(not rule-1622, hide: true)[C1622] #when(not rule-1623, hide: true)[C1623] #when(not rule-1624, hide: true)[C1624] #when(not rule-1625, hide: true)[C1625] #when(not rule-1626, hide: true)[C1626] #when(not rule-1627, hide: true)[C1627] #when(not rule-1628, hide: true)[C1628] #when(not rule-1629, hide: true)[C1629] #when(not rule-1630, hide: true)[C1630] #when(not rule-1631, hide: true)[C1631] #when(not rule-1632, hide: true)[C1632]

#when(not rule-1633, hide: true)[C1633] #when(not rule-1634, hide: true)[C1634] #when(not rule-1635, hide: true)[C1635] #when(not rule-1636, hide: true)[C1636] #when(not rule-1637, hide: true)[C1637] #when(not rule-1638, hide: true)[C1638] #when(not rule-1639, hide: true)[C1639] #when(not rule-1640, hide: true)[C1640] #when(not rule-1641, hide: true)[C1641] #when(not rule-1642, hide: true)[C1642] #when(not rule-1643, hide: true)[C1643] #when(not rule-1644, hide: true)[C1644]

#when(not rule-1645, hide: true)[C1645] #when(not rule-1646, hide: true)[C1646] #when(not rule-1647, hide: true)[C1647] #when(not rule-1648, hide: true)[C1648] #when(not rule-1649, hide: true)[C1649] #when(not rule-1650, hide: true)[C1650] #when(not rule-1651, hide: true)[C1651] #when(not rule-1652, hide: true)[C1652] #when(not rule-1653, hide: true)[C1653] #when(not rule-1654, hide: true)[C1654] #when(not rule-1655, hide: true)[C1655] #when(not rule-1656, hide: true)[C1656]

#when(not rule-1657, hide: true)[C1657] #when(not rule-1658, hide: true)[C1658] #when(not rule-1659, hide: true)[C1659] #when(not rule-1660, hide: true)[C1660] #when(not rule-1661, hide: true)[C1661] #when(not rule-1662, hide: true)[C1662] #when(not rule-1663, hide: true)[C1663] #when(not rule-1664, hide: true)[C1664] #when(not rule-1665, hide: true)[C1665] #when(not rule-1666, hide: true)[C1666] #when(not rule-1667, hide: true)[C1667] #when(not rule-1668, hide: true)[C1668]

#when(not rule-1669, hide: true)[C1669] #when(not rule-1670, hide: true)[C1670] #when(not rule-1671, hide: true)[C1671] #when(not rule-1672, hide: true)[C1672] #when(not rule-1673, hide: true)[C1673] #when(not rule-1674, hide: true)[C1674] #when(not rule-1675, hide: true)[C1675] #when(not rule-1676, hide: true)[C1676] #when(not rule-1677, hide: true)[C1677] #when(not rule-1678, hide: true)[C1678] #when(not rule-1679, hide: true)[C1679] #when(not rule-1680, hide: true)[C1680]

#if rule-1681 [F1]

#if rule-1682 [F2]

#if rule-1683 [F3]

#if rule-1684 [F4]

#if rule-1685 [F5]

#if rule-1686 [F6]

#if rule-1687 [F7]

#if rule-1688 [F8]

#if rule-1689 [F9]

#if rule-1690 [F10]

#if rule-1691 [F11]

#if not rule-1683 [F12]

#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([No.], [Item], table.hline(stroke: 1pt + table-ink)),
  ..for (row-number, row) in rows("items").filter(rule-1692).enumerate(start: 1) {(
    table.cell(breakable: false)[#when(rule-1693(row, row-number), bold: true)[#str(row-number)]],
    table.cell(breakable: false)[#when(rule-1693(row, row-number), bold: true)[#field("id", from: row)]],
  )},
)

#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Level no.], [Level], table.hline(stroke: 1pt + table-ink)),
  ..for (row-number, row) in rows("levels").filter(rule-1694).enumerate(start: 1) {(
    table.cell(breakable: false)[#str(row-number)],
    table.cell(breakable: false)[#field(none, from: row, format: "number")],
  )},
)

#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Tag no.], [Tag], table.hline(stroke: 1pt + table-ink)),
  ..for (row-number, row) in rows("tags").filter(item => not rule-1695(item)).enumerate(start: 1) {(
    table.cell(breakable: false)[#str(row-number)],
    table.cell(breakable: false)[#field(none, from: row)],
  )},
)

Before #when(rule-819, hide: true)[#field("s17")] else after.

Before #when(rule-915, hide: true)[#field("s19")] else after.
