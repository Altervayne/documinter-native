// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 220mm, height: 110mm, margin: (top: 13mm, right: 13mm, bottom: 13mm, left: 13mm), fill: rgb("#ffffff"))

dl-landscape
