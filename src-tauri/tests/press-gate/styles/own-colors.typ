// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#1f5f4f")
#set text(font: "Inter", fill: rgb("#22303c"))
#set document(title: "Doc")
#show heading.where(level: 1): set text(fill: rgb("#44506b"))
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 300mm, margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700, fill: rgb("#44506b"))[#text(fill: rgb("#1e3a8a"))[Titlemark]]]

#text(fill: rgb("#7f1d1d"))[Ownmark]

#text(fill: accent)[Accentmark]

= #text(fill: rgb("#14532d"))[Headmark]

#quote(block: true)[#text(fill: rgb("#831843"))[Quotemark]]

#text(fill: rgb("#6d28d9"))[Basemark #text(fill: rgb("#b45309"))[Pinnedmark] #text(fill: accent)[Wordaccent]]

Aftermark
