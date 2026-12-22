#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Exhibitor guide")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 22mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Exhibitor guide]]

#field("fair.name"), #field("fair.city"), #field("fair.dates")\.

= Exhibitors

#{
  let printed-rows = rows("exhibitors").enumerate()
  if printed-rows.len() > 0 [#block(width: 100%, above: 10pt)[#grid(
  columns: (1fr,) * 2,
  gutter: 4mm,
  ..for (row-number, (row-index, row)) in printed-rows.enumerate(start: 1) {(
    [#block(breakable: false, width: 100%, inset: 2.5mm, radius: 2pt, ..if featured(row) { (fill: rgb("#f6f1e4")) })[#flow-item-marker(left, dx: 56mm, dy: 0.5mm)[#box[#box[#box(width: 20mm, height: 7mm, stroke: 0.75pt + rgb("#2f6b4f"), radius: 1.5mm, inset: 1mm)[#align(center + horizon)[Hall #field("hall", from: row)]]] <place-card-badge>]#label("rep-exhibitor-cards-" + str(row-index))]

=== #str(row-number)\. #field("name", from: row)

Stand #field("stand", from: row), Hall #field("hall", from: row)

#field("description", from: row)

#if rule-1(row) [#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Fair offer: #field("offer", from: row)]]]#label("rep-exhibitor-cards-" + str(row-index))],
  )},
)]]
}

#pagebreak()

= Featured papers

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
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#field("name", from: row)

#field("maker", from: row)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) })[#block(breakable: false)[#field("weights", from: row)]#row-copy],
      grid.cell(..if premium(row) { (fill: rgb("#eef1f0")) }, align: right)[#block(breakable: false)[#field("price", from: row, format: "money", currency: "EUR")]#row-copy],
      grid.cell(inset: 0pt, stroke: (right: none, top: none, bottom: none), ..if premium(row) { (fill: rgb("#eef1f0")) })[],
    )
  },
)]]
}
