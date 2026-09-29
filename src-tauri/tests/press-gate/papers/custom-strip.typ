// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 5000mm, height: 20mm, margin: (top: 2.5mm, right: 2.5mm, bottom: 2.5mm, left: 2.5mm), fill: rgb("#ffffff"))

custom-strip
