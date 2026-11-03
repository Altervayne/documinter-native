// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 45mm, right: 25mm, bottom: 50mm, left: 25mm), fill: rgb("#ffffff"), background: [#place(top + left, dx: 33mm, dy: 40mm)[#box[#box(width: 144mm, height: 81mm, clip: true)[#image("assets/6489f3d03b35a0ad290c67d6de88025b.svg", width: 100%, height: 100%, fit: "cover")]]]])

The emblem sits on the page template behind the text. It is drawn from its own file as a vector image, so the panel, the triangle and the disc stay sharp at any zoom and print as paths in the PDF.
