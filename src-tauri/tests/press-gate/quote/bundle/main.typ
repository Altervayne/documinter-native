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

Before the quotes.

#quote(block: true, attribution: [Member, #emph[Doulon building]])[We kept the heating off for #emph[most of January] and the flat stayed warm. \ The work was worth every day of it.]

#quote(block: true)[A passage without a source.]

#quote(block: true, attribution: [\])\[\#panic("x") \*bold\* \_i\_ \$x\$ \<l> \@r \\ \// c])[\])\[\#panic("x") \*bold\* \_i\_ \$x\$ \<l> \@r \\ \// c]

Mark 1

#place(block(width: 100%, height: 0pt, clip: true)[#quote(block: true)[#box(width: 0pt)[X]]])#hide[#quote(block: true)[#block(width: 100%)[X#metadata(none)] <blk-quote-empty>]]

Mark 2

#quote(block: true)[Hg]

Mark 3

#grid(
  columns: (auto, 1fr),
  stroke: rgb(0, 0, 0, 0),
  [#quote(block: true, attribution: [Cell source])[In a cell]],
  [Beside the cell.],
)

After the quotes.

#flow-item-marker(left, dx: 0mm, dy: 10mm)[#box[#box(width: 80mm)[#quote(block: true, attribution: [Placed source])[In a placed item]]] <place-placed>]

#flow-item-marker(left, dx: 90mm, dy: 10mm)[#box[#shrink-fit(80mm, 30mm)[#quote(block: true)[A filled testimonial whose source is left empty.]]] <place-frame>]
