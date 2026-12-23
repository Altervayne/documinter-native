// Fonts: Libertinus Serif (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#22303c"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#22303c")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Libertinus Serif", fill: rgb("#22303c"), size: 13pt)
#set par(justify: true, spacing: 9pt)
#show heading: set par(justify: false)
#set document(title: "Doc")
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show figure.caption: set text(size: 0.85em, fill: rgb("#6b7280"))
#show figure.caption: set par(justify: false)
#show figure.where(kind: table): set block(breakable: true)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 300mm, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

First

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 30%, figure(kind: image, caption: [#"Picturemark"], picture)) }]

Second

#context { figure(kind: table, caption: [#"Tablemark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([table-head], [N], table.hline(stroke: 1pt + table-ink)),
  [table-cell], [1],
)])) }

Third
