// Fonts: Inter, Libertinus Serif (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#2dcea8")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Inter", fill: rgb("#374151"), size: 12pt)
#set par(justify: true)
#show heading: set par(justify: false)
#set document(title: "Doc")
#set heading(numbering: "1.1")
#show heading.where(level: 1): it => [#v(30pt, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(font: "Libertinus Serif", size: 24pt, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(14pt, weak: true)]
#show heading.where(level: 2): it => [#v(20pt, weak: true)#block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 16pt, weight: 600, fill: rgb("#111827"), style: "italic")[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 0.72em, weight: 700, fill: accent, tracking: 0.08em)[#if it.numbering != none [#counter(heading).display(it.numbering) ]#upper(it.body)]]#v(9pt, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

#block(eval("#block(height: 666pt)[Top 1]", mode: "markup"))

= Head 1

Body 1

#pagebreak()

#block(eval("#block(height: 686pt)[Top 2]", mode: "markup"))

== Head 2

Body 2

#pagebreak()

#block(eval("#block(height: 700pt)[Top 3]", mode: "markup"))

=== Head 3

Body 3

#pagebreak()

#block(eval("#block(height: 695pt)[Top 4]", mode: "markup"))

#block(sticky: true, width: 100%, above: 11pt)[== Head 4]

Body 4
