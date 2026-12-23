#import "/template.typ": *
#import "/press.typ": *
#table(
  columns: (1fr,),
  stroke: none,
  table.header([Header]),
  ..for row in rows("jobs") {(
    table.cell(breakable: false)[#text(fill: accent)[Cell]],
  )},
)