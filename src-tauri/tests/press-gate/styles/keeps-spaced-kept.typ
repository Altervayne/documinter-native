// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#set text(font: "Inter", fill: rgb("#374151"))
#set par(justify: true, spacing: 8pt)
#show heading: set par(justify: false)
#set document(title: "Doc")
#show heading.where(level: 1): set block(above: 20pt)
#show heading.where(level: 2): set text(size: 15pt)
#show heading.where(level: 2): set block(above: 15.84pt, below: 8.25pt)
#show quote.where(block: true): set block(below: 14pt)
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 600mm, margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"))

#block(sticky: true, breakable: false, below: 0.8em)[#set par(justify: false)
#text(size: 1.6em, weight: 700)[Title]]

Between 0

#block(sticky: true, breakable: false, width: 100%, above: 20pt, below: 8.25pt)[= Head one]

Between 1

#block(sticky: true, breakable: false, width: 100%, above: 15.84pt, below: 8.25pt)[== Head two]

Between 2

#block(sticky: true, breakable: false, width: 100%, above: 15.84pt, below: 8.25pt)[=== Head three]

Between 3

#block(sticky: true, breakable: false, width: 100%, above: 8pt, below: 8pt)[Paragraph]

Between 4

#block(sticky: true, breakable: false, width: 100%, above: 5pt, below: 8pt)[Own space]

Between 5

#block(sticky: true, breakable: false, width: 100%, above: 8pt, below: 8pt)[#align(right)[#set par(justify: false)
#block(width: 60%)[Narrow plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words]]]

Between 6

#block(sticky: true, breakable: false, width: 100%, above: 26.4pt, below: 14pt)[#quote(block: true)[Quoted]]

Between 7

#block(sticky: true, breakable: false, width: 100%, above: 8pt, below: 8pt)[#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Called out]]

Between 8

#block(sticky: true, breakable: false, width: 100%, above: 8pt, below: 8pt)[#list(marker: [•], [Listed])]

Between 9

#block(sticky: true, breakable: false, width: 100%, above: 8pt, below: 8pt)[#table(
  columns: (1fr,),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Column], table.hline(stroke: 1pt + table-ink)),
  [Cell],
)]

Between 10
