// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> lettre-de-motivation-atelier-brune.typ
// Data: the sample written below, or a file with typst compile --input data=<file.json> lettre-de-motivation-atelier-brune.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 10.5pt, lang: "fr")
#set par(justify: true)
#show heading: set par(justify: false)
#set document(title: "Lettre de motivation - Atelier Brune")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
// Data: the JSON file named by `--input data=<path>` (relative to this file), else the sample written here.
#let data = json(sys.inputs.at("data", default: bytes("{\n  \"company\": \"Atelier Brune\",\n  \"contact\": \"Mme Claire Brune\",\n  \"street\": \"8 quai Saint-Vincent\",\n  \"city\": \"69001 Lyon\",\n  \"job_title\": \"designer produit\"\n}\n")))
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
#set page(paper: "a4", margin: (top: 20mm, right: 25mm, bottom: 20mm, left: 25mm), fill: rgb("#ffffff"), footer: [#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))

#align(center)[#set par(justify: false)
#text(fill: rgb("#6b7380"))[Hélène Martin]#text(fill: rgb("#6b7380"))[ · ]#text(fill: rgb("#6b7380"))[Designer produit]#text(fill: rgb("#6b7380"))[ · ]#text(fill: rgb("#6b7380"))[h.martin\@exemple.fr]]], foreground: context if here().page() == 1 [#place(top + left, dx: 25mm, dy: 20mm)[#box[#box(width: 72mm)[#hide[#block(width: 100%)[X]]]]]

#place(top + left, dx: 112mm, dy: 48mm)[#box[#box(width: 74mm)[#field("company") \ À l'attention de #field("contact") \ #field("street") \ #field("city")]]]])
#v(90mm - 20mm)

#block(width: 100%, below: 19.84pt)[#align(right)[#set par(justify: false)
#hide[#block(width: 100%)[X]]]]

#block(width: 100%, below: 17.01pt)[#hide[#block(width: 100%)[X]]]

#block(width: 100%, below: 9.92pt)[Madame, Monsieur,]

#block(width: 100%, below: 9.92pt)[Designer produit depuis six ans, j'accompagne des ateliers et de petites marques dans la conception d'objets du quotidien, du premier croquis à la mise en production. C'est avec un vif intérêt que j'ai découvert votre offre, et je souhaite aujourd'hui rejoindre #field("company")\.]

#block(width: 100%, below: 9.92pt)[Chez Maison Ferrand, j'ai dirigé la refonte d'une gamme de luminaires vendue dans quarante boutiques, en travaillant au plus près des artisans pour tenir les coûts sans rien céder sur la qualité. J'y ai appris à défendre un dessin devant un atelier comme devant un client.]

#block(width: 100%, below: 9.92pt)[Votre manière de travailler le bois et le métal en petites séries me parle tout particulièrement. Je serais heureuse d'en discuter avec vous lors d'un entretien, à la date qui vous conviendra.]

#block(width: 100%, below: 11.34pt)[Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.]

#block(width: 100%, below: 2.83pt)[#align(left)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"176\" height=\"60\" viewBox=\"0 0 176 60\"><path d=\"M6 42 C 20 8, 34 8, 30 38 S 52 52, 62 26 S 84 14, 92 40 S 120 46, 132 22 S 158 18, 170 34\" fill=\"none\" stroke=\"#1b2a4a\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></svg>"), format: "svg", width: 28%)]]

#block(width: 100%, below: 19.84pt)[Hélène Martin]

#block(width: 100%, below: 0pt)[#emph[Pièce jointe : curriculum vitae]]
