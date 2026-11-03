#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "fr")
#set document(title: "Facture en arbre")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 18mm, bottom: 22mm, left: 18mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Facture #field("invoice.number")]]

#field("customer.name"), #field("customer.address")

Émise le #field("invoice.issued", format: "date"), à régler le #field("invoice.due", format: "date")

#table(
  columns: (0pt, auto, 1fr, auto, auto),
  align: (left, left, left, right, right),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [N°], [Désignation], [Qté], [Montant], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => not not-printed(item), keep: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.a.i", ..entry.number)
    let row-outline-path = numbering("1.1.1", ..entry.number)
    let row-copy = label("rep-invoice-lines-" + entry.path.map(str).join("."))
    (
    ..tree-keep(entry),
    table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#{ let outline-text = row-outline.replace(".", ".\u{200b}"); if row-level > 12 { box(width: 60mm, outline-text) } else { outline-text } }]]#row-copy],
    table.cell(breakable: false)[#block[#pad(left: calc.min(entry.depth, 5) * 5mm)[#when(top-level(row, row-level), bold: true)[#field("label", from: row)]]]#row-copy],
    table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#field("qty", from: row, format: "number")]]#row-copy],
    table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#field("total", from: row, format: "amount")]]#row-copy],
  )},
)
