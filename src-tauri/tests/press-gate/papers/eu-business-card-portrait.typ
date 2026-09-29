// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "eu-business-card", margin: (top: 6.5mm, right: 6.5mm, bottom: 6.5mm, left: 6.5mm), fill: rgb("#ffffff"), flipped: true)

eu-business-card-portrait
