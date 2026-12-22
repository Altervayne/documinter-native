// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> quarterly-report.typ

#let accent = rgb("#0f766e")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Quarterly report")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

#grid(
  columns: (1fr,),
  row-gutter: 0.6em,
  [#text(fill: rgb("#0f766e"))[Top 1: Finance and accounting]   #text(fill: rgb("#6b7280"))[Top 2: Confidential, internal distribution only]   #text(fill: rgb("#6b7280"))[Top 3: Claire Vasseur-Delacroix]   #text(fill: rgb("#6b7280"))[Top 4: Jean-Baptiste Lefebvre]   #text(fill: rgb("#6b7280"))[Top 5: 2026\-09\-24]   #text(fill: rgb("#6b7280"))[Top 6: Version 3.2.1 release candidate]   #text(fill: rgb("#6b7280"))[Top 7: Approved with remarks]   #text(fill: rgb("#6b7280"))[Top 8: DOC\-2026-FIN\-00042]],
  [#grid(
  columns: (1fr, auto),
  column-gutter: 0.75em,
  align: horizon,
  [#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Quarterly report]]],
  [#align(right)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 300 90\"><image href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASwAAABaCAAAAAAnGjTBAAAA0UlEQVR4nO3QQQ0AIAzAwElHOhbWFyG5U9B0DmvzOuAnZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgVmBWYFZgUXDC+/DRsiUiYAAAAASUVORK5CYII=\" x=\"0\" y=\"0\" width=\"300\" height=\"90\" preserveAspectRatio=\"none\"/></svg>"), format: "svg", height: 48pt)]],
)],
  [#text(fill: rgb("#0f766e"))[Bottom 1: Finance and accounting]   #text(fill: rgb("#6b7280"))[Bottom 2: Confidential, internal distribution only]   #text(fill: rgb("#6b7280"))[Bottom 3: Claire Vasseur-Delacroix]   #text(fill: rgb("#6b7280"))[Bottom 4: Jean-Baptiste Lefebvre]   #text(fill: rgb("#6b7280"))[Bottom 5: 2026\-09\-24]   #text(fill: rgb("#6b7280"))[Bottom 6: Version 3.2.1 release candidate]   #text(fill: rgb("#6b7280"))[Bottom 7: Approved with remarks]   #text(fill: rgb("#6b7280"))[Bottom 8: DOC\-2026-FIN\-00042]],
)

#block(width: 100%, above: 16.5pt, below: 33pt)[#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))]

= Overview

The first paragraph of the document.
