#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Tree invoice")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 18mm, bottom: 22mm, left: 18mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Invoice #field("invoice.number")]]

#field("customer.name"), #field("customer.address")

Issued #field("invoice.issued", format: "date"), due #field("invoice.due", format: "date")

#table(
  columns: (0pt, auto, 1fr, auto, auto),
  align: (left, left, left, right, right),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [No.], [Description], [Qty], [Total], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => billed-lines(item) and not bills-nothing(item), keep: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.1.1", ..entry.number)
    let row-copy = label("rep-invoice-lines-" + entry.path.map(str).join("."))
    (
    ..tree-keep(entry),
    table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#{ let outline-text = row-outline.replace(".", ".\u{200b}"); if row-level > 12 { box(width: 60mm, outline-text) } else { outline-text } }]]#row-copy],
    table.cell(breakable: false)[#block[#pad(left: calc.min(entry.depth, 5) * 5mm)[#when(top-level(row, row-level), bold: true)[#field("label", from: row)]]]#row-copy],
    table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#field("qty", from: row, format: "number")]]#row-copy],
    table.cell(breakable: false)[#block[#when(top-level(row, row-level), bold: true)[#field("total", from: row, format: "amount")]]#row-copy],
  )},
)

== Large orders

#table(
  columns: (auto, 1fr, auto),
  align: (left, left, right),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([\#], [Description], [Total], table.hline(stroke: 1pt + table-ink)),
  ..for (row-number, row) in rows("lines").filter(item => large-orders(item, 1) and not over-a-thousand(item)).enumerate(start: 1) {(
    table.cell(breakable: false)[#str(row-number)],
    table.cell(breakable: false)[#field("label", from: row)],
    table.cell(breakable: false)[#field("total", from: row, format: "amount")],
  )},
)
