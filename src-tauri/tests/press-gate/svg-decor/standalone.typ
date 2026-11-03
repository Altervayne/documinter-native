// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 45mm, right: 25mm, bottom: 50mm, left: 25mm), fill: rgb("#ffffff"), background: [#place(top + left, dx: 33mm, dy: 40mm)[#box[#box(width: 144mm, height: 81mm, clip: true)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"160\" height=\"90\" viewBox=\"0 0 160 90\"><rect width=\"160\" height=\"90\" fill=\"#dbe7f3\"/><path d=\"M10 80 L50 20 L90 80 Z\" fill=\"#1b365d\"/><circle cx=\"120\" cy=\"55\" r=\"22\" fill=\"#e5b84c\"/></svg>"), format: "svg", width: 100%, height: 100%, fit: "cover")]]]])

The emblem sits on the page template behind the text. It is drawn from its own file as a vector image, so the panel, the triangle and the disc stay sharp at any zoom and print as paths in the PDF.
