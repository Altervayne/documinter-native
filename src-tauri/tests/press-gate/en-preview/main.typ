#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "en")
#set document(title: "Invoice")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 24mm, right: 18mm, bottom: 28mm, left: 18mm), fill: rgb("#ffffff"), header: context if counter(page).get().first() == 1 [] else [Invoice #field("invoice.number"), continued], footer: [Atelier Moreau SARL, capital 10,000 EUR, SIRET 812 345 678 00021, VAT FR42 812345678 \ IBAN FR76 3000 4000 0312 3456 7890 143, BIC BNPAFRPP

#context { "Page " + str(counter(page).get().first()) + " of " + str(counter(page).final().first()) }])

#grid(
  columns: (1fr, 1fr),
  [#align(left)[#image("/assets/a1abfd410973b0111c215baa879b9edc.png", height: 36pt)]],
  [#align(right)[Atelier Moreau \ 8 rue des Capucins \ 69001 Lyon, France]],
)

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Invoice No. #field("invoice.number")]]

#grid(
  columns: (1fr, 1fr),
  column-gutter: 2em,
  [#strong[Bill to]

#field("client.name")

#if present("client.attention") [Attn. #field("client.attention")]

#field("client.street")

#field("client.city"), #field("client.country")

#if present("client.vatNumber") [VAT #field("client.vatNumber")]],
  [#table(
  columns: 2,
  [Invoice no.], [#field("invoice.number")],
  [Issue date], [#field("invoice.issueDate", format: "date")],
  [Due date], [#field("invoice.dueDate", format: "date")],
  ..if present("invoice.purchaseOrder") {(
    [Purchase order],
    [#field("invoice.purchaseOrder")],
  )},
  [Project], [#field("invoice.project")],
)],
)

#table(
  columns: 5,
  align: (right, left, right, right, right),
  table.header([\#], [Description], [Qty], [Unit price], [Amount]),
  ..for (row-number, row) in rows("items").enumerate(start: 1) {(
    table.cell(breakable: false)[#str(row-number)],
    table.cell(breakable: false)[#field("description", from: row) \ #emph[#field("detail", from: row)]],
    table.cell(breakable: false)[#field("quantity", from: row, format: "number")],
    table.cell(breakable: false)[#field("unitPrice", from: row, format: "amount")],
    table.cell(breakable: false)[#field("amount", from: row, format: "amount")],
  )},
)

#align(right)[#table(
  columns: 2,
  align: (left, right),
  [Subtotal], [#field("subtotal", format: "money", currency: "EUR")],
  ..for row in rows("taxes") {(
    table.cell(breakable: false)[VAT #field("rate", from: row, format: "percent")],
    table.cell(breakable: false)[#field("amount", from: row, format: "money", currency: "EUR")],
  )},
  [#strong[Total]], [#strong[#field("total", format: "money", currency: "EUR")]],
  ..if present("payment") {(
    [Paid on #field("payment.date", format: "date")],
    [−#field("payment.amount", format: "money", currency: "EUR")],
    [Balance due],
    [#field("payment.balanceDue", format: "money", currency: "EUR")],
  )},
)]

#if present("payment") [#block(fill: rgb("#f0fdf4"), stroke: (left: 3pt + rgb("#16a34a")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#strong[PAID] #field("payment.date", format: "date")]]

Payment within 30 days of the issue date, by bank transfer. Late payment carries a penalty of three times the legal interest rate.

Thank you for your trust.
