// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> divider.typ

#let accent = rgb("#b3261e")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Divider")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

#align(center)[#block(width: 40pt, height: 10pt, { place(top + left, dx: 0.4pt, dy: 0.4pt, polygon(fill: accent, (4.6pt, 0pt), (5.717pt, 3.063pt), (8.975pt, 3.179pt), (6.407pt, 5.187pt), (7.304pt, 8.321pt), (4.6pt, 6.5pt), (1.896pt, 8.321pt), (2.793pt, 5.187pt), (0.225pt, 3.179pt), (3.483pt, 3.063pt))); place(top + left, dx: 15.4pt, dy: 0.4pt, polygon(fill: accent, (4.6pt, 0pt), (5.717pt, 3.063pt), (8.975pt, 3.179pt), (6.407pt, 5.187pt), (7.304pt, 8.321pt), (4.6pt, 6.5pt), (1.896pt, 8.321pt), (2.793pt, 5.187pt), (0.225pt, 3.179pt), (3.483pt, 3.063pt))); place(top + left, dx: 30.4pt, dy: 0.4pt, polygon(fill: accent, (4.6pt, 0pt), (5.717pt, 3.063pt), (8.975pt, 3.179pt), (6.407pt, 5.187pt), (7.304pt, 8.321pt), (4.6pt, 6.5pt), (1.896pt, 8.321pt), (2.793pt, 5.187pt), (0.225pt, 3.179pt), (3.483pt, 3.063pt))) })]
