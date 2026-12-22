// Fonts: Inter, Libertinus Serif (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 12pt)
#set par(justify: true)
#show heading: set par(justify: false)
#set document(title: "Doc")
#set heading(numbering: "1.1")
#show heading.where(level: 1): set text(font: "Libertinus Serif", size: 24pt)
#show heading.where(level: 1): set block(above: 30pt, below: 14pt)
#show heading.where(level: 1): it => block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#374151")), it)
#show heading.where(level: 2): set text(size: 16pt, style: "italic")
#show heading.where(level: 2): set block(above: 20pt, below: 9pt)
#show heading.where(level: 2): it => block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#374151")), it)
#show heading.where(level: 3): set text(weight: 700, fill: accent)
#show heading.where(level: 3): set block(below: 9pt)
#show heading.where(level: 3): it => block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + accent), it)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

#block(eval("#block(height: 666pt)[Top 1]", mode: "markup"))

= Head 1

Body 1

#pagebreak()

#block(eval("#block(height: 686pt)[Top 2]", mode: "markup"))

== Head 2

Body 2

#pagebreak()

#block(eval("#block(height: 693pt)[Top 3]", mode: "markup"))

=== Head 3

Body 3

#pagebreak()

#block(eval("#block(height: 695pt)[Top 4]", mode: "markup"))

#block(sticky: true, width: 100%, above: 11pt)[== Head 4]

Body 4
