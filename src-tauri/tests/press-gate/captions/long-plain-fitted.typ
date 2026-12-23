// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show figure.caption: set text(size: 0.85em, fill: rgb("#6b7280"))
#show figure.where(kind: table): set block(breakable: true)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 120mm, height: 130mm, margin: (top: 10mm, right: 10mm, bottom: 10mm, left: 10mm), fill: rgb("#ffffff"))

Before

#layout(area => { let body = [#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Name], [Count], table.hline(stroke: 1pt + table-ink)),
  [Row0], [4],
  [Row1], [4],
  [Row2], [4],
  [Row3], [4],
  [Row4], [4],
  [Row5], [4],
  [Row6], [4],
  [Row7], [4],
  [Row8], [4],
  [Row9], [4],
  [Row10], [5],
  [Row11], [5],
  [Row12], [5],
  [Row13], [5],
  [Row14], [5],
  [Row15], [5],
  [Row16], [5],
  [Row17], [5],
  [Row18], [5],
  [Row19], [5],
  [Row20], [5],
  [Row21], [5],
  [Row22], [5],
  [Row23], [5],
  [Row24], [5],
  [Row25], [5],
  [Row26], [5],
  [Row27], [5],
  [Row28], [5],
  [Row29], [5],
  [Row30], [5],
  [Row31], [5],
  [Row32], [5],
  [Row33], [5],
  [Row34], [5],
  [Row35], [5],
  [Row36], [5],
  [Row37], [5],
  [Row38], [5],
  [Row39], [5],
  [Row40], [5],
  [Row41], [5],
  [Row42], [5],
  [Row43], [5],
  [Row44], [5],
  [Row45], [5],
  [Row46], [5],
  [Row47], [5],
  [Row48], [5],
  [Row49], [5],
  [Row50], [5],
  [Row51], [5],
  [Row52], [5],
  [Row53], [5],
  [Row54], [5],
  [Row55], [5],
  [Row56], [5],
  [Row57], [5],
  [Row58], [5],
  [Row59], [5],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Longtable"], align(align.alignment.x, body))) })

After
