#import "/template.typ": *
#import "/press.typ": *
#context { figure(kind: table, numbering: none, caption: [#"Footmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([foot-head], [N], table.hline(stroke: 1pt + table-ink)),
  [foot-cell], [1],
)])) }