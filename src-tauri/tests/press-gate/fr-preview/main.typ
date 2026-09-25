#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "fr")
#set document(title: "Facture")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 24mm, right: 18mm, bottom: 28mm, left: 18mm), fill: rgb("#ffffff"), header: context if counter(page).get().first() == 1 [] else [Facture #field("invoice.number"), suite], footer: [Atelier Moreau SARL, capital 10 000 EUR, SIRET 812 345 678 00021, TVA FR42 812345678 \ IBAN FR76 3000 4000 0312 3456 7890 143, BIC BNPAFRPP

#context { "Page " + str(counter(page).get().first()) + " sur " + str(counter(page).final().first()) }], background: context if counter(page).get().first() == 1 [#if draft [#place(horizon + center, dx: 0mm, dy: 0mm)[#rotate(-30deg, reflow: true)[#text(fill: rgb("#d9d9d9"))[#strong[BROUILLON]]]]]] else [], foreground: context if counter(page).get().first() == 1 [] else [])

#grid(
  columns: (1fr, 1fr),
  [#align(left)[#image("/assets/a1abfd410973b0111c215baa879b9edc.png", height: 36pt)]],
  [#align(right)[Atelier Moreau \ 8 rue des Capucins \ 69001 Lyon, France]],
)

#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Facture N° #field("invoice.number")]]

#if overdue [#place(top + right, dx: 0mm, dy: 0mm)[#text(fill: rgb("#b3261e"))[#strong[EN RETARD]]]]

#grid(
  columns: (1fr, 1fr),
  column-gutter: 2em,
  [#strong[Facturé à]

#field("client.name")

#if rule-1 [À l'attention de #field("client.attention")]

#field("client.street")

#field("client.city"), #field("client.country")

#if rule-2 [TVA #field("client.vatNumber")]],
  [#table(
  columns: (auto, auto),
  [N° de facture], [#field("invoice.number")],
  [Date d'émission], [#field("invoice.issueDate", format: "date")],
  [Date d'échéance], [#field("invoice.dueDate", format: "date")],
  ..if rule-3 {(
    [Bon de commande],
    [#field("invoice.purchaseOrder")],
  )},
  [Projet], [#field("invoice.project")],
)],
)

#table(
  columns: (auto, 1fr, auto, auto, auto),
  align: (right, left, right, right, right),
  table.header([\#], [Désignation], [Qté], [Prix unitaire], [Montant]),
  ..for (row-number, row) in rows("items").enumerate(start: 1) {(
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#str(row-number)]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("description", from: row) \ #emph[#field("detail", from: row)]]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("quantity", from: row, format: "number")]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("unitPrice", from: row, format: "amount")]],
    table.cell(breakable: false)[#when(large-amount(row), bold: true)[#field("amount", from: row, format: "amount")]],
  )},
)

#align(right)[#table(
  columns: (auto, auto),
  align: (left, right),
  [Sous-total], [#field("subtotal", format: "money", currency: "EUR")],
  ..if has-discount {(
    [Remise],
    [−#field("discount", format: "money", currency: "EUR")],
  )},
  ..for row in rows("taxes").filter(item => not zero-vat(item)) {(
    table.cell(breakable: false)[TVA #field("rate", from: row, format: "percent")],
    table.cell(breakable: false)[#field("amount", from: row, format: "money", currency: "EUR")],
  )},
  [#when(late, fill: rgb("#b3261e"), bold: true)[#strong[Total]]], [#when(late, fill: rgb("#b3261e"), bold: true)[#strong[#field("total", format: "money", currency: "EUR")]]],
  ..if rule-4 {(
    [Payé le #field("payment.date", format: "date")],
    [−#field("payment.amount", format: "money", currency: "EUR")],
    [Reste à payer],
    [#field("payment.balanceDue", format: "money", currency: "EUR")],
  )},
)]

#if unpaid [À régler avant le #field("invoice.dueDate", format: "date")\.]

#if reverse-charge [Autoliquidation, article 196 de la directive 2006/112/CE.]

#if rule-4 [#block(fill: rgb("#f0fdf4"), stroke: (left: 3pt + rgb("#16a34a")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#strong[PAYÉ] #field("payment.date", format: "date")]]

Paiement à 30 jours de la date d'émission, par virement. Tout retard entraîne une pénalité de trois fois le taux d'intérêt légal.

Merci de votre confiance.
