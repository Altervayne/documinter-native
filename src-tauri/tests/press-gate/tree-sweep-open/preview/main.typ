#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Tree invoice")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a5", margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"))

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Invoice #field("invoice.number")]]

#field("customer.name"), #field("customer.address")

Issued #field("invoice.issued", format: "date"), due #field("invoice.due", format: "date")

#table(
  columns: (0pt, auto, 1fr, auto),
  align: (left, left, left, right),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header(table.cell(stroke: none)[], [No.], [Description], [Total], table.hline(stroke: 1pt + table-ink)),
  ..for entry in tree-rows(rows("lines"), key: "sub_lines", shown: (item, depth) => not not-printed(item), open-depth: 3, keep: true, keep-last: true) {
    let row = entry.line
    let row-number = entry.number.last()
    let row-level = entry.depth + 1
    let row-outline = numbering("1.1.1", ..entry.number)
    let row-copy = label("rep-invoice-lines-" + entry.path.map(str).join("."))
    let row-open = "tree-open-invoice-lines-" + entry.path.map(str).join(".")
    let row-top = if entry.close == none { (:) } else { (top: none) }
    let row-cells = (
    table.cell(breakable: false, stroke: row-top)[#block[#open-cell(entry, row-open + "/0")[#when(top-level(row, row-level), bold: true)[#{ let outline-text = row-outline.replace(".", ".\u{200b}"); if row-level > 12 { box(width: 60mm, outline-text) } else { outline-text } }]]]#row-copy],
    table.cell(breakable: false, stroke: row-top)[#block[#open-cell(entry, row-open + "/1")[#pad(left: calc.min(entry.depth, 5) * 5mm)[#when(top-level(row, row-level), bold: true)[#field("label", from: row)]]]]#row-copy],
    table.cell(breakable: false, stroke: row-top)[#block[#open-cell(entry, row-open + "/2", repeat: none)[#when(top-level(row, row-level), bold: true)[#field("total", from: row, format: "amount")]]]#row-copy],
    )
    (
    ..tree-close(entry, 4),
    ..if entry.open {(table.header(level: entry.depth + 2, table.cell(stroke: none)[], ..row-cells),)} else {tree-keep(entry) + row-cells},
  )},
  ..if rows("lines").any(item => ((item, depth) => not not-printed(item))(item, 0)) {()} else {(table.cell(stroke: none)[],)}, [#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])], [Total due], [#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])],
)
