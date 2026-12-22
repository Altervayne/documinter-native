// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

#block(eval("#block(height: 687pt)[Top 1]", mode: "markup"))

= Head 1

Body 1

#pagebreak()

#block(eval("#block(height: 693pt)[Top 2]", mode: "markup"))

== Head 2

Body 2

#pagebreak()

#block(eval("#block(height: 696pt)[Top 3]", mode: "markup"))

=== Head 3

Body 3

#pagebreak()

#block(eval("#block(height: 698pt)[Top 4]", mode: "markup"))

#block(sticky: true, width: 100%, above: 11pt)[== Head 4]

Body 4
