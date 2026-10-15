#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Exhibitor guide")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 22mm, left: 20mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Exhibitor guide]]

#field("fair.name"), #field("fair.city"), #field("fair.dates")\.

= Exhibitors

#pagebreak()

= Featured papers

#{
  let printed-rows = rows("papers").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (auto, auto, 1fr, auto),
  column-gutter: 0pt,
  inset: (x: 4mm / 2),
  row-gutter: 2mm,
  stroke: rgb(0, 0, 0, 0),
  ..for (row-number, (row-index, row)) in printed-rows.enumerate(start: 1) {
    let row-copy = label("rep-papers-row-" + str(row-index))
    (
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block[#str(row-number)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block[#field("name", from: row)

#field("maker", from: row)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block[#field("weights", from: row)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) }, align: right)[#block[#field("price", from: row, format: "money", currency: "EUR")]#row-copy],
    )
  },
)]
}
