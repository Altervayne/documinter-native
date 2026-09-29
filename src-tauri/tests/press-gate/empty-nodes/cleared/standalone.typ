// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

#hide[#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[#block(width: 100%)[X]]]]

Mark 1

#hide[#heading(level: 2, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X]]]

Mark 2

#hide[#heading(level: 3, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X]]]

Mark 3

#hide[#block(width: 100%)[X]]

Mark 4

#hide[#heading(level: 1, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X]]]

Mark 5

#hide[#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#block(width: 100%)[X]]]

Mark 6

#hide[#list(marker: [•], [#block(width: 100%)[X]])]

Mark 7

#hide[#list(marker: [], [#block(width: 100%)[☐ X]])]

Mark 8

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [#hide[#block(width: 100%)[X]]],
  [#hide[#block(width: 100%)[X]]],
)

Mark 9

#columns(2)[#hide[#block(width: 100%)[X]]]

Mark 10

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X]]]]]]

Mark 11

#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))

Mark 12

#hide[#block(width: 100%)[X]]

Mark 13

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 14

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 15

#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([], [], table.hline(stroke: 1pt + table-ink)),
  [], [],
  [], [],
)

Mark 16

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 17

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 18

#block(width: 100%, height: 2.5em)[]

Mark 19

#hide[#block(width: 100%)[#raw(block: true, lang: none, "X")]]

Mark 20

#block(width: 100%, height: 2.5em)[]

Mark 21

#grid(
  columns: (1fr, 1fr),
  [#hide[#block(width: 100%)[X]]],
  [#hide[#block(width: 100%)[X]]],
)

Mark 22

#hide[#block(width: 100%)[X]]

Mark 23

#columns(2)[#hide[#block(width: 100%)[X]]]

Mark 24

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X]]]]]]

Mark 25

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#hide[#block(width: 100%)[X]]]]]

Mark 26

#grid(
  columns: (1fr, 1fr),
  [#hide[#block(width: 100%)[X]]],
  [#hide[#block(width: 100%)[X]]],
)

Mark 27

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#hide[#block(width: 100%)[X]]]]]

Mark 28
