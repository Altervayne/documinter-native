// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 600mm, margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"), background: accent-bar)

#block(sticky: true, breakable: false, below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Title]]

Between 0

#block(sticky: true, breakable: false, width: 100%, above: 24.64pt, below: 15.4pt)[= Head one]

Between 1

#block(sticky: true, breakable: false, width: 100%, above: 23.1pt, below: 7.92pt)[== Head two]

Between 2

#block(sticky: true, breakable: false, width: 100%, above: 13.75pt, below: 4.4pt)[=== Head three]

Between 3

#block(sticky: true, breakable: false, width: 100%)[Paragraph]

Between 4

#block(sticky: true, breakable: false, width: 100%, above: 5pt)[Own space]

Between 5

#block(sticky: true, breakable: false, width: 100%)[#align(right)[#block(width: 60%)[Narrow plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words plain words]]]

Between 6

#block(sticky: true, breakable: false, width: 100%, above: 26.4pt, below: 19.8pt)[#quote(block: true)[Quoted]]

Between 7

#block(sticky: true, breakable: false, width: 100%)[#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Called out]]

Between 8

#block(sticky: true, breakable: false, width: 100%)[#list(marker: [•], [Listed])]

Between 9

#block(sticky: true, breakable: false, width: 100%)[#table(
  columns: (1fr,),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Column], table.hline(stroke: 1pt + table-ink)),
  [Cell],
)]

Between 10
