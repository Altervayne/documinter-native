#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Brand sheet")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[#field("sheet.title")]]

#{
  let printed-rows = rows("brands").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,) * 2,
  gutter: 4mm,
  ..for (row-index, row) in printed-rows {(
    [#block(breakable: false, width: 100%)[#flow-item-marker(left, dx: 50mm, dy: 0mm)[#box[#box[#box(width: 14mm, height: 8mm, stroke: 2pt + color-at("brand", from: row, fallback: rgb("#000000")), fill: color-at("tint", from: row, fallback: rgb("#eeeeee")))[#hide[#block(width: 100%)[X]]]] <place-card-swatch>]#label("rep-brand-cards-" + str(row-index))]

#flow-item-marker(left, dx: 66mm, dy: 0mm)[#box[#box[#box(width: 8mm, height: 8mm, stroke: { let paint = color-at("brand", from: row); if paint == none { none } else { 1pt + paint } })[#hide[#block(width: 100%)[X]]]] <place-card-outline>]#label("rep-brand-cards-" + str(row-index))]

=== #field("name", from: row)

#block(fill: { let paint = color-at("brand", from: row); if paint == none { rgb("#fffbeb") } else { color.mix((paint, 12%), (rgb("#ffffff"), 88%), space: rgb) } }, stroke: (left: 3pt + color-at("brand", from: row, fallback: rgb("#d97706"))), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[Brand color]]#label("rep-brand-cards-" + str(row-index))],
  )},
)]
}

#{
  let printed-rows = rows("papers").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (12mm, 1fr, 12mm),
  column-gutter: 3mm,
  row-gutter: 1.2em,
  ..for (row-index, row) in printed-rows {
    let row-copy = label("rep-paper-row-" + str(row-index))
    (
      grid.cell(fill: color-at("color", from: row))[#block(breakable: false)[#hide[#block(width: 100%)[X#metadata(none)] <blk-paper-swatch>]]#row-copy],
      grid.cell(fill: rgb("#fafafa"))[#block(breakable: false)[#field("name", from: row)]#row-copy],
      grid.cell(fill: color-at("sheet.accent", fallback: rgb("#f4f4f4")))[#block(breakable: false)[#hide[#block(width: 100%)[X#metadata(none)] <blk-paper-accent>]]#row-copy],
    )
  },
)]
}

#{
  let printed-rows = rows("tiles").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (10mm, 1fr),
  row-gutter: 1.2em,
  ..for (row-index, row) in printed-rows {
    let row-copy = label("rep-tiles-row-" + str(row-index))
    (
      grid.cell(fill: color-at(none, from: row))[#block(breakable: false)[#hide[#block(width: 100%)[X#metadata(none)] <blk-tile-swatch>]]#row-copy],
      [#block(breakable: false)[#field(none, from: row)]#row-copy],
    )
  },
)]
}

#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([Paper], [Color], table.hline(stroke: 1pt + table-ink)),
  ..for row in rows("papers") {(
    table.cell(breakable: false, stroke: (bottom: 0.5pt + color-at("color", from: row, fallback: table-rule)))[#field("name", from: row)],
    table.cell(breakable: false, stroke: (bottom: 0.5pt + color-at("color", from: row, fallback: table-rule)))[#field("color", from: row)],
  )},
)

#table(
  columns: (1fr, 1fr),
  stroke: 0.5pt + color-at("sheet.accent", fallback: table-rule),
  table.header([Sheet], [Accent], table.hline(stroke: 1pt + color-at("sheet.accent", fallback: table-ink))),
  [#field("sheet.title")], [#field("sheet.accent")],
)
