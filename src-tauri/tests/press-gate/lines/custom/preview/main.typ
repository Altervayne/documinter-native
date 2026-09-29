#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Invoice")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 24mm, right: 18mm, bottom: 28mm, left: 18mm), fill: rgb("#ffffff"), header: context if here().page() > 1 { include "/master/invoice-master/following/header.typ" }, footer: context include "/master/invoice-master/every/footer.typ", background: context { if here().page() == 1 { include "/master/invoice-master/first/background.typ" }; flow-items("behind") }, foreground: flow-items("front"))

#grid(
  columns: (1fr, 1fr),
  [#align(left)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1 1\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==\" x=\"0\" y=\"0\" width=\"1\" height=\"1\" preserveAspectRatio=\"none\"/></svg>"), format: "svg", height: 36pt)]],
  [#align(right)[Atelier Moreau \ 8 rue des Capucins \ 69001 Lyon, France]],
)

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Invoice No. #field("invoice.number")]]

#if overdue [#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#text(fill: rgb("#b3261e"))[#strong[OVERDUE]]] <place-overdue-stamp>]]

#grid(
  columns: (1fr, 1fr),
  column-gutter: 2em,
  [#strong[Bill to]

#field("client.name")

#if rule-1 [Attn. #field("client.attention")]

#field("client.street")

#field("client.city"), #field("client.country")

#if rule-2 [VAT #field("client.vatNumber")]],
  [#table(
  columns: (auto, auto),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  [Invoice no.], [#field("invoice.number")],
  [Issue date], [#field("invoice.issueDate", format: "date")],
  [Due date], [#field("invoice.dueDate", format: "date")],
  ..if rule-3 {(
    [Purchase order],
    [#field("invoice.purchaseOrder")],
  )},
  [Project], [#field("invoice.project")],
)],
)

#table(
  columns: (auto, 1fr, auto, auto, auto),
  align: (right, left, right, right, right),
  stroke: rgb(0, 0, 0, 0),
  table.hline(stroke: 2pt + accent),
  table.header([\#], table.cell(stroke: (left: 0.5pt + table-rule))[Description], [Qty], [Unit price], [Amount], table.hline(stroke: 1pt + table-ink)),
  ..for (row-number, row) in rows("items").enumerate(start: 1) {(
    ..if row-number > 1 {(table.hline(stroke: 0.5pt + table-rule),)},
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#str(row-number)]],
    table.cell(breakable: false, stroke: (left: 0.5pt + table-rule))[#when(large-amount(row), bold: true)[#field("description", from: row) \ #emph[#field("detail", from: row)]]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("quantity", from: row, format: "number")]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("unitPrice", from: row, format: "amount")]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("amount", from: row, format: "amount")]],
  )},
  table.hline(stroke: 2pt + accent),
)

#align(right)[#table(
  columns: (auto, auto),
  align: (left, right),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  [Subtotal], [#field("subtotal", format: "money", currency: "EUR")],
  ..if has-discount {(
    [Discount],
    [−#field("discount", format: "money", currency: "EUR")],
  )},
  ..for row in rows("taxes").filter(item => not zero-vat(item)) {(
    table.cell(breakable: false)[VAT #field("rate", from: row, format: "percent")],
    table.cell(breakable: false)[#field("amount", from: row, format: "money", currency: "EUR")],
  )},
  [#when(late, fill: rgb("#b3261e"), bold: true)[#strong[Total]]], [#when(late, fill: rgb("#b3261e"), bold: true)[#strong[#field("total", format: "money", currency: "EUR")]]],
  ..if rule-4 {(
    [Paid on #field("payment.date", format: "date")],
    [−#field("payment.amount", format: "money", currency: "EUR")],
    [Balance due],
    [#field("payment.balanceDue", format: "money", currency: "EUR")],
  )},
)]

#if unpaid [Payment due by #field("invoice.dueDate", format: "date")\.]

#if reverse-charge [VAT reverse charge, Article 196 of Directive 2006/112/EC.]

#if rule-4 [#block(fill: rgb("#f0fdf4"), stroke: (left: 3pt + rgb("#16a34a")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#strong[PAID] #field("payment.date", format: "date")]]

Payment within 30 days of the issue date, by bank transfer. Late payment carries a penalty of three times the legal interest rate.

Thank you for your trust.
