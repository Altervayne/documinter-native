// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
// Typst paints in the order it lays out, so an item placed in the flow lies under the text after it. A flow item
// leaves only a marker at its anchor, sticky and of no height: the item, the width and alignment of the container
// it sits in, and its layer. The page draws it on that layer from the marker's position.
#let flow-item-marker(side, dx: 0pt, dy: 0pt, layer: "front", body) = block(sticky: true, below: 0pt, layout(size => [#metadata((layer: layer, width: size.width, align: align.alignment, side: side, dx: dx, dy: dy, body: body)) <flow-item>]))
// The flow items of this page on one layer, each in a block as wide as its container at its marker. A page region
// is laid out centered, so the container's alignment is set again.
#let flow-items(layer) = context {
  let page = here().page()
  for marker in query(<flow-item>) {
    let at = marker.location().position()
    let item = marker.value
    if at.page == page and item.layer == layer {
      place(top + left, dx: at.x, dy: at.y, block(width: item.width, { set align(item.align); place(item.side, dx: item.dx, dy: item.dy, item.body) }))
    }
  }
}
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: { accent-bar; flow-items("behind") }, foreground: flow-items("front"))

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

#hide[#quote(block: true)[#block(width: 100%)[X]]]

Mark 6

#hide[#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#block(width: 100%)[X]]]

Mark 7

#hide[#list(marker: [•], [#block(width: 100%)[X]])]

Mark 8

#hide[#list(marker: [], [#block(width: 100%)[☐ X]])]

Mark 9

#hide[#block(width: 100%)[X]]

Mark 10

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [#hide[#block(width: 100%)[X]]],
  [#hide[#block(width: 100%)[X]]],
)

Mark 11

#columns(2)[#hide[#block(width: 100%)[X]]]

Mark 12

#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X]]]]]

Mark 13

#align(center)[#line(length: 100%, stroke: 0.5pt + rgb("#9ca3af"))]

Mark 14

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 15

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 16

#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([], [], table.hline(stroke: 1pt + table-ink)),
  [], [],
  [], [],
)

Mark 17

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 18

#align(center)[#block(width: 100%, height: 8em)[]]

Mark 19

#block(width: 100%, height: 2.5em)[]

Mark 20

#hide[#block(width: 100%)[#raw(block: true, lang: none, "X")]]

Mark 21

#block(width: 100%, height: 2.5em)[]

Mark 22

#grid(
  columns: (1fr, 1fr),
  [#hide[#block(width: 100%)[X]]],
  [#hide[#block(width: 100%)[X]]],
)

Mark 23

#hide[#block(width: 100%)[X]]

Mark 24

#columns(2)[#hide[#block(width: 100%)[X]]]

Mark 25

#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X]]]]]

Mark 26

#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#hide[#block(width: 100%)[X]]]]

Mark 27

#grid(
  columns: (1fr, 1fr),
  [#hide[#block(width: 100%)[X]]],
  [#hide[#block(width: 100%)[X]]],
)

Mark 28

#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#hide[#block(width: 100%)[X]]]]

Mark 29
