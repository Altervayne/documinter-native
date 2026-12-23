#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show figure.caption: set text(size: 0.85em, fill: rgb("#6b7280"))
#show figure.where(kind: table): set block(breakable: true)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 45mm, right: 20mm, bottom: 40mm, left: 20mm), fill: rgb("#ffffff"), header: context include "/master/master/every/header.typ", footer: context include "/master/master/every/footer.typ", background: flow-items("behind"), foreground: context { include "/master/master/every/foreground.typ"; flow-items("front") })

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 60%, figure(kind: image, caption: [#"Widemark"], picture)) }]

#align(left)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 25%, figure(kind: image, caption: [#"Leftmark"], picture)) }]

#align(right)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 25%, figure(kind: image, caption: [#"Rightmark"], picture)) }]

#align(right)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 60pt); layout(area => block(width: measure(picture, width: area.width).width, figure(kind: image, caption: [#"Tallmark"], picture))) }]

#align(left)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 30%, figure(kind: image, caption: [#"Longmark of a caption that says a good deal more than its picture does and so runs on to a second line"], picture)) }]

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 20%, figure(kind: image, caption: [#"Oddmark #pagebreak() *b* _i_ $x$ [a] \"q\" \\ <l> @r // end"], picture)) }]

#align(center)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 10%)]

#align(right)[#block(width: 60%)[#context { figure(kind: table, caption: [#"Sharedmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([shared-head], [N], table.hline(stroke: 1pt + table-ink)),
  [shared-cell], [1],
)])) }]]

#layout(area => { let body = [#table(
  columns: (auto, auto),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([fitted-head], [N], table.hline(stroke: 1pt + table-ink)),
  [fitted-cell], [1],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Fittedmark"], align(align.alignment.x, body))) })

#align(right)[#layout(area => { let body = [#table(
  columns: (auto, auto),
  align: (center, right),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([ended-head], [N], table.hline(stroke: 1pt + table-ink)),
  [ended-cell], [1],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Endedmark"], align(align.alignment.x, body))) })]

#grid(
  columns: (1fr, auto),
  stroke: rgb(0, 0, 0, 0),
  grid.cell(align: right + horizon)[#context { figure(kind: table, caption: [#"Celledmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([celled-head], [N], table.hline(stroke: 1pt + table-ink)),
  [celled-cell], [1],
)])) }],
  [#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 45pt); layout(area => block(width: measure(picture, width: area.width).width, figure(kind: image, caption: [#"Automark"], picture))) }]],
)

#columns(2)[#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 50%, figure(kind: image, caption: [#"Columnmark"], picture)) }]

#context { figure(kind: table, caption: [#"Columnedmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([columned-head], [N], table.hline(stroke: 1pt + table-ink)),
  [columned-cell], [1],
)])) }]

#{
  let printed-rows = rows("cards").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for (row-index, row) in printed-rows {(
    [#block(breakable: false, width: 100%)[#align(center)[#{ let picture = data-image("picture", from: row, fallback: image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%), width: 100%); block(width: 15%, figure(kind: image, caption: [#"Cardmark"], picture)) }]

#block(width: 40%)[#context { figure(kind: table, caption: [#"Countedmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([counted-head], [N], table.hline(stroke: 1pt + table-ink)),
  [counted-cell], [1],
)])) }]]#label("rep-cards-" + str(row-index))],
  )},
)]
}

#align(center)[#{ let picture = data-image("cover", fallback: image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%), width: 100%); block(width: 15%, figure(kind: image, caption: [#"Keptmark"], picture)) }]

#align(center)[#{ let picture = data-image("cover", fallback: none, width: 100%); if picture != none { block(width: 15%, figure(kind: image, caption: [#"Gonemark"], picture)) } }]

#align(center)[#block(width: 100%, height: 8em)[] <blk-empty>]

#block(width: 100%, height: 2.5em)[] <blk-hollow>

#pagebreak()

Host

#flow-item-marker(center, dx: 0mm, dy: 20mm)[#box[#box(width: 50mm, height: 40mm, clip: true)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%, height: 100%, fit: "cover"); pad(bottom: 0.25em, figure(kind: image, caption: [#"Filledmark"], block(height: 1fr, picture))) }]] <place-both>]

#flow-item-marker(center, dx: 60mm, dy: 20mm)[#box[#box(height: 40mm)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", height: 100%); layout(area => block(width: measure(picture, width: area.width, height: area.height).width, pad(bottom: 0.25em, figure(kind: image, caption: [#"Raisedmark"], block(height: 1fr, picture))))) }]] <place-high>]

#flow-item-marker(center, dx: 0mm, dy: 80mm)[#box[#box(width: 40mm)[#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); figure(kind: image, caption: [#"Followedmark"], picture) }]]] <place-narrow>]

#flow-item-marker(center, dx: 60mm, dy: 80mm)[#box[#layout(area => { let body = [#table(
  columns: (auto, auto),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([floated-head], [N], table.hline(stroke: 1pt + table-ink)),
  [floated-cell], [1],
)]; block(width: measure(body, width: area.width).width, figure(kind: table, caption: [#"Floatedmark"], align(align.alignment.x, body))) })] <place-loose>]

#align(center)[#{ let picture = image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 60 40\"><rect width=\"60\" height=\"40\" fill=\"#1f5f4f\"/></svg>"), format: "svg", width: 100%); block(width: 20%, figure(kind: image, caption: [#"Lastmark"], picture)) }]

#context { figure(kind: table, caption: [#"Finalmark"], align(align.alignment.x, [#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule),
  table.header([final-head], [N], table.hline(stroke: 1pt + table-ink)),
  [final-cell], [1],
)])) }
