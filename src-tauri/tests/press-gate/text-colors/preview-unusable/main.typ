#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#22303c"), size: 10pt, lang: "en")
#set document(title: "Work sheet")
#show heading.where(level: 1): set text(fill: accent)
#show quote.where(block: true): set text(fill: rgb("#44506b"))
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700, fill: accent)[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Worksheet]]]

= Accented

#text(fill: rgb("#445566"))[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Owned #text(fill: rgb("#aa1100"))[Picked]]]

#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Followed]

#quote(block: true)[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[Quoted]]

#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[#when(rule-1, fill: rgb("#e65100"))[Ruled]]

#{
  let printed-rows = rows("jobs").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for (row-index, row) in printed-rows {(
    [#block(breakable: false, width: 100%)[#text(..{ let paint = color-at("color", from: row); if paint != none { (fill: paint) } })[#field("name", from: row)]]#label("rep-jobs-" + str(row-index))],
  )},
)]
}

#table(
  columns: (0pt, 1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [Heading], [State], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("jobs"), key: "steps", keep: true, keep-last: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.1.1", ..entry.number)
    let row-copy = label("rep-job-table-" + entry.path.map(str).join("."))
    (
    ..tree-keep(entry),
    table.cell(breakable: false)[#block[#pad(left: calc.min(entry.depth, 5) * 5mm)[#text(fill: rgb("#5d4037"))[#text(..{ let paint = color-at("color", from: row); if paint != none { (fill: paint) } })[#when(rule-2(row), fill: rgb("#00695c"))[#field("line", from: row)]]]]]#row-copy],
    table.cell(breakable: false)[#block[#text(fill: rgb("#5d4037"))[#text(..{ let paint = color-at("color", from: row); if paint != none { (fill: paint) } })[#when(rule-2(row), fill: rgb("#00695c"))[#when(rule-2(row), fill: rgb("#4a148c"))[State #field("line", from: row)]]]]]#row-copy],
  )},
  ..if rows("jobs").len() > 0 {()} else {(table.cell(stroke: none)[],)}, [Closing], [row],
)

#table(
  columns: (1fr,),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([Topped], table.hline(stroke: 1pt + table-ink)),
  ..for row in rows("jobs") {(
    table.cell(breakable: false)[#text(fill: accent)[Plainly]],
  )},
  [Ended],
)
