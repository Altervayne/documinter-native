#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: { accent-bar; flow-items("behind") }, foreground: flow-items("front"))

#hide[#block(width: 100%)[X#metadata(none)] <blk-inserted-1>]

Mark 1

#hide[#heading(level: 1, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X#metadata(none)] <blk-inserted-2>]]

Mark 2

#hide[#quote(block: true)[#block(width: 100%)[X#metadata(none)] <blk-inserted-3>]]

Mark 3

#hide[#block(fill: rgb("#eff6ff"), stroke: (left: 3pt + rgb("#2563eb")), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[#block(width: 100%)[X#metadata(none)] <blk-inserted-4>]]

Mark 4

#list(marker: [•], [First item], [Second item])

Mark 5

#list(marker: [], [☐ First item], [☐ Second item])

Mark 6

#hide[#block(width: 100%)[X#metadata(none)] <blk-inserted-7>]

Mark 7

#block(width: 100%)[#contents-list(auto, 3)] <toc-inserted-8>

Mark 8

#grid(
  columns: (1fr, 1fr),
  column-gutter: 4mm,
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-inserted-11>]],
  [#hide[#block(width: 100%)[X#metadata(none)] <blk-inserted-13>]],
)

Mark 9

#columns(2)[#hide[#block(width: 100%)[X#metadata(none)] <blk-inserted-15>]]

Mark 10

#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#hide[#block(width: 100%)[X#metadata(none)] <blk-inserted-17>]]] <place-inserted-16>]

Mark 11

#align(center)[#line(length: 100%, stroke: 0.5pt + rgb("#9ca3af"))]

Mark 12

#align(center)[#block(width: 100%, height: 8em)[] <blk-inserted-19>]

Mark 13

#align(center)[#block(width: 100%, height: 8em)[] <blk-inserted-20>]

Mark 14

#table(
  columns: (1fr, 1fr),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  table.header([Column 1], [Column 2], table.hline(stroke: 1pt + table-ink)),
  [], [],
  [], [],
)

Mark 15

#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" role=\"img\" viewBox=\"0 0 720 440\" style=\"width:100%;height:auto;font-family:Inter, sans-serif\"><title>Bar chart</title><desc>bar chart with 1 series across 3 categories.</desc><g><g><line x1=\"28.6\" y1=\"407\" x2=\"698\" y2=\"407\" stroke=\"#e1e0d9\" stroke-width=\"1\"/><text x=\"20.6\" y=\"407\" text-anchor=\"end\" dominant-baseline=\"central\" font-size=\"11\" font-variant-numeric=\"tabular-nums\" fill=\"#898781\">0</text><line x1=\"28.6\" y1=\"308.75\" x2=\"698\" y2=\"308.75\" stroke=\"#e1e0d9\" stroke-width=\"1\"/><text x=\"20.6\" y=\"308.75\" text-anchor=\"end\" dominant-baseline=\"central\" font-size=\"11\" font-variant-numeric=\"tabular-nums\" fill=\"#898781\">2</text><line x1=\"28.6\" y1=\"210.5\" x2=\"698\" y2=\"210.5\" stroke=\"#e1e0d9\" stroke-width=\"1\"/><text x=\"20.6\" y=\"210.5\" text-anchor=\"end\" dominant-baseline=\"central\" font-size=\"11\" font-variant-numeric=\"tabular-nums\" fill=\"#898781\">4</text><line x1=\"28.6\" y1=\"112.25\" x2=\"698\" y2=\"112.25\" stroke=\"#e1e0d9\" stroke-width=\"1\"/><text x=\"20.6\" y=\"112.25\" text-anchor=\"end\" dominant-baseline=\"central\" font-size=\"11\" font-variant-numeric=\"tabular-nums\" fill=\"#898781\">6</text><line x1=\"28.6\" y1=\"14\" x2=\"698\" y2=\"14\" stroke=\"#e1e0d9\" stroke-width=\"1\"/><text x=\"20.6\" y=\"14\" text-anchor=\"end\" dominant-baseline=\"central\" font-size=\"11\" font-variant-numeric=\"tabular-nums\" fill=\"#898781\">8</text></g><g><line x1=\"28.6\" y1=\"14\" x2=\"28.6\" y2=\"407\" stroke=\"#c3c2b7\" stroke-width=\"1\"/><line x1=\"28.6\" y1=\"407\" x2=\"698\" y2=\"407\" stroke=\"#c3c2b7\" stroke-width=\"1\"/></g><g><text x=\"154.11\" y=\"424\" text-anchor=\"middle\" font-size=\"11\" fill=\"#898781\">A</text><text x=\"363.3\" y=\"424\" text-anchor=\"middle\" font-size=\"11\" fill=\"#898781\">B</text><text x=\"572.49\" y=\"424\" text-anchor=\"middle\" font-size=\"11\" fill=\"#898781\">C</text></g><g><rect x=\"142.11\" y=\"210.5\" width=\"24\" height=\"196.5\" rx=\"3\" fill=\"#2a78d6\"><title>A: 4</title></rect><rect x=\"351.3\" y=\"63.13\" width=\"24\" height=\"343.88\" rx=\"3\" fill=\"#2a78d6\"><title>B: 7</title></rect><rect x=\"560.49\" y=\"161.38\" width=\"24\" height=\"245.63\" rx=\"3\" fill=\"#2a78d6\"><title>C: 5</title></rect></g><g></g></g></svg>"), format: "svg", width: 100%)

Mark 16

#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" role=\"img\" viewBox=\"16 16 168 244\" style=\"width:100%;height:auto;font-family:Inter, sans-serif\"><title>Diagram</title><desc>Diagram with 2 nodes and 1 link.</desc><g><title>Start → End</title><path d=\"M100,96 L100,180\" fill=\"none\" stroke=\"#64748b\" stroke-width=\"1.5\"/><polygon points=\"100,180 94,168 106,168\" fill=\"#64748b\"/></g><g><title>Start</title><rect x=\"40\" y=\"40\" width=\"120\" height=\"56\" rx=\"8\" ry=\"8\" fill=\"#f1f5f9\" stroke=\"#94a3b8\" stroke-width=\"1.5\"/><text text-anchor=\"middle\" dominant-baseline=\"central\" font-size=\"14\" fill=\"#0f172a\"><tspan x=\"100\" y=\"68\">Start</tspan></text></g><g><title>End</title><rect x=\"40\" y=\"180\" width=\"120\" height=\"56\" rx=\"8\" ry=\"8\" fill=\"#f1f5f9\" stroke=\"#94a3b8\" stroke-width=\"1.5\"/><text text-anchor=\"middle\" dominant-baseline=\"central\" font-size=\"14\" fill=\"#0f172a\"><tspan x=\"100\" y=\"208\">End</tspan></text></g></svg>"), format: "svg", width: 100%)

Mark 17

#block(width: 100%, height: 2.5em)[] <blk-inserted-24>

Mark 18

#raw(block: true, lang: none, "// Code here")

Mark 19

#block(width: 100%, height: 2.5em)[] <blk-inserted-26>

Mark 20
