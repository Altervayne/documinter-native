#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Paper list")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 22mm, left: 20mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Paper list]]

#grid(
  columns: (auto, auto, 1fr, auto),
  column-gutter: 4mm,
  stroke: rgb(0, 0, 0, 0),
  [No.],
  [#hide[#block[X#metadata(none)] <blk-legend-name>]],
  [Weights in grams per square metre],
  grid.cell(align: right)[Price],
)

#{
  let printed-rows = rows("papers").enumerate()
  if printed-rows.len() > 0 [#pad(x: -2mm, y: -2mm / 2)[#grid(
  columns: (2mm, auto, auto, 1fr, auto, 2mm),
  column-gutter: 0pt,
  inset: (x: 4mm / 2, y: 2mm / 2),
  row-gutter: 0pt,
  stroke: rgb(0, 0, 0, 0),
  ..for (row-number, (row-index, row)) in printed-rows.enumerate(start: 1) {
    let row-copy = label("rep-papers-row-" + str(row-index))
    (
      grid.cell(inset: 0pt, stroke: (left: none, top: none, bottom: none), ..if premium(row) { (fill: rgb("#eef1f0")) })[],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#str(row-number)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#hide[#block[X#metadata(none)] <blk-paper-name>]]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#field("weights", from: row)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) }, align: right)[#block(breakable: false)[#field("price", from: row, format: "money", currency: "EUR")]#row-copy],
      grid.cell(inset: 0pt, stroke: (right: none, top: none, bottom: none), ..if premium(row) { (fill: rgb("#eef1f0")) })[],
    )
  },
)]]
}
