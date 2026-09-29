#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Hg]]

Mark 1

== Hg

Mark 2

=== Hg

Mark 3

Hg

Mark 4

= Hg

Mark 5

#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Hg]

Mark 6

#list(marker: [•], [Hg])

Mark 7

#list(marker: [], [☐ Hg])

Mark 8

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [Hg],
  [Hg],
)

Mark 9

#columns(2)[Hg]

Mark 10

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[Hg]] <place-cleared-13>]]

Mark 11

#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))

Mark 12

Hg

Mark 13

#align(center)[#block(width: 100%, height: 8em)[] <blk-cleared-17>]

Mark 14

#align(center)[#block(width: 100%, height: 8em)[] <blk-cleared-18>]

Mark 15

#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([], [], table.hline(stroke: 1pt + table-ink)),
  [], [],
  [], [],
)

Mark 16

#align(center)[#block(width: 100%, height: 8em)[] <blk-cleared-20>]

Mark 17

#align(center)[#block(width: 100%, height: 8em)[] <blk-cleared-21>]

Mark 18

#block(width: 100%, height: 2.5em)[] <blk-cleared-22>

Mark 19

#raw(block: true, lang: none, "Hg")

Mark 20

#block(width: 100%, height: 2.5em)[] <blk-cleared-24>

Mark 21

#grid(
  columns: (1fr, 1fr),
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-cleared-29>]],
  [Hg],
)

Mark 22

#hide[#block(width: 100%)[X#metadata(none)] <blk-cleared-32>]

Mark 23

#columns(2)[#hide[#block(width: 100%)[X#metadata(none)] <blk-cleared-33>]]

Mark 24

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X]]]] <place-cleared-34>]]

Mark 25

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[Hg] <place-cleared-35>]]

Mark 26

#grid(
  columns: (1fr, 1fr),
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-cleared-38>]],
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-cleared-39>]],
)

Mark 27

#block(sticky: true, below: 0pt)[#place(left, dx: 0mm, dy: 0mm)[#box[#hide[#block(width: 100%)[X]]] <place-cleared-40>]]

Mark 28
