// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "iso-c5", margin: (top: 19.5mm, right: 19.5mm, bottom: 19.5mm, left: 19.5mm), fill: rgb("#ffffff"), flipped: true)

iso-c5-landscape
