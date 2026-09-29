#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

Quarterly letter to the board.

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-row-left-text>]],
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-row-right-text>]],
)

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [Revenue rose in every region.

Costs held.],
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-pair-right-text>]],
)

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-hollow-left>]],
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-hollow-right>]],
)

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [Margins widened.],
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-half-right>]],
)

#flow-item-marker(left, dx: 90mm, dy: 12mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X#metadata(none)] <blk-stamp-text>]]] <place-stamp>]

The figures follow.
