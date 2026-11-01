#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Logo sheet")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[#field("fair.name")]]

#align(center)[#data-image("fair.poster", fallback: none, width: 30%)]

#{
  let printed-rows = rows("exhibitors").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for (row-index, row) in printed-rows {(
    [#block(breakable: false, width: 100%)[#flow-item-marker(left, dx: 60mm, dy: 0mm)[#box[#box[#box(width: 20mm, height: 10mm, clip: true)[#data-image("logo", from: row, fallback: image("/assets/7d53cd57942aca5095c678b02269b0e7.png", width: 100%, height: 100%, fit: "contain"), width: 100%, height: 100%, fit: "contain")]] <place-card-logo>]#label("rep-exhibitor-cards-" + str(row-index))]

=== #field("name", from: row)]#label("rep-exhibitor-cards-" + str(row-index))],
  )},
)]
}

#{
  let printed-rows = rows("photos").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (30mm,),
  row-gutter: 1.2em,
  ..for (row-index, row) in printed-rows {
    let row-copy = label("rep-photos-row-" + str(row-index))
    (
      [#block(breakable: false)[#align(center)[#data-image(none, from: row, fallback: image("/assets/7d53cd57942aca5095c678b02269b0e7.png", width: 50%), width: 50%)]]#row-copy],
    )
  },
)]
}
