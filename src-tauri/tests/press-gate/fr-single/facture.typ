// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> facture.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> facture.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "fr")
#set document(title: "Facture")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"invoice\": {\n    \"number\": \"2026-0142\",\n    \"issueDate\": \"2026-09-14\",\n    \"dueDate\": \"2026-10-14\",\n    \"purchaseOrder\": \"PO-DA-2291\",\n    \"project\": \"2026 harvest labels\"\n  },\n  \"client\": {\n    \"name\": \"Domaine des Aubiers\",\n    \"attention\": \"Claire Vasseur\",\n    \"street\": \"12 chemin des Aubiers\",\n    \"city\": \"69430 Beaujeu\",\n    \"country\": \"France\",\n    \"vatNumber\": \"FR17 482116390\"\n  },\n  \"items\": [\n    { \"description\": \"Brand audit and label brief\", \"detail\": \"Half-day workshop at the domaine, written brief\", \"quantity\": 1, \"unitPrice\": 850, \"amount\": 850 },\n    { \"description\": \"Label design, Beaujolais-Villages 2026\", \"detail\": \"Front and back labels, two rounds of revisions\", \"quantity\": 1, \"unitPrice\": 1400, \"amount\": 1400 },\n    { \"description\": \"Label design, Morgon C\\u00f4te du Py 2026\", \"detail\": \"Front and back labels, two rounds of revisions\", \"quantity\": 1, \"unitPrice\": 1400, \"amount\": 1400 },\n    { \"description\": \"Label design, Fleurie Les Moriers 2026\", \"detail\": \"Front and back labels, two rounds of revisions\", \"quantity\": 1, \"unitPrice\": 1400, \"amount\": 1400 },\n    { \"description\": \"Magnum label adaptations\", \"detail\": \"Three cuv\\u00e9es, 150 cl format\", \"quantity\": 3, \"unitPrice\": 280, \"amount\": 840 },\n    { \"description\": \"Neck collars and capsule artwork\", \"detail\": \"Three cuv\\u00e9es\", \"quantity\": 3, \"unitPrice\": 190, \"amount\": 570 },\n    { \"description\": \"Print proofs on label stock\", \"detail\": \"Two papers, three samples each\", \"quantity\": 6, \"unitPrice\": 45, \"amount\": 270 },\n    { \"description\": \"Catalogue 2026, layout\", \"detail\": \"24 pages, French and English\", \"quantity\": 24, \"unitPrice\": 95, \"amount\": 2280 },\n    { \"description\": \"Photo retouching for the catalogue\", \"detail\": \"Bottle and vineyard images\", \"quantity\": 18, \"unitPrice\": 35, \"amount\": 630 },\n    { \"description\": \"Tasting notes, copy editing\", \"detail\": \"French and English, 12 notes\", \"quantity\": 12, \"unitPrice\": 40, \"amount\": 480 },\n    { \"description\": \"Trade price list\", \"detail\": \"Two pages, print and PDF\", \"quantity\": 1, \"unitPrice\": 320, \"amount\": 320 },\n    { \"description\": \"Cellar door signage\", \"detail\": \"Two panels, 120 \\u00d7 80 cm\", \"quantity\": 2, \"unitPrice\": 210, \"amount\": 420 },\n    { \"description\": \"Gift box artwork\", \"detail\": \"Three-bottle box, die line supplied\", \"quantity\": 1, \"unitPrice\": 540, \"amount\": 540 },\n    { \"description\": \"Catalogue print run\", \"detail\": \"500 copies, 24 pages, 170 g silk\", \"quantity\": 500, \"unitPrice\": 4.6, \"amount\": 2300 },\n    { \"description\": \"Label print run\", \"detail\": \"18,000 labels, three cuv\\u00e9es, gold foil\", \"quantity\": 1, \"unitPrice\": 1960, \"amount\": 1960 },\n    { \"description\": \"Press check at the printer\", \"detail\": \"Half day, Villeurbanne\", \"quantity\": 1, \"unitPrice\": 380, \"amount\": 380 },\n    { \"description\": \"Delivery to the domaine\", \"detail\": \"One pallet, Beaujeu\", \"quantity\": 1, \"unitPrice\": 145, \"amount\": 145 },\n    { \"description\": \"Project management\", \"detail\": \"Hours, September 2026\", \"quantity\": 6, \"unitPrice\": 65, \"amount\": 390 }\n  ],\n  \"subtotal\": 16575,\n  \"taxes\": [ { \"rate\": 20, \"amount\": 3315 } ],\n  \"total\": 19890,\n  \"payment\": { \"date\": \"2026-10-09\", \"amount\": 19890, \"balanceDue\": 0 }\n}\n")))
// Numbers, amounts and dates are written the way this language writes them.
#let locale = "fr"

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

// Whether the value at a path is present: not missing, null, false, an empty string, array or object.
#let present(path, from: data) = value-at(path, from: from) not in (none, false, "", (), (:))

#let number-marks = (
  en: (decimal: ".", group: ",", minus: "\u{2212}", percent: "%"),
  fr: (decimal: ",", group: "\u{202F}", minus: "\u{2212}", percent: "\u{202F}%"),
)

// An exact decimal from a number or a decimal string ("1999.50"), or none. A float goes through its shortest
// decimal text, never through its binary value, and noise past twelve decimals is cut.
#let to-decimal(value) = {
  let text = if type(value) == int { str(value) } else if type(value) == float and calc.abs(value) < 1e15 { str(value) } else if type(value) == str { value } else { none }
  if text == none or text.match(regex("^[-\u{2212}]?[0-9]{1,15}([.][0-9]+)?$")) == none { return none }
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

#let currency-marks = (
  en: (EUR: (prefix: "\u{20AC}", suffix: ""), USD: (prefix: "$", suffix: ""), GBP: (prefix: "\u{A3}", suffix: "")),
  fr: (EUR: (prefix: "", suffix: "\u{A0}\u{20AC}"), USD: (prefix: "", suffix: "\u{A0}$"), GBP: (prefix: "", suffix: "\u{A0}\u{A3}")),
)

// An amount with the sign of its currency, two decimals unless digits says otherwise.
#let format-money(value, digits: auto, currency: "EUR") = {
  let number = format-number(value, digits: if digits == auto { 2 } else { digits })
  if number == none { return none }
  let marks = currency-marks.at(locale, default: currency-marks.en).at(currency, default: (prefix: "", suffix: "\u{A0}" + currency))
  let minus = number-marks.at(locale, default: number-marks.en).minus
  if number.starts-with(minus) { minus + marks.prefix + number.slice(minus.len()) + marks.suffix } else { marks.prefix + number + marks.suffix }
}

// A percentage: 20 prints as 20%.
#let format-percent(value, digits: auto) = {
  let number = format-number(value, digits: digits)
  if number == none { none } else { number + number-marks.at(locale, default: number-marks.en).percent }
}

#let month-names = (
  en: ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"),
  fr: ("janvier", "f\u{E9}vrier", "mars", "avril", "mai", "juin", "juillet", "ao\u{FB}t", "septembre", "octobre", "novembre", "d\u{E9}cembre"),
)

// A calendar date ("2026-10-01", a time part ignored) written out: "1 October 2026", "1er octobre 2026".
#let format-date(value) = {
  if type(value) != str { return none }
  let found = value.match(regex("^([0-9]{4})-([0-9]{2})-([0-9]{2})"))
  if found == none { return none }
  let (year, month, day) = found.captures.map(int)
  if month < 1 or month > 12 or day < 1 or day > 31 { return none }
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
  else if format == "money" { format-money(value, digits: digits, currency: currency) }
  else if format == "percent" { format-percent(value, digits: digits) }
  else if format == "date" { format-date(value) }
  else if type(value) == str { value }
  else if type(value) in (int, float) { format-number(value, digits: digits) }
  else { none }
}
#set page(paper: "a4", margin: (top: 24mm, right: 18mm, bottom: 28mm, left: 18mm), fill: rgb("#ffffff"), header: context if counter(page).get().first() == 1 [] else [Facture #field("invoice.number"), suite], footer: [Atelier Moreau SARL, capital 10 000 EUR, SIRET 812 345 678 00021, TVA FR42 812345678 \ IBAN FR76 3000 4000 0312 3456 7890 143, BIC BNPAFRPP

#context { "Page " + str(counter(page).get().first()) + " sur " + str(counter(page).final().first()) }])

#grid(
  columns: (1fr, 1fr),
  [#align(left)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1 1\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==\" x=\"0\" y=\"0\" width=\"1\" height=\"1\" preserveAspectRatio=\"none\"/></svg>"), format: "svg", height: 36pt)]],
  [#align(right)[Atelier Moreau \ 8 rue des Capucins \ 69001 Lyon, France]],
)

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Facture N° #field("invoice.number")]]

#grid(
  columns: (1fr, 1fr),
  column-gutter: 2em,
  [#strong[Facturé à]

#field("client.name")

#if present("client.attention") [À l'attention de #field("client.attention")]

#field("client.street")

#field("client.city"), #field("client.country")

#if present("client.vatNumber") [TVA #field("client.vatNumber")]],
  [#table(
  columns: 2,
  [N° de facture], [#field("invoice.number")],
  [Date d'émission], [#field("invoice.issueDate", format: "date")],
  [Date d'échéance], [#field("invoice.dueDate", format: "date")],
  ..if present("invoice.purchaseOrder") {(
    [Bon de commande],
    [#field("invoice.purchaseOrder")],
  )},
  [Projet], [#field("invoice.project")],
)],
)

#table(
  columns: 5,
  align: (right, left, right, right, right),
  table.header([\#], [Désignation], [Qté], [Prix unitaire], [Montant]),
  ..for (row-number, row) in rows("items").enumerate(start: 1) {(
    table.cell(breakable: false)[#str(row-number)],
    table.cell(breakable: false)[#field("description", from: row) \ #emph[#field("detail", from: row)]],
    table.cell(breakable: false)[#field("quantity", from: row, format: "number")],
    table.cell(breakable: false)[#field("unitPrice", from: row, format: "amount")],
    table.cell(breakable: false)[#field("amount", from: row, format: "amount")],
  )},
)

#align(right)[#table(
  columns: 2,
  align: (left, right),
  [Sous-total], [#field("subtotal", format: "money", currency: "EUR")],
  ..for row in rows("taxes") {(
    table.cell(breakable: false)[TVA #field("rate", from: row, format: "percent")],
    table.cell(breakable: false)[#field("amount", from: row, format: "money", currency: "EUR")],
  )},
  [#strong[Total]], [#strong[#field("total", format: "money", currency: "EUR")]],
  ..if present("payment") {(
    [Payé le #field("payment.date", format: "date")],
    [−#field("payment.amount", format: "money", currency: "EUR")],
    [Reste à payer],
    [#field("payment.balanceDue", format: "money", currency: "EUR")],
  )},
)]

#if present("payment") [#block(fill: rgb("#f0fdf4"), stroke: (left: 3pt + rgb("#16a34a")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#strong[PAYÉ] #field("payment.date", format: "date")]]

Paiement à 30 jours de la date d'émission, par virement. Tout retard entraîne une pénalité de trois fois le taux d'intérêt légal.

Merci de votre confiance.
