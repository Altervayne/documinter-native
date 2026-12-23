// Fonts: Inter, Libertinus Serif (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show figure.caption: set text(font: "Libertinus Serif", size: 9pt, weight: 700, fill: accent, style: "italic")
#set figure(gap: 11pt)
#show figure.where(kind: table): set block(breakable: true)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 300mm, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

First

#block(width: 100%, below: 27pt)[#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 30%, figure(kind: image, caption: [#"Picturemark"], picture)) }]]

Second

#block(width: 100%, below: 27pt)[#context { figure(kind: table, caption: [#"Tablemark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([table-head], [N], table.hline(stroke: 1pt + table-ink)),
  [table-cell], [1],
)])) }]

Third
